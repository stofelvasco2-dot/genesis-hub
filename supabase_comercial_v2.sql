-- ============================================================
-- Comercial Hub v2: solicitantes, devolução em etapas, defeitos,
-- histórico detalhado, avisos de atraso e operações atômicas.
-- Rode DEPOIS de supabase_estoque.sql e supabase_plataforma.sql.
-- Pode rodar mais de uma vez.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;

-- ------------------------------------------------------------
-- 1. Solicitantes (quem leva o material; não tem login)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS est_solicitantes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome text NOT NULL,
    nome_norm text NOT NULL,
    setor text,
    telefone text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_est_solicitantes_norm ON est_solicitantes(nome_norm);

-- nome sem acento, minúsculo, espaços extras removidos
CREATE OR REPLACE FUNCTION public.est_normalizar(p text)
RETURNS text LANGUAGE sql STABLE SET search_path = public, extensions AS $$
    SELECT lower(unaccent(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))));
$$;

-- devolve o id do solicitante, criando se for novo
CREATE OR REPLACE FUNCTION public.est_obter_solicitante(p_nome text, p_setor text DEFAULT NULL, p_tel text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    n text := public.est_normalizar(p_nome);
    v_id uuid;
BEGIN
    IF n = '' THEN RAISE EXCEPTION 'Informe o nome do solicitante.'; END IF;
    SELECT id INTO v_id FROM public.est_solicitantes WHERE nome_norm = n;
    IF v_id IS NULL THEN
        INSERT INTO public.est_solicitantes (nome, nome_norm, setor, telefone)
        VALUES (btrim(regexp_replace(p_nome, '\s+', ' ', 'g')), n, nullif(btrim(p_setor), ''), nullif(btrim(p_tel), ''))
        ON CONFLICT (nome_norm) DO NOTHING
        RETURNING id INTO v_id;
        IF v_id IS NULL THEN SELECT id INTO v_id FROM public.est_solicitantes WHERE nome_norm = n; END IF;
    END IF;
    RETURN v_id;
END;
$$;

-- ------------------------------------------------------------
-- 2. Colunas novas
-- ------------------------------------------------------------
ALTER TABLE est_itens ADD COLUMN IF NOT EXISTS arquivado_em timestamptz;

ALTER TABLE est_alocacoes ADD COLUMN IF NOT EXISTS solicitante_id uuid REFERENCES est_solicitantes(id) ON DELETE SET NULL;
ALTER TABLE est_alocacoes ADD COLUMN IF NOT EXISTS retirado_em timestamptz;
ALTER TABLE est_alocacoes ADD COLUMN IF NOT EXISTS retirado_por uuid REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_est_alocacoes_solicitante ON est_alocacoes(solicitante_id);

-- status "entregue": consumível que saiu e não volta
ALTER TABLE est_alocacoes DROP CONSTRAINT IF EXISTS est_alocacoes_status_check;
ALTER TABLE est_alocacoes ADD CONSTRAINT est_alocacoes_status_check
    CHECK (status IN ('reservado', 'retirado', 'entregue', 'devolvido', 'problema', 'cancelado'));
UPDATE est_alocacoes a SET status = 'entregue'
FROM est_itens i WHERE i.id = a.item_id AND i.tipo = 'consumivel' AND a.status = 'retirado';

ALTER TABLE est_movimentacoes ADD COLUMN IF NOT EXISTS detalhes jsonb;
ALTER TABLE est_movimentacoes ADD COLUMN IF NOT EXISTS solicitante_id uuid REFERENCES est_solicitantes(id) ON DELETE SET NULL;
ALTER TABLE est_movimentacoes ADD COLUMN IF NOT EXISTS solicitante_nome text;
ALTER TABLE est_movimentacoes DROP CONSTRAINT IF EXISTS est_movimentacoes_tipo_check;
ALTER TABLE est_movimentacoes ADD CONSTRAINT est_movimentacoes_tipo_check
    CHECK (tipo IN ('entrada', 'saida', 'retirada', 'devolucao', 'ajuste', 'perda',
                    'defeito', 'extravio', 'encontrado', 'reparo', 'descarte', 'edicao'));

-- migra nomes já digitados para solicitantes
INSERT INTO est_solicitantes (nome, nome_norm)
SELECT DISTINCT ON (public.est_normalizar(responsavel_nome))
       btrim(regexp_replace(responsavel_nome, '\s+', ' ', 'g')), public.est_normalizar(responsavel_nome)
FROM est_alocacoes
WHERE responsavel_nome IS NOT NULL AND btrim(responsavel_nome) <> ''
ON CONFLICT (nome_norm) DO NOTHING;
UPDATE est_alocacoes a SET solicitante_id = s.id
FROM est_solicitantes s
WHERE a.solicitante_id IS NULL AND a.responsavel_nome IS NOT NULL
  AND s.nome_norm = public.est_normalizar(a.responsavel_nome);

-- ------------------------------------------------------------
-- 3. Devoluções em etapas
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS est_devolucoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    alocacao_id uuid NOT NULL REFERENCES est_alocacoes(id) ON DELETE CASCADE,
    quantidade_devolvida integer NOT NULL DEFAULT 0 CHECK (quantidade_devolvida >= 0),
    quantidade_defeito integer NOT NULL DEFAULT 0 CHECK (quantidade_defeito >= 0),
    quantidade_extraviada integer NOT NULL DEFAULT 0 CHECK (quantidade_extraviada >= 0),
    obs text,
    registrado_por uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (quantidade_devolvida + quantidade_defeito + quantidade_extraviada > 0)
);
CREATE INDEX IF NOT EXISTS idx_est_devolucoes_aloc ON est_devolucoes(alocacao_id);

