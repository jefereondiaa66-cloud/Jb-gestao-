-- =====================================================================
-- JB CORE · 12 · a regra de juntar na criação passa a valer em todos os setores (23/12/2026)
--
-- Pedido do dono em 23/12/2026: às 13:38 ficou combinado o passo 3 ("depois de publicar e conferir o Almoxarifado,
-- conferir os testes dos outros setores e, estando tudo certo, ligar neles a mesma proteção contra perda de
-- lançamento"); às 14:14 ele autorizou: "depois você pode fazer o 3".
--
-- O QUE MUDA: só a função seg.em_blocos, que jbcore.aplicar e public.jb_gravar consultam para saber onde a regra
-- vale. Ela passa a responder "sim" para TODAS as coleções em blocos: as "agrupadas" de seg.colecoes, a trilha
-- ccAuditoria e as notas fiscais (nfe). Não toca em dados. Só "create or replace".
--
-- POR QUE A nfe ESTÁ ESCRITA NA FUNÇÃO: o programa guarda as notas fiscais em blocos (2026-12-s2, por exemplo), mas
-- seg.colecoes não marca "nfe" como agrupada. Sem estar aqui, as notas ficariam sem a proteção. A marca do cadastro
-- não foi mexida: ela muda a conferência de permissão de quem não é administrador, e isso é decisão do dono.
--
-- NA PRÁTICA: quando dois aparelhos criam o mesmo bloco (do mês ou do dia) no mesmo instante, o banco fica com os
-- lançamentos dos dois. Até aqui, fora do Almoxarifado:
--   · na maioria das coleções o segundo trocava o bloco inteiro e o lançamento do primeiro sumia, sem aviso;
--   · no ponto e nas refeições o banco recusava o segundo (o primeiro ficava; o segundo dava erro no aparelho).
-- Quem grava conhecendo o bloco continua trocando o documento, como sempre. As regras de cada setor (ponto,
-- refeições, despesas, numeração de vendas e de títulos, permissões) continuam sendo conferidas sobre o resultado.
--
-- POR QUE É SEGURO: no programa, gravar um bloco INTEIRO só acontece quando o aparelho acha que o bloco não existe
-- (bucketPut0, gravarLote, putLote0 e a trilha; a restauração de backup do programa lê o bloco antes de gravar).
-- Juntar dá o mesmo documento que o aparelho teria gravado se soubesse do bloco: os lançamentos que já estavam,
-- mais os dele.
--
-- CONFERIDO ANTES DE APLICAR (docs/criacao-ao-mesmo-tempo-setores.md): ensaios no banco de verdade, em transação
-- desfeita no fim, nas 27 coleções e pelos dois caminhos (Claude e nuvem), como administrador e como quem só pode
-- criar; e todos os roteiros de teste com a regra ligada em tudo.
--
-- REVERSÃO: 20261223200000_jbcore_12_juntar_em_todos_os_setores.down.sql (devolve a função da migração 11: a
-- regra volta a valer só no Almoxarifado). É só uma função: desfazer não mexe em nenhum lançamento.
-- =====================================================================

create or replace function seg.em_blocos(p_colecao text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from seg.colecoes c
    where c.raiz = split_part(p_colecao, '/', 1) and (c.agrupada or c.raiz in ('ccAuditoria', 'nfe'))
  )
$$;
revoke all on function seg.em_blocos(text) from public, anon, authenticated;
