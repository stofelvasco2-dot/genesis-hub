-- ============================================================
-- Comercial Hub v3: segurança por papel + correções de regra.
-- NÃO apaga nenhum dado: só troca funções e regras de acesso (RLS).
-- Rode DEPOIS do supabase_comercial_v2.sql. Pode rodar mais de uma vez.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Guarda de acesso usada pelas funções (que passam a rodar com
--    privilégio do dono, então precisam checar quem chamou)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_exige_acesso()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.tem_acesso('comercial') THEN
        RAISE EXCEPTION 'Sem acesso ao Comercial Hub.';
    END IF;
END;
$$;

-- ------------------------------------------------------------
-- 2. Cálculo de ocupação: consumível soma tudo que está reservado
--    (não depende de datas); fuso de Brasília
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_ocupado(p_item uuid, p_ini date, p_fim date, p_ignorar uuid DEFAULT NULL)
RETURNS integer LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT COALESCE(sum(public.est_saldo(a.id)), 0)::integer
    FROM public.est_alocacoes a
    JOIN public.est_itens i ON i.id = a.item_id
    WHERE a.item_id = p_item
      AND (p_ignorar IS NULL OR a.id <> p_ignorar)
      AND (
        (i.tipo = 'consumivel' AND a.status = 'reservado')
        OR (i.tipo = 'duravel' AND a.status IN ('reservado', 'retirado')
            AND a.data_inicio <= p_fim
            AND (CASE WHEN a.status = 'retirado'
                      THEN greatest(coalesce(a.devolver_ate, a.data_fim), a.data_fim, (now() AT TIME ZONE 'America/Sao_Paulo')::date)
                      ELSE greatest(coalesce(a.devolver_ate, a.data_fim), a.data_fim) END) >= p_ini)
      );
$$;

CREATE OR REPLACE FUNCTION public.est_atrasos()
RETURNS TABLE (alocacao_id uuid, item_nome text, saldo integer, solicitante_nome text, setor text, telefone text,
               evento text, prazo date, dias integer)
LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT a.id, i.nome, public.est_saldo(a.id), coalesce(s.nome, a.responsavel_nome), s.setor, s.telefone,
           a.evento, coalesce(a.devolver_ate, a.data_fim),
           ((now() AT TIME ZONE 'America/Sao_Paulo')::date - coalesce(a.devolver_ate, a.data_fim))::integer
    FROM public.est_alocacoes a
    JOIN public.est_itens i ON i.id = a.item_id
    LEFT JOIN public.est_solicitantes s ON s.id = a.solicitante_id
    WHERE a.status = 'retirado' AND i.tipo = 'duravel'
      AND coalesce(a.devolver_ate, a.data_fim) < (now() AT TIME ZONE 'America/Sao_Paulo')::date
      AND public.est_saldo(a.id) > 0;
$$;

-- ------------------------------------------------------------
-- 3. Solicitantes: completa setor/telefone e renomeia em todo o histórico
-- ------------------------------------------------------------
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
    ELSE
        UPDATE public.est_solicitantes
           SET setor = coalesce(setor, nullif(btrim(p_setor), '')),
               telefone = coalesce(telefone, nullif(btrim(p_tel), ''))
         WHERE id = v_id AND (setor IS NULL OR telefone IS NULL);
    END IF;
    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.est_renomear_solicitante(p_id uuid, p_nome text, p_setor text, p_tel text)
RETURNS void LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    v_nome text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
BEGIN
    IF v_nome = '' THEN RAISE EXCEPTION 'Informe o nome.'; END IF;
    BEGIN
        UPDATE public.est_solicitantes
           SET nome = v_nome, nome_norm = public.est_normalizar(v_nome),
               setor = nullif(btrim(p_setor), ''), telefone = nullif(btrim(p_tel), '')
         WHERE id = p_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'Já existe um solicitante com esse nome.';
    END;
    UPDATE public.est_alocacoes SET responsavel_nome = v_nome WHERE solicitante_id = p_id;
    UPDATE public.est_movimentacoes SET solicitante_nome = v_nome WHERE solicitante_id = p_id;
    UPDATE public.est_defeitos SET solicitante_nome = v_nome WHERE solicitante_id = p_id;
END;
$$;

