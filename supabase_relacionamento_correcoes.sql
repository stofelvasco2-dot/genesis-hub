-- CORREÇÕES depois da conferência planilha x banco (Relacionamento Hub).
-- Não apaga reativações. Pode rodar mais de uma vez.

-- 1. Datas inválidas (ex.: 00/00/2026) que a importação transformou em outra data: voltam a ficar vazias
UPDATE rel_reativacoes SET dt_adesao = NULL WHERE import_key = '2026-04-01#3';
UPDATE rel_reativacoes SET dt_adesao = NULL WHERE import_key = '2026-04-01#17';
UPDATE rel_reativacoes SET dt_adesao = NULL WHERE import_key = '2026-09-01#34';
UPDATE rel_reativacoes SET ultimo_boleto = NULL WHERE import_key = '2026-11-01#29';
UPDATE rel_reativacoes SET data_pgto = NULL WHERE import_key = '2026-12-01#18';

-- 2. Datas digitadas com erro de barra (ex.: 04/072026) que dá pra ler com segurança
UPDATE rel_reativacoes SET ultimo_boleto = '2025-11-21' WHERE import_key = '2026-01-01#84' AND ultimo_boleto IS NULL; -- planilha: 21/112025
UPDATE rel_reativacoes SET data_pgto = '2026-01-14' WHERE import_key = '2026-01-01#84' AND data_pgto IS NULL; -- planilha: 14:01/2026
UPDATE rel_reativacoes SET data_reativacao = '2026-01-22' WHERE import_key = '2026-01-01#126' AND data_reativacao IS NULL; -- planilha: 2201/2026
UPDATE rel_reativacoes SET data_ref = '2026-01-22' WHERE import_key = '2026-01-01#126';
UPDATE rel_reativacoes SET dt_adesao = '2024-12-20' WHERE import_key = '2026-02-01#2' AND dt_adesao IS NULL; -- planilha: 2012/2024
UPDATE rel_reativacoes SET ultimo_boleto = '2026-01-15' WHERE import_key = '2026-04-01#3' AND ultimo_boleto IS NULL; -- planilha: 15//01/2026
UPDATE rel_reativacoes SET data_reativacao = '2026-04-07' WHERE import_key = '2026-04-01#22' AND data_reativacao IS NULL; -- planilha: 07/042026
UPDATE rel_reativacoes SET data_ref = '2026-04-07' WHERE import_key = '2026-04-01#22';
UPDATE rel_reativacoes SET data_pgto = '2026-04-24' WHERE import_key = '2026-04-01#117' AND data_pgto IS NULL; -- planilha: 24/04//2026
UPDATE rel_reativacoes SET ultimo_boleto = '2026-04-15' WHERE import_key = '2026-05-01#104' AND ultimo_boleto IS NULL; -- planilha: 15/042026
UPDATE rel_reativacoes SET ultimo_boleto = '2026-06-10' WHERE import_key = '2026-07-01#2' AND ultimo_boleto IS NULL; -- planilha: 10/062026
UPDATE rel_reativacoes SET data_pgto = '2026-07-04' WHERE import_key = '2026-07-01#37' AND data_pgto IS NULL; -- planilha: 04/072026
UPDATE rel_reativacoes SET data_pgto = '2026-08-04' WHERE import_key = '2026-08-01#29' AND data_pgto IS NULL; -- planilha: 0/4/08/2026
UPDATE rel_reativacoes SET data_pgto = '2026-09-11' WHERE import_key = '2026-09-01#68' AND data_pgto IS NULL; -- planilha: 1109/2026
UPDATE rel_reativacoes SET ultimo_boleto = '2026-06-22' WHERE import_key = '2026-10-01#78' AND ultimo_boleto IS NULL; -- planilha: 22/0/6/2026
UPDATE rel_reativacoes SET ultimo_boleto = '2026-09-21' WHERE import_key = '2026-10-01#135' AND ultimo_boleto IS NULL; -- planilha: 21//09/2026
UPDATE rel_reativacoes SET ultimo_boleto = '2026-09-21' WHERE import_key = '2026-10-01#146' AND ultimo_boleto IS NULL; -- planilha: 21//09/2026
UPDATE rel_reativacoes SET data_pgto = '2026-10-30' WHERE import_key = '2026-10-01#171' AND data_pgto IS NULL; -- planilha: 30/102026
UPDATE rel_reativacoes SET data_pgto = '2026-10-24' WHERE import_key = '2026-11-01#37' AND data_pgto IS NULL; -- planilha: 24/102026
UPDATE rel_reativacoes SET ultimo_boleto = '2026-10-20' WHERE import_key = '2026-11-01#138' AND ultimo_boleto IS NULL; -- planilha: 20/102026
UPDATE rel_reativacoes SET ultimo_boleto = '2026-09-15' WHERE import_key = '2026-12-01#61' AND ultimo_boleto IS NULL; -- planilha: 15//09/2026

