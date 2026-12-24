-- =====================================================================
-- JB CORE · 12 · REVERSÃO de 20261223200000_jbcore_12_juntar_em_todos_os_setores.sql
--
-- Devolve seg.em_blocos como a migração 11 deixou: a regra de juntar na criação volta a valer SÓ no Almoxarifado
-- (módulo "almox" de seg.colecoes; hoje, a coleção "alm"). Nos outros setores, gravar um bloco inteiro sem conhecer
-- o que já está no banco volta a trocar o documento (e, no ponto e nas refeições, volta a ser recusado).
-- Não toca em dados. Para desligar a regra de vez (inclusive no Almoxarifado), use a reversão da migração 10.
-- =====================================================================

create or replace function seg.em_blocos(p_colecao text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from seg.colecoes c
    where c.raiz = split_part(p_colecao, '/', 1) and c.agrupada and c.modulo = 'almox'
  )
$$;
revoke all on function seg.em_blocos(text) from public, anon, authenticated;
