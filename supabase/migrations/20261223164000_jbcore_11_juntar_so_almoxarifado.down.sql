-- =====================================================================
-- JB CORE · 11 · REVERSÃO de 20261223164000_jbcore_11_juntar_so_almoxarifado.sql
--
-- Devolve seg.em_blocos como a migração 10 deixou: a regra de juntar na criação volta a valer em TODAS as
-- coleções em blocos de seg.colecoes e na trilha ccAuditoria (todos os setores). Não toca em dados.
-- Para desligar a regra de vez (inclusive no Almoxarifado), use a reversão da migração 10.
-- =====================================================================

create or replace function seg.em_blocos(p_colecao text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from seg.colecoes c
    where c.raiz = split_part(p_colecao, '/', 1) and (c.agrupada or c.raiz = 'ccAuditoria')
  )
$$;
revoke all on function seg.em_blocos(text) from public, anon, authenticated;