-- 3. Mesmo nome escrito com e sem acento/espaço vira um nome só
UPDATE rel_reativacoes SET acompanhamento = 'GENESIS' WHERE acompanhamento = 'GÊNESIS';
UPDATE rel_reativacoes SET consultor = 'GENESIS' WHERE consultor = 'GÊNESIS';
UPDATE rel_reativacoes SET novo_consultor = 'GENESIS' WHERE novo_consultor = 'GÊNESIS';
-- ("GÊNESIS" -> "GENESIS")
UPDATE rel_reativacoes SET acompanhamento = 'JOÃO CLAITON' WHERE acompanhamento = 'JOAO CLAITON';
UPDATE rel_reativacoes SET consultor = 'JOÃO CLAITON' WHERE consultor = 'JOAO CLAITON';
UPDATE rel_reativacoes SET novo_consultor = 'JOÃO CLAITON' WHERE novo_consultor = 'JOAO CLAITON';
-- ("JOAO CLAITON" -> "JOÃO CLAITON")
UPDATE rel_reativacoes SET acompanhamento = 'JOÃO CLAITON' WHERE acompanhamento = 'JOÂO CLAITON';
UPDATE rel_reativacoes SET consultor = 'JOÃO CLAITON' WHERE consultor = 'JOÂO CLAITON';
UPDATE rel_reativacoes SET novo_consultor = 'JOÃO CLAITON' WHERE novo_consultor = 'JOÂO CLAITON';
-- ("JOÂO CLAITON" -> "JOÃO CLAITON")
UPDATE rel_reativacoes SET acompanhamento = 'JOSE ROBERTO' WHERE acompanhamento = 'JOSÉ ROBERTO';
UPDATE rel_reativacoes SET consultor = 'JOSE ROBERTO' WHERE consultor = 'JOSÉ ROBERTO';
UPDATE rel_reativacoes SET novo_consultor = 'JOSE ROBERTO' WHERE novo_consultor = 'JOSÉ ROBERTO';
-- ("JOSÉ ROBERTO" -> "JOSE ROBERTO")
UPDATE rel_reativacoes SET acompanhamento = 'BASE GÊNESIS' WHERE acompanhamento = 'BASE GENESIS';
UPDATE rel_reativacoes SET consultor = 'BASE GÊNESIS' WHERE consultor = 'BASE GENESIS';
UPDATE rel_reativacoes SET novo_consultor = 'BASE GÊNESIS' WHERE novo_consultor = 'BASE GENESIS';
-- ("BASE GENESIS" -> "BASE GÊNESIS")
UPDATE rel_reativacoes SET acompanhamento = 'BASE GÊNESIS' WHERE acompanhamento = 'BASE GENÊSIS';
UPDATE rel_reativacoes SET consultor = 'BASE GÊNESIS' WHERE consultor = 'BASE GENÊSIS';
UPDATE rel_reativacoes SET novo_consultor = 'BASE GÊNESIS' WHERE novo_consultor = 'BASE GENÊSIS';
-- ("BASE GENÊSIS" -> "BASE GÊNESIS")
UPDATE rel_reativacoes SET acompanhamento = 'SERGIO OLIDIO' WHERE acompanhamento = 'SÉRGIO OLIDIO';
UPDATE rel_reativacoes SET consultor = 'SERGIO OLIDIO' WHERE consultor = 'SÉRGIO OLIDIO';
UPDATE rel_reativacoes SET novo_consultor = 'SERGIO OLIDIO' WHERE novo_consultor = 'SÉRGIO OLIDIO';
-- ("SÉRGIO OLIDIO" -> "SERGIO OLIDIO")
UPDATE rel_reativacoes SET acompanhamento = 'CELIO PIRES' WHERE acompanhamento = 'CÉLIO PIRES';
UPDATE rel_reativacoes SET consultor = 'CELIO PIRES' WHERE consultor = 'CÉLIO PIRES';
UPDATE rel_reativacoes SET novo_consultor = 'CELIO PIRES' WHERE novo_consultor = 'CÉLIO PIRES';
-- ("CÉLIO PIRES" -> "CELIO PIRES")
UPDATE rel_reativacoes SET acompanhamento = 'LIVIA OLIVEIRA' WHERE acompanhamento = 'LÍVIA OLIVEIRA';
UPDATE rel_reativacoes SET consultor = 'LIVIA OLIVEIRA' WHERE consultor = 'LÍVIA OLIVEIRA';
UPDATE rel_reativacoes SET novo_consultor = 'LIVIA OLIVEIRA' WHERE novo_consultor = 'LÍVIA OLIVEIRA';
-- ("LÍVIA OLIVEIRA" -> "LIVIA OLIVEIRA")
UPDATE rel_reativacoes SET acompanhamento = 'JOAO CLAYTON' WHERE acompanhamento = 'JOÃO CLAYTON';
UPDATE rel_reativacoes SET consultor = 'JOAO CLAYTON' WHERE consultor = 'JOÃO CLAYTON';
UPDATE rel_reativacoes SET novo_consultor = 'JOAO CLAYTON' WHERE novo_consultor = 'JOÃO CLAYTON';
-- ("JOÃO CLAYTON" -> "JOAO CLAYTON")
UPDATE rel_reativacoes SET acompanhamento = 'GÊNESIS DESCONTOS' WHERE acompanhamento = 'GENESIS DESCONTOS';
UPDATE rel_reativacoes SET consultor = 'GÊNESIS DESCONTOS' WHERE consultor = 'GENESIS DESCONTOS';
UPDATE rel_reativacoes SET novo_consultor = 'GÊNESIS DESCONTOS' WHERE novo_consultor = 'GENESIS DESCONTOS';
-- ("GENESIS DESCONTOS" -> "GÊNESIS DESCONTOS")
UPDATE rel_reativacoes SET acompanhamento = 'ZILDO JOSÉ' WHERE acompanhamento = 'ZILDO JOSE';
UPDATE rel_reativacoes SET consultor = 'ZILDO JOSÉ' WHERE consultor = 'ZILDO JOSE';
UPDATE rel_reativacoes SET novo_consultor = 'ZILDO JOSÉ' WHERE novo_consultor = 'ZILDO JOSE';
-- ("ZILDO JOSE" -> "ZILDO JOSÉ")
DELETE FROM rel_opcoes WHERE grupo IN ('consultor', 'acompanhamento') AND valor IN ('GÊNESIS', 'JOAO CLAITON', 'JOÂO CLAITON', 'JOSÉ ROBERTO', 'BASE GENESIS', 'BASE GENÊSIS', 'SÉRGIO OLIDIO', 'CÉLIO PIRES', 'LÍVIA OLIVEIRA', 'JOÃO CLAYTON', 'GENESIS DESCONTOS', 'ZILDO JOSE');

