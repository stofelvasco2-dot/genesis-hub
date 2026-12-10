-- ============================================================
-- Genesis Hub como PLATAFORMA: ferramentas, acessos e admin master
-- Rode DEPOIS do supabase_estoque.sql. Pode rodar mais de uma vez.
-- Ferramentas: 'marketing' (Marketing Hub) e 'comercial' (Comercial Hub)
-- ============================================================

-- 1. Admin master (controla todos os acessos)
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_master boolean NOT NULL DEFAULT false;

-- 2. Quem acessa o quê
CREATE TABLE IF NOT EXISTS acessos (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ferramenta text NOT NULL CHECK (ferramenta IN ('marketing', 'comercial')),
    nivel text NOT NULL DEFAULT 'Colaborador',
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, ferramenta)
);

-- 3. Convites (link gerado pelo admin master; o acesso nasce do convite, não do link)
CREATE TABLE IF NOT EXISTS convites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome text NOT NULL,
    email text,
    ferramentas text[] NOT NULL,
    nivel_marketing text NOT NULL DEFAULT 'Colaborador',
    nivel_comercial text NOT NULL DEFAULT 'Colaborador',
    department text,
    usado_em timestamptz,
    created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Funções de apoio
CREATE OR REPLACE FUNCTION public.is_admin_master()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT admin_master FROM public.users WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.tem_acesso(f text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT public.is_admin_master()
        OR EXISTS (SELECT 1 FROM public.acessos WHERE user_id = auth.uid() AND ferramenta = f);
$$;

CREATE OR REPLACE FUNCTION public.gestor_comercial()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT public.is_admin_master()
        OR EXISTS (SELECT 1 FROM public.acessos
                   WHERE user_id = auth.uid() AND ferramenta = 'comercial' AND nivel = 'Gestor');
$$;

-- 5. Usuários atuais mantêm o que já usavam: Marketing + Comercial
INSERT INTO acessos (user_id, ferramenta, nivel)
SELECT u.id, f.nome, 'Colaborador'
FROM users u CROSS JOIN (VALUES ('marketing'), ('comercial')) AS f(nome)
ON CONFLICT DO NOTHING;
UPDATE acessos a SET nivel = 'Gestor'
FROM users u WHERE u.id = a.user_id AND a.ferramenta = 'comercial' AND u.role IN ('Admin', 'Gestor');

-- >>> DEFINA O ADMIN MASTER: troque pelo SEU e-mail e rode esta linha <<<
-- UPDATE users SET admin_master = true WHERE lower(email) = lower('SEU_EMAIL_AQUI');

-- 6. RLS das novas tabelas
ALTER TABLE acessos ENABLE ROW LEVEL SECURITY;
ALTER TABLE convites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "acessos_ler" ON acessos;
DROP POLICY IF EXISTS "acessos_master" ON acessos;
CREATE POLICY "acessos_ler" ON acessos FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin_master());
CREATE POLICY "acessos_master" ON acessos FOR ALL TO authenticated
    USING (public.is_admin_master()) WITH CHECK (public.is_admin_master());

DROP POLICY IF EXISTS "convites_ler" ON convites;
DROP POLICY IF EXISTS "convites_criar" ON convites;
DROP POLICY IF EXISTS "convites_apagar" ON convites;
CREATE POLICY "convites_ler" ON convites FOR SELECT TO authenticated
    USING (public.is_admin_master() OR created_by = auth.uid());
-- master cria qualquer convite; gestor do Comercial cria só convites do Comercial
CREATE POLICY "convites_criar" ON convites FOR INSERT TO authenticated
    WITH CHECK (public.is_admin_master()
        OR (ferramentas = ARRAY['comercial']::text[] AND public.gestor_comercial()));
CREATE POLICY "convites_apagar" ON convites FOR DELETE TO authenticated
    USING (public.is_admin_master() OR created_by = auth.uid());

