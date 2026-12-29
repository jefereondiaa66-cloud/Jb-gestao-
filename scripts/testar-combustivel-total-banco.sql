-- =====================================================================================================
-- V355 · Acesso total no Combustível — teste das regras do banco, com pessoas e dados FICTÍCIOS.
-- Roda tudo numa transação que termina em ROLLBACK: nada fica gravado.
-- Uso (conector do Supabase, execute_sql): antes de a migração estar aplicada, cole o conteúdo de
-- supabase/migrations/20261229120000_seg_combustivel_acesso_total.sql logo depois do "begin;"; depois, rode como está.
-- Resultado: uma linha por conferência. Todas precisam vir com ok = true.
-- =====================================================================================================
begin;
create temp table r (n serial, teste text, ok boolean, detalhe text);
insert into auth.users (id, email) values
 ('00000000-0000-4000-8000-0000000c0001', 'teste-total@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000c0002', 'teste-comum@jbgestao.invalid');
insert into seg.perfis (user_id, usuario, nome, uid_app, admin, trocar_senha) values
 ('00000000-0000-4000-8000-0000000c0001', 'teste.total', 'Combustível Total Teste', 'u_testeTotal1', false, false),
 ('00000000-0000-4000-8000-0000000c0002', 'teste.comum', 'Combustível Comum Teste', 'u_testeComum1', false, false);
insert into seg.sessoes (session_id, user_id) values
 ('00000000-0000-4000-8000-00000005c001', '00000000-0000-4000-8000-0000000c0001'),
 ('00000000-0000-4000-8000-00000005c002', '00000000-0000-4000-8000-0000000c0002');
insert into seg.permissoes (user_id, modulo, ler, criar, editar, excluir) values
 ('00000000-0000-4000-8000-0000000c0001', 'compras', true, true, true, true),
 ('00000000-0000-4000-8000-0000000c0002', 'compras', true, true, true, true);
-- lista de quem cuida: só o "total" (a configuração real, se houver, volta no rollback)
insert into public.docs (colecao, id, dados) values
 ('despEntCad', 'cfg', '{"id":"cfg","tipo":"cfg","confere":{"u_testeTotal1":"tudo"},"regras":{"diasAtras":7}}')
on conflict (colecao, id) do update set dados = excluded.dados;
insert into public.docs (colecao, id, dados) values
 ('fin', '2020-01-s0', '{"chave":"2020-01-s0","items":{
   "tc1":{"id":"tc1","tipo":"titulo","numero":990001,"data":"2020-01-02","valor":100,"categoria":"Combustível para entrega","setorOrigem":"Geral (Financeiro)","descricao":"Teste A","pagamentos":[{"id":"p1","valor":100,"data":"2020-01-02"}]},
   "tc2":{"id":"tc2","tipo":"titulo","numero":990002,"data":"2020-01-02","valor":50,"categoria":"Fretes","setorOrigem":"Setor de Combustível","descricao":"Teste B","pagamentos":[]},
   "tx1":{"id":"tx1","tipo":"titulo","numero":990003,"data":"2020-01-02","valor":70,"categoria":"Energia elétrica","setorOrigem":"Geral (Financeiro)","descricao":"Teste C","pagamentos":[]},
   "cx1":{"id":"cx1","tipo":"conta","nome":"Conta Teste","saldoInicial":10}}}'),
 ('consumos', '2020-01-s0', '{"chave":"2020-01-s0","items":{"co1":{"id":"co1","setor":"combustivel","data":"2020-01-02","quantidade":10,"criadoPor":"u_outro"}}}'),
 ('despEnt', '2020-01-s0', '{"chave":"2020-01-s0","items":{"de_testeV3550":{"id":"de_testeV3550","tipo":"desp","tipoDesp":"alimentacao","st":"aprovado","valor":30,"data":"2020-01-02","origemLanc":"escritorio","criadoPor":"u_outro","numero":990001}}}')
on conflict (colecao, id) do nothing;

