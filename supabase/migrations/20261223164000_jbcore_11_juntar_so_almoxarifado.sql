-- =====================================================================
-- JB CORE · 11 · a regra de juntar na criação vale só no Almoxarifado (23/12/2026, V308)
--
-- Pedido do dono em 23/12/2026, 13:35: "só quero do setor do almoxarifado no momento. Não dos outros setores."
-- A migração 10 ligou a regra em todas as coleções em blocos. Esta deixa a regra ligada só na coleção do
-- Almoxarifado (módulo "almox" de seg.colecoes; hoje, a coleção "alm"). Nas outras coleções em blocos as
-- funções jbcore.aplicar e public.jb_gravar voltam a agir exatamente como antes da migração 10 (trocam o documento).
--
-- O QUE MUDA: só a função seg.em_blocos, que as duas funções de gravação consultam para saber onde a regra vale.
-- Não toca em dados. Só "create or replace".
--
-- PARA LIGAR EM OUTRO SETOR DEPOIS: acrescentar o módulo dele na condição do módulo (ou tirar essa condição,
-- para valer em todas as coleções em blocos, como na migração 10; o texto está no arquivo de reversão).
--
-- REVERSÃO: 20261223164000_jbcore_11_juntar_so_almoxarifado.down.sql (devolve a função da migração 10).
-- =====================================================================

create or replace function seg.em_blocos(p_colecao text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from seg.colecoes c
    where c.raiz = split_part(p_colecao, '/', 1) and c.agrupada and c.modulo = 'almox'
  )
$$;
revoke all on function seg.em_blocos(text) from public, anon, authenticated;
