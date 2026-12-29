-- ============================================================
-- Marketing Hub: Plano de conteúdo 2027.
-- Só cria tabelas novas (não mexe em nada existente). Pode rodar mais de uma vez.
-- Rode DEPOIS do supabase_plataforma.sql.
-- ============================================================

CREATE TABLE IF NOT EXISTS mkt_plano_conteudos (
    id text PRIMARY KEY,
    view text NOT NULL DEFAULT 'oficial',
    data date NOT NULL,
    dados jsonb NOT NULL DEFAULT '{}'::jsonb,
    feitos text[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS idx_mkt_plano_data ON mkt_plano_conteudos(data);

-- Tabelas de apoio do plano (datas, assunto da semana, metas etc.)
CREATE TABLE IF NOT EXISTS mkt_plano_docs (
    nome text PRIMARY KEY,
    dados jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE mkt_plano_conteudos ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_plano_docs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['mkt_plano_conteudos', 'mkt_plano_docs'] LOOP
        EXECUTE format('DROP POLICY IF EXISTS "%s_marketing" ON public.%I', t, t);
        EXECUTE format(
            'CREATE POLICY "%s_marketing" ON public.%I FOR ALL TO authenticated USING (public.tem_acesso(''marketing'')) WITH CHECK (public.tem_acesso(''marketing''))',
            t, t);
    END LOOP;
END $$;