-- ------------------------------------------------------------
-- 4. Defeitos
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS est_defeitos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES est_itens(id) ON DELETE CASCADE,
    alocacao_id uuid REFERENCES est_alocacoes(id) ON DELETE SET NULL,
    solicitante_id uuid REFERENCES est_solicitantes(id) ON DELETE SET NULL,
    solicitante_nome text,
    evento text,
    quantidade integer NOT NULL CHECK (quantidade > 0),
    descricao text NOT NULL,
    status text NOT NULL DEFAULT 'em_defeito' CHECK (status IN ('em_defeito', 'apto', 'descartado')),
    registrado_por uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    decidido_por uuid REFERENCES users(id) ON DELETE SET NULL,
    decidido_em timestamptz,
    obs_decisao text
);
CREATE INDEX IF NOT EXISTS idx_est_defeitos_item ON est_defeitos(item_id, status);

-- ------------------------------------------------------------
-- 5. Controle dos avisos de atraso (1 por reserva por dia)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS est_avisos_log (
    alocacao_id uuid NOT NULL REFERENCES est_alocacoes(id) ON DELETE CASCADE,
    data date NOT NULL,
    PRIMARY KEY (alocacao_id, data)
);

-- ------------------------------------------------------------
-- 6. RLS das tabelas novas
-- ------------------------------------------------------------
ALTER TABLE est_solicitantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE est_devolucoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE est_defeitos ENABLE ROW LEVEL SECURITY;
ALTER TABLE est_avisos_log ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['est_solicitantes', 'est_devolucoes', 'est_defeitos', 'est_avisos_log']
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS "%s_all" ON public.%I', t, t);
        EXECUTE format('CREATE POLICY "%s_all" ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)', t, t);
        EXECUTE format('DROP POLICY IF EXISTS "exige_acesso_comercial" ON public.%I', t);
        EXECUTE format(
            'CREATE POLICY "exige_acesso_comercial" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.tem_acesso(''comercial'')) WITH CHECK (public.tem_acesso(''comercial''))',
            t
        );
    END LOOP;
END $$;