-- 4. Erros de digitação nos menus
UPDATE rel_reativacoes SET script_usado = 'FLUXO DE REATIVAÇÃO' WHERE script_usado IN ('FUXO DE REATIVAÇÃO', 'FLUX DE REATIVAÇÃO');
UPDATE rel_reativacoes SET script_usado = 'WHATSAPP' WHERE script_usado = 'WPP';
UPDATE rel_reativacoes SET script_usado = NULL WHERE script_usado = 'NÃO';
UPDATE rel_reativacoes SET manutencao = 'MANUTENÇÃO' WHERE manutencao = 'MANUTENÇAO';
UPDATE rel_reativacoes SET categoria = NULL WHERE categoria = 'MÉDIO';
DELETE FROM rel_opcoes WHERE grupo = 'script' AND valor IN ('FUXO DE REATIVAÇÃO', 'FLUX DE REATIVAÇÃO', 'WPP', 'NÃO');

-- 5. Comparação sem acento: "Célio" no cadastro da pessoa combina com "CELIO" nas reativações
CREATE OR REPLACE FUNCTION public.rel_norm(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT upper(regexp_replace(trim(translate(coalesce(t, ''),
        'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')), '\s+', ' ', 'g'));
$$;
CREATE OR REPLACE FUNCTION public.rel_meu_nome() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT public.rel_norm(name) FROM public.users WHERE id = auth.uid();
$$;
DROP POLICY IF EXISTS "rel_reat_ler" ON rel_reativacoes;
DROP POLICY IF EXISTS "rel_reat_inserir" ON rel_reativacoes;
DROP POLICY IF EXISTS "rel_reat_editar" ON rel_reativacoes;
CREATE POLICY "rel_reat_ler" ON rel_reativacoes FOR SELECT TO authenticated
    USING (public.gestor_relacionamento()
        OR (public.tem_acesso('relacionamento') AND (public.rel_norm(acompanhamento) = public.rel_meu_nome() OR created_by = auth.uid())));
CREATE POLICY "rel_reat_inserir" ON rel_reativacoes FOR INSERT TO authenticated
    WITH CHECK (public.gestor_relacionamento()
        OR (public.tem_acesso('relacionamento') AND public.rel_norm(acompanhamento) = public.rel_meu_nome()));
CREATE POLICY "rel_reat_editar" ON rel_reativacoes FOR UPDATE TO authenticated
    USING (public.gestor_relacionamento()
        OR (public.tem_acesso('relacionamento') AND (public.rel_norm(acompanhamento) = public.rel_meu_nome() OR created_by = auth.uid())))
    WITH CHECK (public.gestor_relacionamento()
        OR (public.tem_acesso('relacionamento') AND public.rel_norm(acompanhamento) = public.rel_meu_nome()));

-- OPCIONAL (só rode se confirmar): novembro, linha 199, mensalidade 25300 (provável 253,00)
-- UPDATE rel_reativacoes SET mensalidade = 253.00 WHERE import_key = '2026-11-01#199';
