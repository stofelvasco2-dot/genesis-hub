-- ============================================================
-- Módulo Estoque / Materiais (Genesis Hub)
-- Rode no SQL Editor do Supabase. Pode rodar mais de uma vez.
-- ============================================================

-- 1. Itens do catálogo
CREATE TABLE IF NOT EXISTS est_itens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome text NOT NULL,
    categoria text NOT NULL DEFAULT 'Outros',
    tipo text NOT NULL DEFAULT 'duravel' CHECK (tipo IN ('duravel', 'consumivel')),
    quantidade_total integer NOT NULL DEFAULT 0 CHECK (quantidade_total >= 0),
    estoque_minimo integer NOT NULL DEFAULT 0 CHECK (estoque_minimo >= 0),
    local_armazenamento text,
    descricao text,
    foto_url text,
    ativo boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 1b. Eventos (cada evento agrupa várias linhas: responsável + item + quantidade)
CREATE TABLE IF NOT EXISTS est_eventos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome text NOT NULL,
    local_evento text,
    data_inicio date NOT NULL,
    data_fim date NOT NULL,
    observacoes text,
    created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (data_fim >= data_inicio)
);

-- 2. Linhas do evento (item reservado/retirado, com responsável)
CREATE TABLE IF NOT EXISTS est_alocacoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES est_itens(id) ON DELETE CASCADE,
    evento text NOT NULL,
    local_evento text,
    data_inicio date NOT NULL,
    data_fim date NOT NULL,
    quantidade integer NOT NULL CHECK (quantidade > 0),
    responsavel_id uuid REFERENCES users(id) ON DELETE SET NULL,
    responsavel_nome text,
    status text NOT NULL DEFAULT 'reservado'
        CHECK (status IN ('reservado', 'retirado', 'devolvido', 'problema', 'cancelado')),
    observacoes text,
    created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (data_fim >= data_inicio)
);

-- 3. Histórico de movimentações
CREATE TABLE IF NOT EXISTS est_movimentacoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES est_itens(id) ON DELETE CASCADE,
    alocacao_id uuid REFERENCES est_alocacoes(id) ON DELETE SET NULL,
    tipo text NOT NULL CHECK (tipo IN ('entrada', 'saida', 'retirada', 'devolucao', 'ajuste', 'perda')),
    quantidade integer NOT NULL,
    motivo text,
    user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_est_alocacoes_item ON est_alocacoes(item_id);
CREATE INDEX IF NOT EXISTS idx_est_alocacoes_datas ON est_alocacoes(data_inicio, data_fim);
CREATE INDEX IF NOT EXISTS idx_est_alocacoes_responsavel ON est_alocacoes(responsavel_id);
CREATE INDEX IF NOT EXISTS idx_est_mov_item ON est_movimentacoes(item_id, created_at DESC);

-- 4. RLS: apenas usuários logados. As ações restritas (excluir/editar catálogo)
--    são limitadas a Admin/Gestor na interface.
ALTER TABLE est_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE est_alocacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE est_movimentacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "est_itens_all" ON est_itens;
DROP POLICY IF EXISTS "est_alocacoes_all" ON est_alocacoes;
DROP POLICY IF EXISTS "est_mov_all" ON est_movimentacoes;

CREATE POLICY "est_itens_all" ON est_itens
    FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "est_alocacoes_all" ON est_alocacoes
    FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "est_mov_all" ON est_movimentacoes
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- Vínculo das linhas com o evento + RLS dos eventos
-- ============================================================
ALTER TABLE est_alocacoes
    ADD COLUMN IF NOT EXISTS evento_id uuid REFERENCES est_eventos(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_est_alocacoes_evento ON est_alocacoes(evento_id);

ALTER TABLE est_eventos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "est_eventos_all" ON est_eventos;
CREATE POLICY "est_eventos_all" ON est_eventos
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- Categorias configuráveis
-- ============================================================
CREATE TABLE IF NOT EXISTS est_categorias (
    nome text PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO est_categorias (nome) VALUES
    ('Banner / Lona'), ('Tenda / Estrutura'), ('Brinde'), ('Material impresso'),
    ('Equipamento'), ('Uniforme'), ('Mobiliário'), ('Outros')
ON CONFLICT DO NOTHING;

ALTER TABLE est_categorias ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "est_categorias_all" ON est_categorias;
CREATE POLICY "est_categorias_all" ON est_categorias
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- Prazo de devolução por item reservado
-- ============================================================
ALTER TABLE est_alocacoes ADD COLUMN IF NOT EXISTS devolver_ate date;
UPDATE est_alocacoes SET devolver_ate = data_fim WHERE devolver_ate IS NULL;

-- ============================================================
-- Responsáveis do estoque (do marketing ou de fora)
-- ============================================================
CREATE TABLE IF NOT EXISTS est_responsaveis (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome text NOT NULL,
    email text,
    user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    externo boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE est_responsaveis ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "est_responsaveis_all" ON est_responsaveis;
CREATE POLICY "est_responsaveis_all" ON est_responsaveis
    FOR ALL TO authenticated USING (true) WITH CHECK (true);
