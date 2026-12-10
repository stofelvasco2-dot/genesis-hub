-- ============================================================
-- Relacionamento Hub: reativações (planilha "REATIVAÇÃO 2026").
-- NÃO apaga nenhum dado. Rode DEPOIS do supabase_plataforma.sql.
-- Pode rodar mais de uma vez.
-- ============================================================

-- 1. Nova ferramenta no controle de acessos
ALTER TABLE acessos DROP CONSTRAINT IF EXISTS acessos_ferramenta_check;
ALTER TABLE acessos ADD CONSTRAINT acessos_ferramenta_check
    CHECK (ferramenta IN ('marketing', 'comercial', 'relacionamento'));

CREATE OR REPLACE FUNCTION public.gestor_relacionamento()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT public.is_admin_master()
        OR EXISTS (SELECT 1 FROM public.acessos
                   WHERE user_id = auth.uid() AND ferramenta = 'relacionamento' AND nivel = 'Gestor');
$$;

-- Convites passam a poder liberar o Relacionamento Hub (nível próprio)
ALTER TABLE convites ADD COLUMN IF NOT EXISTS nivel_relacionamento text NOT NULL DEFAULT 'Colaborador';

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
        VALUES (auth.uid(), f,
                CASE WHEN f = 'comercial' THEN c.nivel_comercial
                     WHEN f = 'relacionamento' THEN c.nivel_relacionamento
                     ELSE c.nivel_marketing END)
        ON CONFLICT (user_id, ferramenta) DO UPDATE SET nivel = EXCLUDED.nivel;
    END LOOP;

    UPDATE public.convites SET usado_em = now() WHERE id = p;
END;
$$;
GRANT EXECUTE ON FUNCTION public.consumir_convite(uuid) TO authenticated;

-- 2. Menus de opções (editáveis em Configurações)
CREATE TABLE IF NOT EXISTS rel_opcoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    grupo text NOT NULL,
    valor text NOT NULL,
    ordem integer NOT NULL DEFAULT 0,
    ativo boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (grupo, valor)
);

-- 3. Reativações (uma linha por associado/placa reativado no mês)
CREATE TABLE IF NOT EXISTS rel_reativacoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    import_key text UNIQUE,
    mes_ref date NOT NULL,            -- 1º dia do mês da aba
    data_ref date NOT NULL,           -- data usada nos filtros do dashboard
    associado text NOT NULL,
    placa text,
    dt_adesao date,
    ultimo_boleto date,
    data_reativacao date,
    venc smallint,
    mensalidade numeric(12, 2),
    promocional numeric(12, 2),
    data_pgto date,
    vistoria text,
    manutencao text,
    acompanhamento text,              -- colaboradora que acompanha
    consultor text,
    novo_consultor text,
    categoria text,
    situacao_atual text,
    situacao_sistema text,
    script_usado text,
    reativou smallint,
    dificuldade text,
    observacoes text,
    created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rel_reat_data ON rel_reativacoes(data_ref);
CREATE INDEX IF NOT EXISTS idx_rel_reat_novo ON rel_reativacoes(novo_consultor);
CREATE INDEX IF NOT EXISTS idx_rel_reat_placa ON rel_reativacoes(placa);

CREATE OR REPLACE FUNCTION public.rel_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_rel_touch ON rel_reativacoes;
CREATE TRIGGER trg_rel_touch BEFORE UPDATE ON rel_reativacoes FOR EACH ROW EXECUTE FUNCTION public.rel_touch();

-- 4. Segurança: só quem tem acesso ao Relacionamento lê e cadastra; só Gestor apaga
ALTER TABLE rel_opcoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE rel_reativacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rel_reat_ler" ON rel_reativacoes;
DROP POLICY IF EXISTS "rel_reat_inserir" ON rel_reativacoes;
DROP POLICY IF EXISTS "rel_reat_editar" ON rel_reativacoes;
DROP POLICY IF EXISTS "rel_reat_apagar" ON rel_reativacoes;
CREATE POLICY "rel_reat_ler" ON rel_reativacoes FOR SELECT TO authenticated USING (public.tem_acesso('relacionamento'));
CREATE POLICY "rel_reat_inserir" ON rel_reativacoes FOR INSERT TO authenticated WITH CHECK (public.tem_acesso('relacionamento'));
CREATE POLICY "rel_reat_editar" ON rel_reativacoes FOR UPDATE TO authenticated
    USING (public.tem_acesso('relacionamento')) WITH CHECK (public.tem_acesso('relacionamento'));
