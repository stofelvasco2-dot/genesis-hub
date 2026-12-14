-- ============================================================
-- Comercial Hub: códigos de etiqueta por unidade (controle por item + código).
-- NÃO apaga nenhum dado. Rode DEPOIS do supabase_comercial_v3.sql.
-- Pode rodar mais de uma vez.
--
-- Cada item escolhe: sem código | um código igual para todos | um código para cada unidade.
-- Na retirada marca-se quais códigos saem; na devolução, o que aconteceu com cada um.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Tabelas e colunas novas
-- ------------------------------------------------------------
ALTER TABLE est_itens ADD COLUMN IF NOT EXISTS modo_codigo text NOT NULL DEFAULT 'nenhum';
ALTER TABLE est_itens DROP CONSTRAINT IF EXISTS est_itens_modo_codigo_check;
ALTER TABLE est_itens ADD CONSTRAINT est_itens_modo_codigo_check CHECK (modo_codigo IN ('nenhum', 'unico', 'individual'));
ALTER TABLE est_itens ADD COLUMN IF NOT EXISTS codigo_unico text;

CREATE TABLE IF NOT EXISTS est_unidades (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES est_itens(id) ON DELETE CASCADE,
    codigo text NOT NULL,
    baixada boolean NOT NULL DEFAULT false,
    baixada_em timestamptz,
    motivo_baixa text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (item_id, codigo)
);
CREATE INDEX IF NOT EXISTS idx_est_unidades_item ON est_unidades(item_id);

CREATE TABLE IF NOT EXISTS est_aloc_unidades (
    alocacao_id uuid NOT NULL REFERENCES est_alocacoes(id) ON DELETE CASCADE,
    unidade_id uuid NOT NULL REFERENCES est_unidades(id) ON DELETE CASCADE,
    resultado text CHECK (resultado IN ('ok', 'defeito', 'extraviado')),
    devolvida_em timestamptz,
    PRIMARY KEY (alocacao_id, unidade_id)
);
CREATE INDEX IF NOT EXISTS idx_est_aloc_unidades_unid ON est_aloc_unidades(unidade_id);

ALTER TABLE est_defeitos ADD COLUMN IF NOT EXISTS unidade_id uuid REFERENCES est_unidades(id) ON DELETE SET NULL;
ALTER TABLE est_devolucoes ADD COLUMN IF NOT EXISTS codigos jsonb;

-- Leitura para quem tem acesso; escrita só pelas funções abaixo
ALTER TABLE est_unidades ENABLE ROW LEVEL SECURITY;
ALTER TABLE est_aloc_unidades ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['est_unidades', 'est_aloc_unidades'] LOOP
        EXECUTE format('DROP POLICY IF EXISTS "%s_ler" ON public.%I', t, t);
        EXECUTE format('CREATE POLICY "%s_ler" ON public.%I FOR SELECT TO authenticated USING (true)', t, t);
        EXECUTE format('DROP POLICY IF EXISTS "exige_acesso_comercial" ON public.%I', t);
        EXECUTE format(
            'CREATE POLICY "exige_acesso_comercial" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.tem_acesso(''comercial'')) WITH CHECK (public.tem_acesso(''comercial''))',
            t);
    END LOOP;
END $$;

-- ------------------------------------------------------------
-- 2. Apoio
-- ------------------------------------------------------------
-- a unidade está fora (retirada num evento e ainda não devolvida)?
CREATE OR REPLACE FUNCTION public.est_unidade_fora(p_unidade uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.est_aloc_unidades au
                   JOIN public.est_alocacoes a ON a.id = au.alocacao_id
                   WHERE au.unidade_id = p_unidade AND au.resultado IS NULL AND a.status = 'retirado');
$$;

-- a unidade está em defeito (ainda sem decisão)?
CREATE OR REPLACE FUNCTION public.est_unidade_em_defeito(p_unidade uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.est_defeitos WHERE unidade_id = p_unidade AND status = 'em_defeito');
$$;

