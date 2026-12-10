-- Separa COLABORADORES (equipe interna) de CONSULTORES no Relacionamento Hub.
-- Não apaga nada: só oculta do menu "Colaboradores" quem é consultor. Pode rodar mais de uma vez.

-- 1. Quem não é colaborador passa a existir só no menu de Consultores
INSERT INTO rel_opcoes (grupo, valor)
SELECT 'consultor', valor FROM rel_opcoes
WHERE grupo = 'acompanhamento'
  AND valor NOT IN ('CAROLINE GAMBOA', 'DYANE GOMES', 'ELAINE ARAUJO', 'RAIANY BARBOSA', 'MARIA EDUARDA')
ON CONFLICT (grupo, valor) DO NOTHING;

-- 2. Menu de colaboradores: só a equipe interna
UPDATE rel_opcoes SET ativo = false
WHERE grupo = 'acompanhamento'
  AND valor NOT IN ('CAROLINE GAMBOA', 'DYANE GOMES', 'ELAINE ARAUJO', 'RAIANY BARBOSA', 'MARIA EDUARDA');

INSERT INTO rel_opcoes (grupo, valor, ativo) VALUES
    ('acompanhamento', 'CAROLINE GAMBOA', true), ('acompanhamento', 'DYANE GOMES', true),
    ('acompanhamento', 'ELAINE ARAUJO', true), ('acompanhamento', 'RAIANY BARBOSA', true),
    ('acompanhamento', 'MARIA EDUARDA', true)
ON CONFLICT (grupo, valor) DO UPDATE SET ativo = true;