-- ------------------------------------------------------------
-- 4. Itens: salvar e movimentar com travas (sem sobrescrever o que outro fez)
-- ------------------------------------------------------------
-- piso: unidades que não podem faltar do total (retiradas em aberto + defeitos)
CREATE OR REPLACE FUNCTION public.est_piso_item(p_item uuid)
RETURNS integer LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT (public.est_defeito_ativo(p_item) + COALESCE((
        SELECT sum(public.est_saldo(a.id)) FROM public.est_alocacoes a
        JOIN public.est_itens i ON i.id = a.item_id
        WHERE a.item_id = p_item AND a.status = 'retirado' AND i.tipo = 'duravel'), 0))::integer;
$$;

CREATE OR REPLACE FUNCTION public.est_salvar_item(p_id uuid, p_dados jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
    v_nome text := btrim(coalesce(p_dados->>'nome', ''));
    v_qtd integer;
    v_old public.est_itens%ROWTYPE;
    v_id uuid := p_id;
BEGIN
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
    RETURN p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.est_movimentar(p_item uuid, p_tipo text, p_qtd integer, p_motivo text)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
    v_item public.est_itens%ROWTYPE;
    v_delta integer;
BEGIN
    IF p_tipo NOT IN ('entrada', 'perda', 'ajuste', 'encontrado') THEN RAISE EXCEPTION 'Tipo inválido.'; END IF;
    IF p_qtd IS NULL OR p_qtd = 0 OR (p_tipo <> 'ajuste' AND p_qtd < 0) THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
    SELECT * INTO v_item FROM public.est_itens WHERE id = p_item FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado.'; END IF;
    v_delta := CASE WHEN p_tipo = 'perda' THEN -p_qtd ELSE p_qtd END;
    IF v_item.quantidade_total + v_delta < public.est_piso_item(p_item) THEN
        RAISE EXCEPTION 'O total não pode ficar abaixo de % un. (itens retirados ou em defeito).', public.est_piso_item(p_item);
    END IF;
    UPDATE public.est_itens SET quantidade_total = quantidade_total + v_delta WHERE id = p_item;
    PERFORM public.est_log(p_item, p_tipo, v_delta, nullif(btrim(p_motivo), ''));
END;
$$;

CREATE OR REPLACE FUNCTION public.est_cancelar(p_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE a public.est_alocacoes%ROWTYPE;
BEGIN
    SELECT * INTO a FROM public.est_alocacoes WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserva não encontrada.'; END IF;
    IF a.status <> 'reservado' THEN
        RAISE EXCEPTION 'Esta reserva já mudou de situação (agora: %). Atualize a tela.', a.status;
    END IF;
    UPDATE public.est_alocacoes SET status = 'cancelado' WHERE id = p_id;
    PERFORM public.est_log(a.item_id, 'edicao', 0, 'Reserva cancelada', a.id, a.solicitante_id, a.responsavel_nome);
END;
$$;

-- defeito pelo catálogo não pode contar unidades que estão fora (retiradas)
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
    IF p_qtd > v_item.quantidade_total - public.est_piso_item(p_item) THEN
        RAISE EXCEPTION 'Só % un. estão no estoque agora (as demais estão retiradas ou já em defeito). Registre o defeito das retiradas na devolução.',
            greatest(v_item.quantidade_total - public.est_piso_item(p_item), 0);
    END IF;
    INSERT INTO public.est_defeitos (item_id, quantidade, descricao, registrado_por) VALUES (p_item, p_qtd, v_desc, auth.uid());
    PERFORM public.est_log(p_item, 'defeito', p_qtd, v_desc);
END;
$$;

-- ------------------------------------------------------------
-- 5. Eventos e reservas: validações extras
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.est_criar_evento(p_evento jsonb, p_linhas jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    ev public.est_eventos;
BEGIN
    IF btrim(coalesce(p_evento->>'nome', '')) = '' THEN RAISE EXCEPTION 'Informe o nome do evento.'; END IF;
    IF (p_evento->>'data_fim')::date < (p_evento->>'data_inicio')::date THEN
        RAISE EXCEPTION 'A data final não pode ser antes da inicial.';
    END IF;
    IF p_linhas IS NULL OR jsonb_typeof(p_linhas) <> 'array' OR jsonb_array_length(p_linhas) = 0 THEN
        RAISE EXCEPTION 'Adicione pelo menos um item ao evento.';
    END IF;
    INSERT INTO public.est_eventos (nome, local_evento, data_inicio, data_fim, observacoes, created_by)
    VALUES (btrim(p_evento->>'nome'), nullif(btrim(p_evento->>'local_evento'), ''),
            (p_evento->>'data_inicio')::date, (p_evento->>'data_fim')::date,
            nullif(btrim(p_evento->>'observacoes'), ''), auth.uid())
    RETURNING * INTO ev;
    PERFORM public.est_inserir_linhas(ev, p_linhas);
    RETURN ev.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.est_editar_alocacao(p_id uuid, p_dados jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    a public.est_alocacoes%ROWTYPE;
    v_item public.est_itens%ROWTYPE;
    v_qtd integer;
    v_prazo date;
    v_prazo_antigo date;
    v_livre integer;
    v_solic uuid;
    v_nome text;
BEGIN
    SELECT * INTO a FROM public.est_alocacoes WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserva não encontrada.'; END IF;
    SELECT * INTO v_item FROM public.est_itens WHERE id = a.item_id FOR UPDATE;

    v_prazo_antigo := coalesce(a.devolver_ate, a.data_fim);
    v_prazo := coalesce(nullif(p_dados->>'devolver_ate', '')::date, v_prazo_antigo);
    IF v_prazo < a.data_inicio THEN RAISE EXCEPTION 'A data de devolução não pode ser antes do início do evento.'; END IF;

    IF a.status = 'retirado' THEN
        IF v_prazo > v_prazo_antigo AND v_item.tipo = 'duravel' THEN
            -- prorrogar não pode atropelar reservas futuras do mesmo item
            IF public.est_saldo(p_id) + public.est_defeito_ativo(v_item.id)
               + public.est_ocupado(v_item.id, v_prazo_antigo + 1, v_prazo, p_id) > v_item.quantidade_total THEN
                RAISE EXCEPTION 'Não dá para prorrogar: há reservas desse item no período extra.';
            END IF;
        END IF;
        IF v_prazo IS DISTINCT FROM v_prazo_antigo THEN
            UPDATE public.est_alocacoes SET devolver_ate = v_prazo WHERE id = p_id;
            PERFORM public.est_log(a.item_id, 'edicao', 0,
                format('Prazo de devolução alterado de %s para %s', to_char(v_prazo_antigo, 'DD/MM/YYYY'), to_char(v_prazo, 'DD/MM/YYYY')),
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

-- edição do evento: usa o prazo novo (e não o antigo) ao conferir conflito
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
    v_prazo date;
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
        FOR a IN SELECT * FROM public.est_alocacoes WHERE evento_id = p_id AND status = 'reservado' ORDER BY item_id LOOP
            SELECT * INTO v_item FROM public.est_itens WHERE id = a.item_id FOR UPDATE;
            v_prazo := CASE WHEN a.devolver_ate IS NULL OR a.devolver_ate = ev.data_fim OR a.devolver_ate < v_ini
                            THEN v_fim ELSE a.devolver_ate END;
            v_livre := v_item.quantidade_total - public.est_defeito_ativo(v_item.id)
                       - public.est_ocupado(v_item.id, v_ini, greatest(v_fim, v_prazo), a.id);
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
-- 6. Convites: Gestor do Comercial só cria convite comum do Comercial,
--    convites expiram e não rebaixam quem já usa o Marketing
-- ------------------------------------------------------------
ALTER TABLE convites ADD COLUMN IF NOT EXISTS expira_em timestamptz DEFAULT (now() + interval '30 days');

DROP POLICY IF EXISTS "convites_criar" ON convites;
CREATE POLICY "convites_criar" ON convites FOR INSERT TO authenticated
    WITH CHECK (public.is_admin_master()
        OR (ferramentas = ARRAY['comercial']::text[] AND public.gestor_comercial()
            AND nivel_marketing = 'Colaborador' AND created_by = auth.uid()));

CREATE OR REPLACE FUNCTION public.ver_convite(p uuid)
RETURNS TABLE (nome text, email text, ferramentas text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT c.nome, c.email, c.ferramentas FROM public.convites c
    WHERE c.id = p AND c.usado_em IS NULL AND (c.expira_em IS NULL OR c.expira_em > now());
$$;
GRANT EXECUTE ON FUNCTION public.ver_convite(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.consumir_convite(p uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    c public.convites%ROWTYPE;
    mail text;
    f text;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
    SELECT * INTO c FROM public.convites
     WHERE id = p AND usado_em IS NULL AND (expira_em IS NULL OR expira_em > now());
    IF NOT FOUND THEN RETURN; END IF;
    SELECT email INTO mail FROM auth.users WHERE id = auth.uid();
    IF c.email IS NOT NULL AND lower(c.email) <> lower(mail) THEN
        RAISE EXCEPTION 'Este convite é para outro e-mail';
    END IF;

    INSERT INTO public.users (id, name, email, role, department)
    VALUES (auth.uid(), c.nome, mail, c.nivel_marketing, NULL)
    ON CONFLICT (id) DO UPDATE
        SET name = CASE WHEN EXISTS (SELECT 1 FROM public.acessos WHERE user_id = auth.uid() AND ferramenta = 'marketing')
                        THEN public.users.name ELSE EXCLUDED.name END,
            role = CASE WHEN EXISTS (SELECT 1 FROM public.acessos WHERE user_id = auth.uid() AND ferramenta = 'marketing')
                        THEN public.users.role ELSE EXCLUDED.role END;

    FOREACH f IN ARRAY c.ferramentas LOOP
        INSERT INTO public.acessos (user_id, ferramenta, nivel)
        VALUES (auth.uid(), f, CASE WHEN f = 'comercial' THEN c.nivel_comercial ELSE c.nivel_marketing END)
        ON CONFLICT (user_id, ferramenta) DO UPDATE SET nivel = EXCLUDED.nivel;
    END LOOP;

    UPDATE public.convites SET usado_em = now() WHERE id = p;
END;
$$;
GRANT EXECUTE ON FUNCTION public.consumir_convite(uuid) TO authenticated;

-- ------------------------------------------------------------
-- 7. Todas as funções est_* passam a rodar com privilégio do dono,
--    checando acesso ao Comercial no começo (a escrita direta nas
--    tabelas será fechada no passo 8). Usa a própria definição atual.
-- ------------------------------------------------------------
DO $$
DECLARE
    nomes text[] := ARRAY[
        'est_criar_evento', 'est_adicionar_linhas', 'est_inserir_linhas', 'est_editar_alocacao', 'est_editar_evento',
        'est_retirar', 'est_devolver', 'est_registrar_defeito', 'est_decidir_defeito', 'est_excluir_alocacao',
        'est_excluir_evento', 'est_arquivar_item', 'est_excluir_item_definitivo', 'est_salvar_item',
        'est_movimentar', 'est_cancelar', 'est_renomear_solicitante'];
    n text;
    r record;
    def text;
BEGIN
    FOREACH n IN ARRAY nomes LOOP
        FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
                 WHERE s.nspname = 'public' AND p.proname = n LOOP
            def := pg_get_functiondef(r.oid);
            IF position('est_exige_acesso' IN def) = 0 THEN
                def := regexp_replace(def, '\mBEGIN\M', 'BEGIN PERFORM public.est_exige_acesso();');
            END IF;
            IF def !~* 'SECURITY DEFINER' THEN
                def := replace(def, 'LANGUAGE plpgsql', 'LANGUAGE plpgsql SECURITY DEFINER');
            END IF;
            def := replace(def, 'current_date', '(now() AT TIME ZONE ''America/Sao_Paulo'')::date');
            EXECUTE def;
        END LOOP;
    END LOOP;
END $$;

-- est_log passa a rodar como dono (usado só por dentro das funções)
ALTER FUNCTION public.est_log(uuid, text, integer, text, uuid, uuid, text, jsonb) SECURITY DEFINER;

-- ------------------------------------------------------------
-- 8. Papéis no banco: todos com acesso LEEM; escrever só pelas funções.
--    (Os dados existentes não são tocados.)
-- ------------------------------------------------------------
DO $$
DECLARE
    t text;
    pol record;
BEGIN
    FOREACH t IN ARRAY ARRAY['est_itens', 'est_alocacoes', 'est_eventos', 'est_movimentacoes', 'est_defeitos', 'est_devolucoes']
    LOOP
        FOR pol IN SELECT policyname FROM pg_policies
                   WHERE schemaname = 'public' AND tablename = t AND permissive = 'PERMISSIVE' LOOP
            EXECUTE format('DROP POLICY %I ON public.%I', pol.policyname, t);
        END LOOP;
        EXECUTE format('CREATE POLICY "%s_ler" ON public.%I FOR SELECT TO authenticated USING (true)', t, t);
    END LOOP;
END $$;

-- ------------------------------------------------------------
-- 9. Quem pode executar o quê
-- ------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
             WHERE s.nspname = 'public' AND p.proname LIKE 'est\_%' LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
        IF r.proname NOT IN ('est_inserir_linhas', 'est_log', 'est_atrasos') THEN
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
        END IF;
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    END LOOP;
END $$;
