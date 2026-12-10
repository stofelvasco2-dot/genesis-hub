-- ============================================================
-- Relacionamento Hub: cargos (Admin / Colaborador), convites pela própria ferramenta
-- e cada colaborador vendo SÓ as próprias reativações.
-- Não apaga dados. Rode depois do supabase_relacionamento.sql. Pode rodar mais de uma vez.
-- ============================================================

-- 1. Cargo "Gestor" passa a se chamar "Admin" (os dois continuam valendo)
UPDATE acessos SET nivel = 'Admin' WHERE ferramenta = 'relacionamento' AND nivel = 'Gestor';

CREATE OR REPLACE FUNCTION public.gestor_relacionamento()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT public.is_admin_master()
        OR EXISTS (SELECT 1 FROM public.acessos
                   WHERE user_id = auth.uid() AND ferramenta = 'relacionamento' AND nivel IN ('Admin', 'Gestor'));
$$;

-- 2. Nome de quem está logado, no mesmo formato da coluna "acompanhamento"
CREATE OR REPLACE FUNCTION public.rel_meu_nome()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT upper(regexp_replace(trim(name), '\s+', ' ', 'g')) FROM public.users WHERE id = auth.uid();
$$;

-- 3. Admin do Relacionamento vê e gerencia os acessos DESSA ferramenta
DROP POLICY IF EXISTS "acessos_rel_ler" ON acessos;
DROP POLICY IF EXISTS "acessos_rel_editar" ON acessos;
DROP POLICY IF EXISTS "acessos_rel_apagar" ON acessos;
CREATE POLICY "acessos_rel_ler" ON acessos FOR SELECT TO authenticated
    USING (ferramenta = 'relacionamento' AND public.gestor_relacionamento());
CREATE POLICY "acessos_rel_editar" ON acessos FOR UPDATE TO authenticated
    USING (ferramenta = 'relacionamento' AND public.gestor_relacionamento() AND user_id <> auth.uid())
    WITH CHECK (ferramenta = 'relacionamento' AND nivel IN ('Admin', 'Colaborador'));
CREATE POLICY "acessos_rel_apagar" ON acessos FOR DELETE TO authenticated
    USING (ferramenta = 'relacionamento' AND public.gestor_relacionamento() AND user_id <> auth.uid());

-- 4. Admin do Relacionamento cria convites só do Relacionamento
DROP POLICY IF EXISTS "convites_criar_rel" ON convites;
CREATE POLICY "convites_criar_rel" ON convites FOR INSERT TO authenticated
    WITH CHECK (ferramentas = ARRAY['relacionamento']::text[] AND public.gestor_relacionamento()
                AND nivel_marketing = 'Colaborador' AND nivel_comercial = 'Colaborador'
                AND nivel_relacionamento IN ('Admin', 'Colaborador') AND created_by = auth.uid());

-- 5. Colaborador vê e edita SÓ as reativações dele; Admin vê tudo
DROP POLICY IF EXISTS "rel_reat_ler" ON rel_reativacoes;
DROP POLICY IF EXISTS "rel_reat_inserir" ON rel_reativacoes;
DROP POLICY IF EXISTS "rel_reat_editar" ON rel_reativacoes;
CREATE POLICY "rel_reat_ler" ON rel_reativacoes FOR SELECT TO authenticated
    USING (public.gestor_relacionamento()
        OR (public.tem_acesso('relacionamento') AND (acompanhamento = public.rel_meu_nome() OR created_by = auth.uid())));
CREATE POLICY "rel_reat_inserir" ON rel_reativacoes FOR INSERT TO authenticated
    WITH CHECK (public.gestor_relacionamento()
        OR (public.tem_acesso('relacionamento') AND acompanhamento = public.rel_meu_nome()));
CREATE POLICY "rel_reat_editar" ON rel_reativacoes FOR UPDATE TO authenticated
    USING (public.gestor_relacionamento()
        OR (public.tem_acesso('relacionamento') AND (acompanhamento = public.rel_meu_nome() OR created_by = auth.uid())))
    WITH CHECK (public.gestor_relacionamento()
        OR (public.tem_acesso('relacionamento') AND acompanhamento = public.rel_meu_nome()));