-- 7. Ninguém além do master mexe em admin_master
CREATE OR REPLACE FUNCTION public.proteger_admin_master()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin_master() THEN
        IF TG_OP = 'INSERT' THEN
            NEW.admin_master := false;
        ELSE
            NEW.admin_master := OLD.admin_master;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_proteger_admin_master ON users;
CREATE TRIGGER trg_proteger_admin_master
    BEFORE INSERT OR UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION public.proteger_admin_master();

-- 8. Convite: ver (antes do cadastro) e consumir (depois do cadastro/login)
CREATE OR REPLACE FUNCTION public.ver_convite(p uuid)
RETURNS TABLE (nome text, email text, ferramentas text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT c.nome, c.email, c.ferramentas FROM public.convites c WHERE c.id = p AND c.usado_em IS NULL;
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
    SELECT * INTO c FROM public.convites WHERE id = p AND usado_em IS NULL;
    IF NOT FOUND THEN RETURN; END IF;
    SELECT email INTO mail FROM auth.users WHERE id = auth.uid();
    IF c.email IS NOT NULL AND lower(c.email) <> lower(mail) THEN
        RAISE EXCEPTION 'Este convite é para outro e-mail';
    END IF;

    INSERT INTO public.users (id, name, email, role, department)
    VALUES (auth.uid(), c.nome, mail, c.nivel_marketing, NULL)
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role;

    FOREACH f IN ARRAY c.ferramentas LOOP
        INSERT INTO public.acessos (user_id, ferramenta, nivel)
        VALUES (auth.uid(), f, CASE WHEN f = 'comercial' THEN c.nivel_comercial ELSE c.nivel_marketing END)
        ON CONFLICT (user_id, ferramenta) DO UPDATE SET nivel = EXCLUDED.nivel;
    END LOOP;

    UPDATE public.convites SET usado_em = now() WHERE id = p;
END;
$$;
GRANT EXECUTE ON FUNCTION public.consumir_convite(uuid) TO authenticated;

-- Fluxo antigo de cadastro por link (aba Configurações do Marketing): libera o Marketing
-- apenas para quem ainda não tem nenhum acesso.
CREATE OR REPLACE FUNCTION public.liberar_marketing_legado()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.acessos WHERE user_id = auth.uid()) THEN
        INSERT INTO public.acessos (user_id, ferramenta, nivel) VALUES (auth.uid(), 'marketing', 'Colaborador');
    END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.liberar_marketing_legado() TO authenticated;

-- 9. Bloqueio no banco (políticas RESTRICTIVE somam-se às existentes)
DO $$
DECLARE t text;
BEGIN
    -- remove o bloqueio antigo "somente estoque", se existir
    FOREACH t IN ARRAY ARRAY['tasks','comments','timeline_events','task_collaborators','notifications','stage_owners','push_subscriptions']
    LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('DROP POLICY IF EXISTS "bloqueia_somente_estoque" ON public.%I', t);
            EXECUTE format('DROP POLICY IF EXISTS "exige_acesso_marketing" ON public.%I', t);
            EXECUTE format(
                'CREATE POLICY "exige_acesso_marketing" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.tem_acesso(''marketing'')) WITH CHECK (public.tem_acesso(''marketing''))',
                t
            );
        END IF;
    END LOOP;

    FOREACH t IN ARRAY ARRAY['est_itens','est_alocacoes','est_movimentacoes','est_eventos','est_categorias','est_responsaveis']
    LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('DROP POLICY IF EXISTS "exige_acesso_comercial" ON public.%I', t);
            EXECUTE format(
                'CREATE POLICY "exige_acesso_comercial" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.tem_acesso(''comercial'')) WITH CHECK (public.tem_acesso(''comercial''))',
                t
            );
        END IF;
    END LOOP;
END $$;

DROP TRIGGER IF EXISTS trg_proteger_somente_estoque ON users;
DROP FUNCTION IF EXISTS public.proteger_somente_estoque();
DROP FUNCTION IF EXISTS public.is_somente_estoque();