-- grava o modo de código e a lista de códigos do item (chamada por est_salvar_item)
CREATE OR REPLACE FUNCTION public.est_aplicar_codigos(p_item uuid, p_dados jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_item public.est_itens%ROWTYPE;
    v_modo text;
    v_unico text;
    v_cods text[];
    v_ativas integer;
BEGIN
    PERFORM public.est_exige_acesso();
    IF NOT (p_dados ? 'modo_codigo') THEN RETURN; END IF;
    SELECT * INTO v_item FROM public.est_itens WHERE id = p_item;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado.'; END IF;

    v_modo := coalesce(nullif(p_dados->>'modo_codigo', ''), 'nenhum');
    IF v_modo NOT IN ('nenhum', 'unico', 'individual') THEN RAISE EXCEPTION 'Modo de código inválido.'; END IF;
    IF v_item.tipo = 'consumivel' AND v_modo <> 'nenhum' THEN
        RAISE EXCEPTION 'Itens consumíveis não usam código de etiqueta.';
    END IF;

    v_unico := upper(nullif(btrim(p_dados->>'codigo_unico'), ''));
    IF v_modo = 'unico' AND v_unico IS NULL THEN RAISE EXCEPTION 'Informe o código que está na etiqueta.'; END IF;

    UPDATE public.est_itens
       SET modo_codigo = v_modo, codigo_unico = CASE WHEN v_modo = 'unico' THEN v_unico END
     WHERE id = p_item;

    IF v_modo = 'individual' THEN
        v_cods := ARRAY(SELECT DISTINCT upper(btrim(x)) FROM jsonb_array_elements_text(coalesce(p_dados->'codigos', '[]'::jsonb)) x
                        WHERE btrim(x) <> '');
        -- códigos tirados da lista somem se nunca foram usados; os que têm histórico ficam
        DELETE FROM public.est_unidades u
         WHERE u.item_id = p_item AND NOT u.baixada AND u.codigo <> ALL (v_cods)
           AND NOT EXISTS (SELECT 1 FROM public.est_aloc_unidades au WHERE au.unidade_id = u.id)
           AND NOT EXISTS (SELECT 1 FROM public.est_defeitos d WHERE d.unidade_id = u.id);
        INSERT INTO public.est_unidades (item_id, codigo)
        SELECT p_item, c FROM unnest(v_cods) c
        ON CONFLICT (item_id, codigo) DO NOTHING;

        SELECT count(*) INTO v_ativas FROM public.est_unidades WHERE item_id = p_item AND NOT baixada;
        IF v_ativas > (SELECT quantidade_total FROM public.est_itens WHERE id = p_item) THEN
            RAISE EXCEPTION 'Há % códigos para apenas % unidades do item. Aumente a quantidade ou tire códigos da lista.',
                v_ativas, (SELECT quantidade_total FROM public.est_itens WHERE id = p_item);
        END IF;
    END IF;
END;
$$;

-- ------------------------------------------------------------
-- 3. Cadastro do item (agora também grava os códigos)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_salvar_item(p_id uuid, p_dados jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_nome text := btrim(coalesce(p_dados->>'nome', ''));
    v_qtd integer;
    v_old public.est_itens%ROWTYPE;
    v_id uuid := p_id;
BEGIN
    PERFORM public.est_exige_acesso();
    IF v_nome = '' THEN RAISE EXCEPTION 'Informe o nome do item.'; END IF;
    v_qtd := coalesce((p_dados->>'quantidade_total')::integer, 0);
    IF v_qtd < 0 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;

    IF p_id IS NULL THEN
        INSERT INTO public.est_itens (nome, categoria, tipo, quantidade_total, estoque_minimo, local_armazenamento, descricao)
        VALUES (v_nome, coalesce(nullif(btrim(p_dados->>'categoria'), ''), 'Outros'),
                coalesce(nullif(p_dados->>'tipo', ''), 'duravel'), v_qtd,
                coalesce((p_dados->>'estoque_minimo')::integer, 0),
                nullif(btrim(p_dados->>'local_armazenamento'), ''), nullif(btrim(p_dados->>'descricao'), ''))
        RETURNING id INTO v_id;
        IF v_qtd > 0 THEN PERFORM public.est_log(v_id, 'entrada', v_qtd, 'Cadastro inicial'); END IF;
        PERFORM public.est_aplicar_codigos(v_id, p_dados);
        RETURN v_id;
    END IF;

    SELECT * INTO v_old FROM public.est_itens WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado.'; END IF;

    IF coalesce(nullif(p_dados->>'tipo', ''), v_old.tipo) <> v_old.tipo
       AND EXISTS (SELECT 1 FROM public.est_alocacoes WHERE item_id = p_id AND status IN ('reservado', 'retirado')) THEN
        RAISE EXCEPTION 'Não dá para mudar o tipo (durável/consumível) com reservas ou retiradas em aberto.';
    END IF;
    IF v_qtd < public.est_piso_item(p_id) THEN
        RAISE EXCEPTION 'O total não pode ficar abaixo de % un. (itens retirados ou em defeito).', public.est_piso_item(p_id);
    END IF;

    UPDATE public.est_itens
       SET nome = v_nome,
           categoria = coalesce(nullif(btrim(p_dados->>'categoria'), ''), categoria),
           tipo = coalesce(nullif(p_dados->>'tipo', ''), tipo),
           quantidade_total = v_qtd,
           estoque_minimo = coalesce((p_dados->>'estoque_minimo')::integer, estoque_minimo),
           local_armazenamento = nullif(btrim(p_dados->>'local_armazenamento'), ''),
           descricao = nullif(btrim(p_dados->>'descricao'), '')
     WHERE id = p_id;
    IF v_qtd <> v_old.quantidade_total THEN
        PERFORM public.est_log(p_id, 'ajuste', v_qtd - v_old.quantidade_total, 'Edição do cadastro');
    END IF;
    PERFORM public.est_aplicar_codigos(p_id, p_dados);
    RETURN p_id;
END;
$$;

-- ------------------------------------------------------------
-- 4. Retirada: marca quais códigos saem
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.est_retirar(uuid);
CREATE OR REPLACE FUNCTION public.est_retirar(p_id uuid, p_unidades uuid[] DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    a public.est_alocacoes%ROWTYPE;
    v_item public.est_itens%ROWTYPE;
    v_fora integer;
    v_n integer := coalesce(array_length(p_unidades, 1), 0);
    v_codigos text[];
BEGIN
    PERFORM public.est_exige_acesso();
    SELECT * INTO a FROM public.est_alocacoes WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserva não encontrada.'; END IF;
    IF a.status <> 'reservado' THEN RAISE EXCEPTION 'Esta reserva não está mais como "reservada".'; END IF;
    SELECT * INTO v_item FROM public.est_itens WHERE id = a.item_id FOR UPDATE;

    IF v_n > 0 THEN
        IF v_item.tipo <> 'duravel' THEN RAISE EXCEPTION 'Itens consumíveis não usam código.'; END IF;
        IF v_n > a.quantidade THEN
            RAISE EXCEPTION 'Você marcou % códigos, mas a reserva é de % un.', v_n, a.quantidade;
        END IF;
        IF (SELECT count(DISTINCT x) FROM unnest(p_unidades) x) <> v_n THEN RAISE EXCEPTION 'Código marcado duas vezes.'; END IF;
        IF EXISTS (SELECT 1 FROM unnest(p_unidades) x
                   LEFT JOIN public.est_unidades u ON u.id = x AND u.item_id = a.item_id
                   WHERE u.id IS NULL OR u.baixada) THEN
            RAISE EXCEPTION 'Um dos códigos marcados não pertence a este item ou já foi baixado.';
        END IF;
        IF EXISTS (SELECT 1 FROM unnest(p_unidades) x WHERE public.est_unidade_em_defeito(x)) THEN
            RAISE EXCEPTION 'Um dos códigos marcados está em defeito.';
        END IF;
        IF EXISTS (SELECT 1 FROM unnest(p_unidades) x WHERE public.est_unidade_fora(x)) THEN
            RAISE EXCEPTION 'Um dos códigos marcados já está retirado em outro evento.';
        END IF;
        SELECT array_agg(u.codigo ORDER BY u.codigo) INTO v_codigos FROM public.est_unidades u WHERE u.id = ANY (p_unidades);
    END IF;

    IF v_item.tipo = 'consumivel' THEN
        IF v_item.quantidade_total < a.quantidade THEN RAISE EXCEPTION 'Estoque insuficiente para essa retirada.'; END IF;
        UPDATE public.est_itens SET quantidade_total = quantidade_total - a.quantidade WHERE id = v_item.id;
        UPDATE public.est_alocacoes SET status = 'entregue', retirado_em = now(), retirado_por = auth.uid() WHERE id = p_id;
    ELSE
        SELECT COALESCE(sum(public.est_saldo(x.id)), 0) INTO v_fora
        FROM public.est_alocacoes x WHERE x.item_id = a.item_id AND x.status = 'retirado' AND x.id <> a.id;
        IF v_item.quantidade_total - public.est_defeito_ativo(v_item.id) - v_fora < a.quantidade THEN
            RAISE EXCEPTION 'Não há unidades suficientes disponíveis agora (defeitos ou outras retiradas em aberto).';
        END IF;
        UPDATE public.est_alocacoes SET status = 'retirado', retirado_em = now(), retirado_por = auth.uid() WHERE id = p_id;
        IF v_n > 0 THEN
            INSERT INTO public.est_aloc_unidades (alocacao_id, unidade_id) SELECT p_id, x FROM unnest(p_unidades) x;
        END IF;
    END IF;

    PERFORM public.est_log(a.item_id, 'retirada', a.quantidade, a.evento, a.id, a.solicitante_id, a.responsavel_nome,
        jsonb_build_object('evento', a.evento, 'prazo', coalesce(a.devolver_ate, a.data_fim),
                           'codigos', to_jsonb(coalesce(v_codigos, ARRAY[]::text[])),
                           'codigo_unico', CASE WHEN v_item.modo_codigo = 'unico' THEN v_item.codigo_unico END));
END;
$$;

-- ------------------------------------------------------------
-- 5. Devolução: o que aconteceu com cada código
--    p_unidades: [{"unidade": "<uuid>", "resultado": "ok" | "defeito" | "extraviado"}]
--    (os totais p_devolvida/p_defeito/p_extraviada incluem os códigos marcados)
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.est_devolver(uuid, integer, integer, integer, text);
CREATE OR REPLACE FUNCTION public.est_devolver(
    p_id uuid, p_devolvida integer, p_defeito integer, p_extraviada integer, p_obs text, p_unidades jsonb DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    a public.est_alocacoes%ROWTYPE;
    v_item public.est_itens%ROWTYPE;
    v_saldo integer;
    v_novo integer;
    v_problema integer;
    v_obs text := nullif(btrim(p_obs), '');
    u jsonb;
    v_uid uuid;
    v_res text;
    v_cod text;
    c_ok integer := 0;
    c_def integer := 0;
    c_ext integer := 0;
    v_cods jsonb := jsonb_build_object('ok', '[]'::jsonb, 'defeito', '[]'::jsonb, 'extraviado', '[]'::jsonb);
    v_devol uuid;
BEGIN
    PERFORM public.est_exige_acesso();
    p_devolvida := coalesce(p_devolvida, 0);
    p_defeito := coalesce(p_defeito, 0);
    p_extraviada := coalesce(p_extraviada, 0);
    IF p_devolvida < 0 OR p_defeito < 0 OR p_extraviada < 0 THEN RAISE EXCEPTION 'Quantidades inválidas.'; END IF;
    IF p_devolvida + p_defeito + p_extraviada = 0 THEN RAISE EXCEPTION 'Informe pelo menos uma unidade.'; END IF;
    IF (p_defeito > 0 OR p_extraviada > 0) AND v_obs IS NULL THEN
        RAISE EXCEPTION 'Descreva o que aconteceu com as unidades com defeito ou extraviadas.';
    END IF;

    SELECT * INTO a FROM public.est_alocacoes WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserva não encontrada.'; END IF;
    IF a.status <> 'retirado' THEN RAISE EXCEPTION 'Só dá para devolver o que está retirado.'; END IF;
    SELECT * INTO v_item FROM public.est_itens WHERE id = a.item_id FOR UPDATE;

    v_saldo := public.est_saldo(p_id);
    IF p_devolvida + p_defeito + p_extraviada > v_saldo THEN
        RAISE EXCEPTION 'Você informou mais do que falta devolver (faltam % un.).', v_saldo;
    END IF;

    -- confere os códigos marcados
    IF p_unidades IS NOT NULL AND jsonb_typeof(p_unidades) = 'array' THEN
        FOR u IN SELECT * FROM jsonb_array_elements(p_unidades) LOOP
            v_uid := (u->>'unidade')::uuid;
            v_res := u->>'resultado';
            IF v_res NOT IN ('ok', 'defeito', 'extraviado') THEN RAISE EXCEPTION 'Resultado inválido para um dos códigos.'; END IF;
            IF NOT EXISTS (SELECT 1 FROM public.est_aloc_unidades WHERE alocacao_id = p_id AND unidade_id = v_uid AND resultado IS NULL) THEN
                RAISE EXCEPTION 'Um dos códigos não está pendente de devolução nesta retirada.';
            END IF;
            IF v_res = 'ok' THEN c_ok := c_ok + 1; ELSIF v_res = 'defeito' THEN c_def := c_def + 1; ELSE c_ext := c_ext + 1; END IF;
        END LOOP;
        IF c_ok > p_devolvida OR c_def > p_defeito OR c_ext > p_extraviada THEN
            RAISE EXCEPTION 'Os códigos marcados passam da quantidade informada.';
        END IF;
    END IF;

    -- guarda os códigos de cada resultado (para o histórico)
    IF p_unidades IS NOT NULL AND jsonb_typeof(p_unidades) = 'array' THEN
        FOR u IN SELECT * FROM jsonb_array_elements(p_unidades) LOOP
            SELECT codigo INTO v_cod FROM public.est_unidades WHERE id = (u->>'unidade')::uuid;
            v_cods := jsonb_set(v_cods, ARRAY[u->>'resultado'], (v_cods->(u->>'resultado')) || to_jsonb(v_cod));
        END LOOP;
    END IF;

    INSERT INTO public.est_devolucoes (alocacao_id, quantidade_devolvida, quantidade_defeito, quantidade_extraviada, obs, registrado_por, codigos)
    VALUES (p_id, p_devolvida, p_defeito, p_extraviada, v_obs, auth.uid(), CASE WHEN c_ok + c_def + c_ext > 0 THEN v_cods END)
    RETURNING id INTO v_devol;

    IF p_unidades IS NOT NULL AND jsonb_typeof(p_unidades) = 'array' THEN
        FOR u IN SELECT * FROM jsonb_array_elements(p_unidades) LOOP
            v_uid := (u->>'unidade')::uuid;
            v_res := u->>'resultado';
            UPDATE public.est_aloc_unidades SET resultado = v_res, devolvida_em = now()
             WHERE alocacao_id = p_id AND unidade_id = v_uid;
            IF v_res = 'defeito' THEN
                INSERT INTO public.est_defeitos (item_id, alocacao_id, solicitante_id, solicitante_nome, evento, quantidade, descricao, registrado_por, unidade_id)
                VALUES (a.item_id, a.id, a.solicitante_id, a.responsavel_nome, a.evento, 1, v_obs, auth.uid(), v_uid);
            ELSIF v_res = 'extraviado' THEN
                UPDATE public.est_unidades SET baixada = true, baixada_em = now(), motivo_baixa = 'Extraviada' WHERE id = v_uid;
            END IF;
        END LOOP;
    END IF;

    IF p_devolvida > 0 THEN
        PERFORM public.est_log(a.item_id, 'devolucao', p_devolvida, a.evento, a.id, a.solicitante_id, a.responsavel_nome,
            jsonb_build_object('evento', a.evento, 'obs', v_obs, 'codigos', v_cods->'ok'));
    END IF;
    IF p_defeito > 0 THEN
        IF p_defeito > c_def THEN
            INSERT INTO public.est_defeitos (item_id, alocacao_id, solicitante_id, solicitante_nome, evento, quantidade, descricao, registrado_por)
            VALUES (a.item_id, a.id, a.solicitante_id, a.responsavel_nome, a.evento, p_defeito - c_def, v_obs, auth.uid());
        END IF;
        PERFORM public.est_log(a.item_id, 'defeito', p_defeito, v_obs, a.id, a.solicitante_id, a.responsavel_nome,
            jsonb_build_object('evento', a.evento, 'codigos', v_cods->'defeito'));
    END IF;
    IF p_extraviada > 0 THEN
        UPDATE public.est_itens SET quantidade_total = greatest(quantidade_total - p_extraviada, 0) WHERE id = v_item.id;
        PERFORM public.est_log(a.item_id, 'extravio', p_extraviada, v_obs, a.id, a.solicitante_id, a.responsavel_nome,
            jsonb_build_object('evento', a.evento, 'codigos', v_cods->'extraviado'));
    END IF;

    v_novo := v_saldo - (p_devolvida + p_defeito + p_extraviada);
    IF v_novo = 0 THEN
        SELECT COALESCE(sum(quantidade_defeito + quantidade_extraviada), 0) INTO v_problema
        FROM public.est_devolucoes WHERE alocacao_id = p_id;
        UPDATE public.est_alocacoes SET status = CASE WHEN v_problema > 0 THEN 'problema' ELSE 'devolvido' END WHERE id = p_id;
    END IF;
    RETURN v_novo;
END;
$$;

-- ------------------------------------------------------------
-- 6. Decisão sobre defeito: descartar baixa o código
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_decidir_defeito(p_id uuid, p_decisao text, p_obs text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    d public.est_defeitos%ROWTYPE;
    v_obs text := nullif(btrim(p_obs), '');
    v_cod text;
BEGIN
    PERFORM public.est_exige_acesso();
    IF p_decisao NOT IN ('apto', 'descartado') THEN RAISE EXCEPTION 'Decisão inválida.'; END IF;
    IF v_obs IS NULL THEN RAISE EXCEPTION 'Escreva uma observação sobre a decisão.'; END IF;
    SELECT * INTO d FROM public.est_defeitos WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Defeito não encontrado.'; END IF;
    IF d.status <> 'em_defeito' THEN RAISE EXCEPTION 'Este defeito já foi decidido.'; END IF;
    IF p_decisao = 'descartado' THEN
        IF NOT public.gestor_comercial() THEN RAISE EXCEPTION 'Só Gestor ou Admin master pode descartar (baixar do estoque).'; END IF;
        UPDATE public.est_itens SET quantidade_total = greatest(quantidade_total - d.quantidade, 0) WHERE id = d.item_id;
        IF d.unidade_id IS NOT NULL THEN
            UPDATE public.est_unidades SET baixada = true, baixada_em = now(), motivo_baixa = 'Descartada após defeito' WHERE id = d.unidade_id;
        END IF;
    END IF;
    UPDATE public.est_defeitos SET status = p_decisao, decidido_por = auth.uid(), decidido_em = now(), obs_decisao = v_obs WHERE id = p_id;
    SELECT codigo INTO v_cod FROM public.est_unidades WHERE id = d.unidade_id;
    PERFORM public.est_log(d.item_id, CASE WHEN p_decisao = 'apto' THEN 'reparo' ELSE 'descarte' END, d.quantidade, v_obs,
        d.alocacao_id, d.solicitante_id, d.solicitante_nome,
        CASE WHEN v_cod IS NOT NULL THEN jsonb_build_object('codigos', jsonb_build_array(v_cod)) END);
END;
$$;

-- ------------------------------------------------------------
-- 7. Defeito e baixa de um código que está no estoque
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_defeito_unidade(p_unidade uuid, p_desc text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    v_un public.est_unidades%ROWTYPE;
    v_desc text := nullif(btrim(p_desc), '');
BEGIN
    PERFORM public.est_exige_acesso();
    IF v_desc IS NULL THEN RAISE EXCEPTION 'Descreva o defeito.'; END IF;
    SELECT * INTO v_un FROM public.est_unidades WHERE id = p_unidade FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Código não encontrado.'; END IF;
    IF v_un.baixada THEN RAISE EXCEPTION 'Este código já foi baixado.'; END IF;
    IF public.est_unidade_fora(p_unidade) THEN
        RAISE EXCEPTION 'Este código está retirado. Registre o defeito na devolução.';
    END IF;
    IF public.est_unidade_em_defeito(p_unidade) THEN RAISE EXCEPTION 'Este código já está em defeito.'; END IF;
    PERFORM 1 FROM public.est_itens WHERE id = v_un.item_id FOR UPDATE;
    INSERT INTO public.est_defeitos (item_id, quantidade, descricao, registrado_por, unidade_id)
    VALUES (v_un.item_id, 1, v_desc, auth.uid(), p_unidade);
    PERFORM public.est_log(v_un.item_id, 'defeito', 1, v_desc, NULL, NULL, NULL, jsonb_build_object('codigos', jsonb_build_array(v_un.codigo)));
END;
$$;

CREATE OR REPLACE FUNCTION public.est_baixar_unidade(p_unidade uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    v_un public.est_unidades%ROWTYPE;
    v_item public.est_itens%ROWTYPE;
    v_motivo text := nullif(btrim(p_motivo), '');
BEGIN
    PERFORM public.est_exige_acesso();
    IF NOT public.gestor_comercial() THEN RAISE EXCEPTION 'Só Gestor ou Admin master pode baixar um código do estoque.'; END IF;
    IF v_motivo IS NULL THEN RAISE EXCEPTION 'Escreva o motivo da baixa.'; END IF;
    SELECT * INTO v_un FROM public.est_unidades WHERE id = p_unidade FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Código não encontrado.'; END IF;
    IF v_un.baixada THEN RAISE EXCEPTION 'Este código já foi baixado.'; END IF;
    IF public.est_unidade_fora(p_unidade) OR public.est_unidade_em_defeito(p_unidade) THEN
        RAISE EXCEPTION 'Este código está retirado ou em defeito. Resolva isso antes de baixar.';
    END IF;
    SELECT * INTO v_item FROM public.est_itens WHERE id = v_un.item_id FOR UPDATE;
    IF v_item.quantidade_total - 1 < public.est_piso_item(v_item.id) THEN
        RAISE EXCEPTION 'O total do item não pode ficar abaixo do que está retirado ou em defeito.';
    END IF;
    UPDATE public.est_unidades SET baixada = true, baixada_em = now(), motivo_baixa = v_motivo WHERE id = p_unidade;
    UPDATE public.est_itens SET quantidade_total = quantidade_total - 1 WHERE id = v_item.id;
    PERFORM public.est_log(v_item.id, 'perda', -1, v_motivo, NULL, NULL, NULL, jsonb_build_object('codigos', jsonb_build_array(v_un.codigo)));
END;
$$;

-- ------------------------------------------------------------
-- 8. Quem pode executar o quê (só as funções novas/trocadas)
-- ------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
             WHERE s.nspname = 'public'
               AND p.proname IN ('est_unidade_fora', 'est_unidade_em_defeito', 'est_aplicar_codigos', 'est_salvar_item', 'est_retirar',
                                 'est_devolver', 'est_decidir_defeito', 'est_defeito_unidade', 'est_baixar_unidade') LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
        IF r.proname <> 'est_aplicar_codigos' THEN
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
        END IF;
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    END LOOP;
END $$;