-- Sino e push passam a servir Marketing OU Comercial
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link text;
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['notifications', 'push_subscriptions']
    LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('DROP POLICY IF EXISTS "exige_acesso_marketing" ON public.%I', t);
            EXECUTE format('DROP POLICY IF EXISTS "exige_acesso_alguma_ferramenta" ON public.%I', t);
            EXECUTE format(
                'CREATE POLICY "exige_acesso_alguma_ferramenta" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.tem_acesso(''marketing'') OR public.tem_acesso(''comercial'')) WITH CHECK (public.tem_acesso(''marketing'') OR public.tem_acesso(''comercial''))',
                t
            );
        END IF;
    END LOOP;
END $$;

-- ------------------------------------------------------------
-- 7. Funções de apoio (cálculo de disponibilidade)
-- ------------------------------------------------------------
-- quanto da reserva ainda não voltou
CREATE OR REPLACE FUNCTION public.est_saldo(p_aloc uuid)
RETURNS integer LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT a.quantidade - COALESCE((
        SELECT sum(d.quantidade_devolvida + d.quantidade_defeito + d.quantidade_extraviada)
        FROM public.est_devolucoes d WHERE d.alocacao_id = a.id), 0)::integer
    FROM public.est_alocacoes a WHERE a.id = p_aloc;
$$;

-- unidades em defeito (ainda indisponíveis) de um item
CREATE OR REPLACE FUNCTION public.est_defeito_ativo(p_item uuid)
RETURNS integer LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT COALESCE(sum(quantidade), 0)::integer FROM public.est_defeitos WHERE item_id = p_item AND status = 'em_defeito';
$$;

-- quanto do item está comprometido num período (retiradas contam até voltar)
CREATE OR REPLACE FUNCTION public.est_ocupado(p_item uuid, p_ini date, p_fim date, p_ignorar uuid DEFAULT NULL)
RETURNS integer LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT COALESCE(sum(public.est_saldo(a.id)), 0)::integer
    FROM public.est_alocacoes a
    JOIN public.est_itens i ON i.id = a.item_id
    WHERE a.item_id = p_item
      AND (p_ignorar IS NULL OR a.id <> p_ignorar)
      AND ((i.tipo = 'duravel' AND a.status IN ('reservado', 'retirado'))
        OR (i.tipo = 'consumivel' AND a.status = 'reservado'))
      AND a.data_inicio <= p_fim
      AND (CASE WHEN a.status = 'retirado'
                THEN greatest(coalesce(a.devolver_ate, a.data_fim), a.data_fim, current_date)
                ELSE greatest(coalesce(a.devolver_ate, a.data_fim), a.data_fim) END) >= p_ini;
$$;

CREATE OR REPLACE FUNCTION public.est_log(
    p_item uuid, p_tipo text, p_qtd integer, p_motivo text, p_aloc uuid DEFAULT NULL,
    p_solic uuid DEFAULT NULL, p_solic_nome text DEFAULT NULL, p_detalhes jsonb DEFAULT NULL)
RETURNS void LANGUAGE sql SET search_path = public AS $$
    INSERT INTO public.est_movimentacoes (item_id, alocacao_id, tipo, quantidade, motivo, user_id, solicitante_id, solicitante_nome, detalhes)
    VALUES (p_item, p_aloc, p_tipo, p_qtd, p_motivo, auth.uid(), p_solic, p_solic_nome, p_detalhes);
$$;