CREATE POLICY "rel_reat_apagar" ON rel_reativacoes FOR DELETE TO authenticated USING (public.gestor_relacionamento());

DROP POLICY IF EXISTS "rel_opc_ler" ON rel_opcoes;
DROP POLICY IF EXISTS "rel_opc_inserir" ON rel_opcoes;
DROP POLICY IF EXISTS "rel_opc_editar" ON rel_opcoes;
DROP POLICY IF EXISTS "rel_opc_apagar" ON rel_opcoes;
CREATE POLICY "rel_opc_ler" ON rel_opcoes FOR SELECT TO authenticated USING (public.tem_acesso('relacionamento'));
CREATE POLICY "rel_opc_inserir" ON rel_opcoes FOR INSERT TO authenticated WITH CHECK (public.tem_acesso('relacionamento'));
CREATE POLICY "rel_opc_editar" ON rel_opcoes FOR UPDATE TO authenticated
    USING (public.gestor_relacionamento()) WITH CHECK (public.gestor_relacionamento());
CREATE POLICY "rel_opc_apagar" ON rel_opcoes FOR DELETE TO authenticated USING (public.gestor_relacionamento());

-- Sino e push passam a servir também o Relacionamento
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['notifications', 'push_subscriptions']
    LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('DROP POLICY IF EXISTS "exige_acesso_alguma_ferramenta" ON public.%I', t);
            EXECUTE format(
                'CREATE POLICY "exige_acesso_alguma_ferramenta" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.tem_acesso(''marketing'') OR public.tem_acesso(''comercial'') OR public.tem_acesso(''relacionamento'')) WITH CHECK (public.tem_acesso(''marketing'') OR public.tem_acesso(''comercial'') OR public.tem_acesso(''relacionamento''))',
                t
            );
        END IF;
    END LOOP;
END $$;

-- 5. Opções iniciais dos menus (as pessoas e scripts vêm da importação)
INSERT INTO rel_opcoes (grupo, valor, ordem) VALUES
    ('vistoria', 'OK', 1), ('vistoria', 'AGUARDANDO', 2), ('vistoria', 'NÃO FOI FEITA', 3), ('vistoria', 'NÃO TEM', 4),
    ('manutencao', 'OK', 1), ('manutencao', 'NÃO POSSUI', 2), ('manutencao', 'IRÁ RETIRAR', 3), ('manutencao', 'RETIRADO', 4),
    ('manutencao', 'PENDENTE', 5), ('manutencao', 'AGENDADA', 6), ('manutencao', 'AGUARDANDO', 7), ('manutencao', 'TAG', 8),
    ('categoria', 'CARRO', 1), ('categoria', 'MOTO', 2), ('categoria', 'CAMINHÃO', 3), ('categoria', 'BIKE ELÉTRICA', 4),
    ('situacao_atual', 'ATIVO', 1), ('situacao_atual', 'PENDENTE', 2), ('situacao_atual', 'CANCELADO', 3),
    ('situacao_sistema', 'CANCELADO/INADIMPLENTE', 1), ('situacao_sistema', 'CANCELADO', 2),
    ('situacao_sistema', 'SUSPENSO/VISTORIA', 3), ('situacao_sistema', 'SUSPENSO/MANUTENÇÃO', 4), ('situacao_sistema', 'ATIVO', 5),
    ('dificuldade', 'FÁCIL', 1), ('dificuldade', 'MÉDIO', 2), ('dificuldade', 'DIFÍCIL', 3)
ON CONFLICT (grupo, valor) DO NOTHING;