create function pg_temp.tenta(p_nome text, p_deve boolean, p_col text, p_id text, p_campos jsonb) returns void language plpgsql as $f$
begin
  begin
    perform public.jb_atualizar(p_col, p_id, p_campos);
    insert into r (teste, ok, detalhe) values (p_nome, p_deve, 'aceitou');
  exception when others then insert into r (teste, ok, detalhe) values (p_nome, not p_deve, sqlerrm); end;
end $f$;

-- ========== quem está com "Tudo" ==========
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000c0001","role":"authenticated","session_id":"00000000-0000-4000-8000-00000005c001"}', true);
insert into r (teste, ok, detalhe) select 'total: comb_total() = verdadeiro', seg.comb_total(), '';
select pg_temp.tenta('total: corrige despesa com combustível do Financeiro', true, 'fin', '2020-01-s0', '{"items":{"tc1":{"valor":120}}}');
select pg_temp.tenta('total: cancela e estorna', true, 'fin', '2020-01-s0', '{"items":{"tc1":{"cancelado":{"motivo":"teste"},"pagamentos":[{"id":"p1","valor":100,"estornado":{"motivo":"teste"}}]}}}');
select pg_temp.tenta('total: corrige o que é do Setor de Combustível', true, 'fin', '2020-01-s0', '{"items":{"tc2":{"valor":55}}}');
select pg_temp.tenta('total: apaga lançamento do Combustível feito por outra pessoa', true, 'consumos', '2020-01-s0', '{"items":{"co1":null}}');
select pg_temp.tenta('total: cancela despesa de entrega de outra pessoa (que não é combustível)', true, 'despEnt', '2020-01-s0', '{"items":{"de_testeV3550":{"st":"cancelado"}}}');
select pg_temp.tenta('total: muda regra das Configurações', true, 'despEntCad', 'cfg', '{"regras":{"diasAtras":10}}');
select pg_temp.tenta('total: muda a classificação', true, 'despEntCad', 'cfg', '{"mapa":{"outros":{"destino":"gerais","categoria":"Outras despesas"}},"catAdiant":"Outras despesas"}');
select pg_temp.tenta('total NÃO muda quem corrige', false, 'despEntCad', 'cfg', '{"confere":{"u_testeComum1":"tudo"}}');
select pg_temp.tenta('total NÃO mexe em outra conta do Financeiro', false, 'fin', '2020-01-s0', '{"items":{"tx1":{"valor":1}}}');
select pg_temp.tenta('total NÃO puxa outra conta para o Combustível', false, 'fin', '2020-01-s0', '{"items":{"tx1":{"categoria":"Combustíveis"}}}');
select pg_temp.tenta('total NÃO tira a despesa do Combustível', false, 'fin', '2020-01-s0', '{"items":{"tc1":{"categoria":"Energia elétrica"}}}');
select pg_temp.tenta('total NÃO mexe em conta bancária', false, 'fin', '2020-01-s0', '{"items":{"cx1":{"saldoInicial":999}}}');
select pg_temp.tenta('total NÃO cria lançamento de folha', false, 'folhas', '2020-01', '{"valor":1}');

-- ========== quem não está na lista: tudo como antes ==========
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000c0002","role":"authenticated","session_id":"00000000-0000-4000-8000-00000005c002"}', true);
insert into r (teste, ok, detalhe) select 'comum: comb_total() = falso', not seg.comb_total(), '';
select pg_temp.tenta('comum NÃO corrige despesa com combustível do Financeiro', false, 'fin', '2020-01-s0', '{"items":{"tc1":{"valor":1}}}');
select pg_temp.tenta('comum NÃO muda regra das Configurações', false, 'despEntCad', 'cfg', '{"regras":{"diasAtras":30}}');
select pg_temp.tenta('comum NÃO se põe na lista', false, 'despEntCad', 'cfg', '{"confere":{"u_testeComum1":"tudo"}}');
select pg_temp.tenta('comum segue gravando o que nasce no Setor de Combustível', true, 'fin', '2020-01-s0', '{"items":{"tc2":{"valor":56}}}');

select n, teste, ok, left(detalhe, 160) detalhe from r order by n;
rollback;