-- ------------------------------------------------------------
-- 8. Reservas: criar evento + linhas, adicionar linhas, editar
-- ------------------------------------------------------------
-- linhas: [{item_id, quantidade, devolver_ate, solicitante_nome, setor, telefone}]
CREATE OR REPLACE FUNCTION public.est_inserir_linhas(p_evento public.est_eventos, p_linhas jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    l jsonb;
    v_item public.est_itens%ROWTYPE;
    v_qtd integer;
    v_prazo date;
    v_fim date;
    v_solic uuid;
    v_nome text;
    v_livre integer;
BEGIN
    FOR l IN SELECT * FROM jsonb_array_elements(p_linhas) LOOP
        v_qtd := (l->>'quantidade')::integer;
        IF v_qtd IS NULL OR v_qtd <= 0 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
        -- trava o item para duas pessoas não reservarem ao mesmo tempo
        SELECT * INTO v_item FROM public.est_itens WHERE id = (l->>'item_id')::uuid FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado.'; END IF;
        IF NOT v_item.ativo THEN RAISE EXCEPTION '"%" está arquivado e não pode ser reservado.', v_item.nome; END IF;

        v_prazo := coalesce(nullif(l->>'devolver_ate', '')::date, p_evento.data_fim);
        IF v_prazo < p_evento.data_inicio THEN RAISE EXCEPTION 'A data de devolução não pode ser antes do início do evento.'; END IF;
        v_fim := greatest(p_evento.data_fim, v_prazo);

        v_livre := v_item.quantidade_total - public.est_defeito_ativo(v_item.id)
                   - public.est_ocupado(v_item.id, p_evento.data_inicio, v_fim);
        IF v_qtd > v_livre THEN
            RAISE EXCEPTION 'Conflito: só % un. de "%" disponíveis nesse período (total %, em defeito %, você pediu %).',
                greatest(v_livre, 0), v_item.nome, v_item.quantidade_total, public.est_defeito_ativo(v_item.id), v_qtd;
        END IF;

        v_solic := public.est_obter_solicitante(l->>'solicitante_nome', l->>'setor', l->>'telefone');
        SELECT nome INTO v_nome FROM public.est_solicitantes WHERE id = v_solic;

        INSERT INTO public.est_alocacoes
            (evento_id, item_id, evento, local_evento, data_inicio, data_fim, quantidade, devolver_ate,
             solicitante_id, responsavel_nome, status, created_by)
        VALUES
            (p_evento.id, v_item.id, p_evento.nome, p_evento.local_evento, p_evento.data_inicio, p_evento.data_fim,
             v_qtd, v_prazo, v_solic, v_nome, 'reservado', auth.uid());
    END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.est_criar_evento(p_evento jsonb, p_linhas jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    ev public.est_eventos;
BEGIN
    INSERT INTO public.est_eventos (nome, local_evento, data_inicio, data_fim, observacoes, created_by)
    VALUES (btrim(p_evento->>'nome'), nullif(btrim(p_evento->>'local_evento'), ''),
            (p_evento->>'data_inicio')::date, (p_evento->>'data_fim')::date,
            nullif(btrim(p_evento->>'observacoes'), ''), auth.uid())
    RETURNING * INTO ev;
    PERFORM public.est_inserir_linhas(ev, p_linhas);
    RETURN ev.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.est_adicionar_linhas(p_evento_id uuid, p_linhas jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    ev public.est_eventos;
BEGIN
    SELECT * INTO ev FROM public.est_eventos WHERE id = p_evento_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Evento não encontrado.'; END IF;
    PERFORM public.est_inserir_linhas(ev, p_linhas);
END;
$$;

-- edita uma linha. Reservada: quantidade, prazo, solicitante, observações.
-- Retirada: só prazo e observações (entra no histórico).
CREATE OR REPLACE FUNCTION public.est_editar_alocacao(p_id uuid, p_dados jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    a public.est_alocacoes%ROWTYPE;
    v_item public.est_itens%ROWTYPE;
    v_qtd integer;
    v_prazo date;
    v_livre integer;
    v_solic uuid;
    v_nome text;
BEGIN
    SELECT * INTO a FROM public.est_alocacoes WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserva não encontrada.'; END IF;
    SELECT * INTO v_item FROM public.est_itens WHERE id = a.item_id FOR UPDATE;

    v_prazo := coalesce(nullif(p_dados->>'devolver_ate', '')::date, a.devolver_ate, a.data_fim);
    IF v_prazo < a.data_inicio THEN RAISE EXCEPTION 'A data de devolução não pode ser antes do início do evento.'; END IF;

    IF a.status = 'retirado' THEN
        IF v_prazo IS DISTINCT FROM a.devolver_ate THEN
            UPDATE public.est_alocacoes SET devolver_ate = v_prazo WHERE id = p_id;
            PERFORM public.est_log(a.item_id, 'edicao', 0,
                format('Prazo de devolução alterado de %s para %s', to_char(coalesce(a.devolver_ate, a.data_fim), 'DD/MM/YYYY'), to_char(v_prazo, 'DD/MM/YYYY')),
                a.id, a.solicitante_id, a.responsavel_nome);
        END IF;
        IF p_dados ? 'observacoes' THEN
            UPDATE public.est_alocacoes SET observacoes = nullif(btrim(p_dados->>'observacoes'), '') WHERE id = p_id;
        END IF;
        RETURN;
    END IF;

    IF a.status <> 'reservado' THEN RAISE EXCEPTION 'Só reservas ainda não retiradas podem ser editadas.'; END IF;

    v_qtd := coalesce(nullif(p_dados->>'quantidade', '')::integer, a.quantidade);
    IF v_qtd <= 0 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
    v_livre := v_item.quantidade_total - public.est_defeito_ativo(v_item.id)
               - public.est_ocupado(v_item.id, a.data_inicio, greatest(a.data_fim, v_prazo), p_id);
    IF v_qtd > v_livre THEN
        RAISE EXCEPTION 'Conflito: só % un. de "%" disponíveis nesse período.', greatest(v_livre, 0), v_item.nome;
    END IF;

    v_solic := a.solicitante_id;
    v_nome := a.responsavel_nome;
    IF nullif(btrim(p_dados->>'solicitante_nome'), '') IS NOT NULL THEN
        v_solic := public.est_obter_solicitante(p_dados->>'solicitante_nome', p_dados->>'setor', p_dados->>'telefone');
        SELECT nome INTO v_nome FROM public.est_solicitantes WHERE id = v_solic;
    END IF;

    UPDATE public.est_alocacoes
       SET quantidade = v_qtd, devolver_ate = v_prazo, solicitante_id = v_solic, responsavel_nome = v_nome,
           observacoes = CASE WHEN p_dados ? 'observacoes' THEN nullif(btrim(p_dados->>'observacoes'), '') ELSE observacoes END
     WHERE id = p_id;
END;
$$;

-- edita os dados do evento (só se todas as linhas ainda estão reservadas/canceladas, para mudar datas)
CREATE OR REPLACE FUNCTION public.est_editar_evento(p_id uuid, p_dados jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    ev public.est_eventos%ROWTYPE;
    v_ini date;
    v_fim date;
    a public.est_alocacoes%ROWTYPE;
    v_item public.est_itens%ROWTYPE;
    v_livre integer;
    v_nome text;
BEGIN
    SELECT * INTO ev FROM public.est_eventos WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Evento não encontrado.'; END IF;
    v_nome := coalesce(nullif(btrim(p_dados->>'nome'), ''), ev.nome);
    v_ini := coalesce(nullif(p_dados->>'data_inicio', '')::date, ev.data_inicio);
    v_fim := coalesce(nullif(p_dados->>'data_fim', '')::date, ev.data_fim);
    IF v_fim < v_ini THEN RAISE EXCEPTION 'A data final não pode ser antes da inicial.'; END IF;

    IF (v_ini <> ev.data_inicio OR v_fim <> ev.data_fim) THEN
        IF EXISTS (SELECT 1 FROM public.est_alocacoes WHERE evento_id = p_id AND status NOT IN ('reservado', 'cancelado')) THEN
            RAISE EXCEPTION 'Não dá para mudar as datas: há itens já retirados ou devolvidos neste evento.';
        END IF;
        FOR a IN SELECT * FROM public.est_alocacoes WHERE evento_id = p_id AND status = 'reservado' LOOP
            SELECT * INTO v_item FROM public.est_itens WHERE id = a.item_id FOR UPDATE;
            v_livre := v_item.quantidade_total - public.est_defeito_ativo(v_item.id)
                       - public.est_ocupado(v_item.id, v_ini, greatest(v_fim, coalesce(a.devolver_ate, v_fim)), a.id);
            IF a.quantidade > v_livre THEN
                RAISE EXCEPTION 'Conflito nas novas datas: só % un. de "%" disponíveis.', greatest(v_livre, 0), v_item.nome;
            END IF;
        END LOOP;
    END IF;

    UPDATE public.est_eventos
       SET nome = v_nome, data_inicio = v_ini, data_fim = v_fim,
           local_evento = CASE WHEN p_dados ? 'local_evento' THEN nullif(btrim(p_dados->>'local_evento'), '') ELSE local_evento END,
           observacoes = CASE WHEN p_dados ? 'observacoes' THEN nullif(btrim(p_dados->>'observacoes'), '') ELSE observacoes END
     WHERE id = p_id;

    UPDATE public.est_alocacoes
       SET evento = v_nome, data_inicio = v_ini, data_fim = v_fim,
           devolver_ate = CASE WHEN status = 'reservado' AND (devolver_ate IS NULL OR devolver_ate = ev.data_fim OR devolver_ate < v_ini) THEN v_fim ELSE devolver_ate END,
           local_evento = CASE WHEN p_dados ? 'local_evento' THEN nullif(btrim(p_dados->>'local_evento'), '') ELSE local_evento END
     WHERE evento_id = p_id;
END;
$$;

-- ------------------------------------------------------------
-- 9. Retirada e devolução
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_retirar(p_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    a public.est_alocacoes%ROWTYPE;
    v_item public.est_itens%ROWTYPE;
    v_fora integer;
BEGIN
    SELECT * INTO a FROM public.est_alocacoes WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserva não encontrada.'; END IF;
    IF a.status <> 'reservado' THEN RAISE EXCEPTION 'Esta reserva não está mais como "reservada".'; END IF;
    SELECT * INTO v_item FROM public.est_itens WHERE id = a.item_id FOR UPDATE;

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
    END IF;

    PERFORM public.est_log(a.item_id, 'retirada', a.quantidade, a.evento, a.id, a.solicitante_id, a.responsavel_nome,
        jsonb_build_object('evento', a.evento, 'prazo', coalesce(a.devolver_ate, a.data_fim)));
END;
$$;

CREATE OR REPLACE FUNCTION public.est_devolver(
    p_id uuid, p_devolvida integer, p_defeito integer, p_extraviada integer, p_obs text)
RETURNS integer LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    a public.est_alocacoes%ROWTYPE;
    v_item public.est_itens%ROWTYPE;
    v_saldo integer;
    v_novo integer;
    v_problema integer;
    v_obs text := nullif(btrim(p_obs), '');
BEGIN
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

    INSERT INTO public.est_devolucoes (alocacao_id, quantidade_devolvida, quantidade_defeito, quantidade_extraviada, obs, registrado_por)
    VALUES (p_id, p_devolvida, p_defeito, p_extraviada, v_obs, auth.uid());

    IF p_devolvida > 0 THEN
        PERFORM public.est_log(a.item_id, 'devolucao', p_devolvida, a.evento, a.id, a.solicitante_id, a.responsavel_nome,
            jsonb_build_object('evento', a.evento, 'obs', v_obs));
    END IF;
    IF p_defeito > 0 THEN
        INSERT INTO public.est_defeitos (item_id, alocacao_id, solicitante_id, solicitante_nome, evento, quantidade, descricao, registrado_por)
        VALUES (a.item_id, a.id, a.solicitante_id, a.responsavel_nome, a.evento, p_defeito, v_obs, auth.uid());
        PERFORM public.est_log(a.item_id, 'defeito', p_defeito, v_obs, a.id, a.solicitante_id, a.responsavel_nome,
            jsonb_build_object('evento', a.evento));
    END IF;
    IF p_extraviada > 0 THEN
        UPDATE public.est_itens SET quantidade_total = greatest(quantidade_total - p_extraviada, 0) WHERE id = v_item.id;
        PERFORM public.est_log(a.item_id, 'extravio', p_extraviada, v_obs, a.id, a.solicitante_id, a.responsavel_nome,
            jsonb_build_object('evento', a.evento));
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
-- 10. Defeitos
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_registrar_defeito(p_item uuid, p_qtd integer, p_desc text)
RETURNS void LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    v_item public.est_itens%ROWTYPE;
    v_desc text := nullif(btrim(p_desc), '');
BEGIN
    IF p_qtd IS NULL OR p_qtd <= 0 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
    IF v_desc IS NULL THEN RAISE EXCEPTION 'Descreva o defeito.'; END IF;
    SELECT * INTO v_item FROM public.est_itens WHERE id = p_item FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado.'; END IF;
    IF p_qtd > v_item.quantidade_total - public.est_defeito_ativo(p_item) THEN
        RAISE EXCEPTION 'Há menos unidades do que isso fora de defeito.';
    END IF;
    INSERT INTO public.est_defeitos (item_id, quantidade, descricao, registrado_por) VALUES (p_item, p_qtd, v_desc, auth.uid());
    PERFORM public.est_log(p_item, 'defeito', p_qtd, v_desc);
END;
$$;

CREATE OR REPLACE FUNCTION public.est_decidir_defeito(p_id uuid, p_decisao text, p_obs text)
RETURNS void LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    d public.est_defeitos%ROWTYPE;
    v_obs text := nullif(btrim(p_obs), '');
BEGIN
    IF p_decisao NOT IN ('apto', 'descartado') THEN RAISE EXCEPTION 'Decisão inválida.'; END IF;
    IF v_obs IS NULL THEN RAISE EXCEPTION 'Escreva uma observação sobre a decisão.'; END IF;
    SELECT * INTO d FROM public.est_defeitos WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Defeito não encontrado.'; END IF;
    IF d.status <> 'em_defeito' THEN RAISE EXCEPTION 'Este defeito já foi decidido.'; END IF;
    IF p_decisao = 'descartado' THEN
        IF NOT public.gestor_comercial() THEN RAISE EXCEPTION 'Só Gestor ou Admin master pode descartar (baixar do estoque).'; END IF;
        UPDATE public.est_itens SET quantidade_total = greatest(quantidade_total - d.quantidade, 0) WHERE id = d.item_id;
    END IF;
    UPDATE public.est_defeitos SET status = p_decisao, decidido_por = auth.uid(), decidido_em = now(), obs_decisao = v_obs WHERE id = p_id;
    PERFORM public.est_log(d.item_id, CASE WHEN p_decisao = 'apto' THEN 'reparo' ELSE 'descarte' END, d.quantidade, v_obs,
        d.alocacao_id, d.solicitante_id, d.solicitante_nome);
END;
$$;

-- ------------------------------------------------------------
-- 11. Exclusões e arquivamento (com regras de permissão)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_excluir_alocacao(p_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE a public.est_alocacoes%ROWTYPE;
BEGIN
    SELECT * INTO a FROM public.est_alocacoes WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    IF (a.status NOT IN ('reservado', 'cancelado')
        OR EXISTS (SELECT 1 FROM public.est_defeitos WHERE alocacao_id = p_id AND status = 'em_defeito'))
       AND NOT public.gestor_comercial() THEN
        RAISE EXCEPTION 'Só Gestor ou Admin master pode excluir uma reserva já retirada ou com defeito em aberto.';
    END IF;
    DELETE FROM public.est_movimentacoes WHERE alocacao_id = p_id;
    DELETE FROM public.est_alocacoes WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.est_excluir_evento(p_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF (EXISTS (SELECT 1 FROM public.est_alocacoes WHERE evento_id = p_id AND status NOT IN ('reservado', 'cancelado'))
        OR EXISTS (SELECT 1 FROM public.est_defeitos d JOIN public.est_alocacoes x ON x.id = d.alocacao_id
                   WHERE x.evento_id = p_id AND d.status = 'em_defeito'))
       AND NOT public.gestor_comercial() THEN
        RAISE EXCEPTION 'Só Gestor ou Admin master pode excluir um evento com itens já retirados ou com defeito em aberto.';
    END IF;
    DELETE FROM public.est_movimentacoes WHERE alocacao_id IN (SELECT id FROM public.est_alocacoes WHERE evento_id = p_id);
    DELETE FROM public.est_eventos WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.est_arquivar_item(p_id uuid, p_arquivar boolean)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NOT public.gestor_comercial() THEN RAISE EXCEPTION 'Só Gestor ou Admin master pode arquivar itens.'; END IF;
    IF p_arquivar THEN
        IF EXISTS (SELECT 1 FROM public.est_alocacoes
                   WHERE item_id = p_id AND (status = 'retirado' OR (status = 'reservado' AND data_fim >= current_date))) THEN
            RAISE EXCEPTION 'Não dá para arquivar: há reservas ativas ou futuras deste item.';
        END IF;
        IF EXISTS (SELECT 1 FROM public.est_defeitos WHERE item_id = p_id AND status = 'em_defeito') THEN
            RAISE EXCEPTION 'Não dá para arquivar: há defeitos em aberto neste item.';
        END IF;
        UPDATE public.est_itens SET ativo = false, arquivado_em = now() WHERE id = p_id;
    ELSE
        UPDATE public.est_itens SET ativo = true, arquivado_em = NULL WHERE id = p_id;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.est_excluir_item_definitivo(p_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NOT public.is_admin_master() THEN RAISE EXCEPTION 'Só o Admin master exclui definitivamente. Use "Arquivar".'; END IF;
    IF EXISTS (SELECT 1 FROM public.est_alocacoes WHERE item_id = p_id) OR EXISTS (SELECT 1 FROM public.est_defeitos WHERE item_id = p_id) THEN
        RAISE EXCEPTION 'Este item tem histórico. Arquive em vez de excluir.';
    END IF;
    DELETE FROM public.est_itens WHERE id = p_id;
END;
$$;

-- ------------------------------------------------------------
-- 12. Atrasos (usada pela rotina diária, com a chave de serviço)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_atrasos()
RETURNS TABLE (alocacao_id uuid, item_nome text, saldo integer, solicitante_nome text, setor text, telefone text,
               evento text, prazo date, dias integer)
LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT a.id, i.nome, public.est_saldo(a.id), coalesce(s.nome, a.responsavel_nome), s.setor, s.telefone,
           a.evento, coalesce(a.devolver_ate, a.data_fim), (current_date - coalesce(a.devolver_ate, a.data_fim))::integer
    FROM public.est_alocacoes a
    JOIN public.est_itens i ON i.id = a.item_id
    LEFT JOIN public.est_solicitantes s ON s.id = a.solicitante_id
    WHERE a.status = 'retirado' AND i.tipo = 'duravel'
      AND coalesce(a.devolver_ate, a.data_fim) < current_date
      AND public.est_saldo(a.id) > 0;
$$;

-- permissão de execução das funções para usuários logados
DO $$
DECLARE f text;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'est_criar_evento(jsonb, jsonb)', 'est_adicionar_linhas(uuid, jsonb)', 'est_editar_alocacao(uuid, jsonb)',
        'est_editar_evento(uuid, jsonb)', 'est_retirar(uuid)', 'est_devolver(uuid, integer, integer, integer, text)',
        'est_registrar_defeito(uuid, integer, text)', 'est_decidir_defeito(uuid, text, text)',
        'est_excluir_alocacao(uuid)', 'est_excluir_evento(uuid)', 'est_arquivar_item(uuid, boolean)',
        'est_excluir_item_definitivo(uuid)']
    LOOP
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
    END LOOP;
END $$;
