-- =====================================================================================================
-- V356 · Editar o nome pela Cozinha: teste da função do banco, com pessoas e dados FICTÍCIOS.
-- Roda tudo numa transação que termina em ROLLBACK: nada fica gravado.
-- Uso (conector do Supabase, execute_sql): antes de a migração estar aplicada, cole o conteúdo de
-- supabase/migrations/20261229130000_almoco_renomear.sql logo depois do "begin;"; depois, rode como está.
-- Resultado: uma linha por conferência. Todas precisam vir com ok = true.
-- =====================================================================================================
begin;
create temp table r (n serial, teste text, ok boolean, detalhe text);
insert into auth.users (id, email) values
 ('00000000-0000-4000-8000-0000000c0011', 'teste-cozinha@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000c0012', 'teste-consulta@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000c0013', 'teste-pessoal@jbgestao.invalid');
insert into seg.perfis (user_id, usuario, nome, uid_app, admin, trocar_senha) values
 ('00000000-0000-4000-8000-0000000c0011', 'teste.cozinha', 'Cozinha Teste', 'u_testeCoz1', false, false),
 ('00000000-0000-4000-8000-0000000c0012', 'teste.consulta', 'Consulta Teste', 'u_testeCon1', false, false),
 ('00000000-0000-4000-8000-0000000c0013', 'teste.pessoal', 'Pessoal Teste', 'u_testeDp1', false, false);
insert into seg.sessoes (session_id, user_id) values
 ('00000000-0000-4000-8000-00000005c011', '00000000-0000-4000-8000-0000000c0011'),
 ('00000000-0000-4000-8000-00000005c012', '00000000-0000-4000-8000-0000000c0012'),
 ('00000000-0000-4000-8000-00000005c013', '00000000-0000-4000-8000-0000000c0013');
insert into seg.permissoes (user_id, modulo, ler, criar, editar, excluir) values
 ('00000000-0000-4000-8000-0000000c0011', 'cozinha', true, true, true, false),
 ('00000000-0000-4000-8000-0000000c0012', 'cozinha', true, true, false, false),
 ('00000000-0000-4000-8000-0000000c0012', 'dp', true, false, false, false),
 ('00000000-0000-4000-8000-0000000c0013', 'dp', true, true, true, true);
insert into public.docs (colecao, id, dados) values
 ('funcionarios', 'f_testeV356', '{"id":"f_testeV356","nome":"JOSE TESTE DA SILVA","situacao":"Ativo","cargo":"Forneiro","matricula":"9999","admissao":"2020-01-02"}');

create function pg_temp.tenta(p_nome text, p_deve boolean, p jsonb) returns void language plpgsql as $f$
begin
  begin
    perform public.jb_almoco_renomear(p);
    insert into r (teste, ok, detalhe) values (p_nome, p_deve, 'aceitou');
  exception when others then insert into r (teste, ok, detalhe) values (p_nome, not p_deve, sqlerrm); end;
end $f$;

-- ========== quem só tem a Cozinha, com Editar ==========
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000c0011","role":"authenticated","session_id":"00000000-0000-4000-8000-00000005c011"}', true);
select pg_temp.tenta('cozinha: corrige o nome', true, '{"id":"f_testeV356","nome":"  José   Teste da Silva ","cargo":"Gerente","situacao":"Desligado"}');
insert into r (teste, ok, detalhe) select 'só o nome mudou (e quem alterou); o que veio a mais foi ignorado',
  (dados - 'alteradoEm' - 'alteradoPor') = '{"id":"f_testeV356","nome":"José Teste da Silva","situacao":"Ativo","cargo":"Forneiro","matricula":"9999","admissao":"2020-01-02"}'::jsonb
  and dados->>'alteradoPor' = 'u_testeCoz1' and versao = 2, dados::text from public.docs where colecao = 'funcionarios' and id = 'f_testeV356';
insert into r (teste, ok, detalhe) select 'auditoria com o antes e o depois', count(*) = 1, string_agg(usuario || ': ' || (antes->>'nome') || ' -> ' || (depois->>'nome'), ' | ')
  from seg.auditoria where colecao = 'funcionarios' and doc_id = 'f_testeV356' and operacao = 'alteracao';
select pg_temp.tenta('o mesmo nome de novo: aceita', true, '{"id":"f_testeV356","nome":"José Teste da Silva"}');
insert into r (teste, ok, detalhe) select '... e não regrava', versao = 2, versao::text from public.docs where colecao = 'funcionarios' and id = 'f_testeV356';
select pg_temp.tenta('nome sem sobrenome: recusa', false, '{"id":"f_testeV356","nome":"Joselito"}');
select pg_temp.tenta('nome vazio: recusa', false, '{"id":"f_testeV356","nome":"  "}');
select pg_temp.tenta('pessoa que não existe: recusa', false, '{"id":"f_naoExiste356","nome":"José Teste da Silva"}');
insert into r (teste, ok, detalhe) select '... e não cria cadastro', count(*) = 0, '' from public.docs where id = 'f_naoExiste356';
do $$ begin
  begin perform public.jb_atualizar('funcionarios', 'f_testeV356', '{"cargo":"Gerente"}');
    insert into r (teste, ok, detalhe) values ('cozinha continua sem gravar o resto do cadastro', false, 'aceitou');
  exception when others then insert into r (teste, ok, detalhe) values ('cozinha continua sem gravar o resto do cadastro', true, sqlerrm); end;
end $$;

-- ========== quem só consulta o Setor Pessoal e não tem Editar na Cozinha ==========
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000c0012","role":"authenticated","session_id":"00000000-0000-4000-8000-00000005c012"}', true);
select pg_temp.tenta('sem Editar: recusa', false, '{"id":"f_testeV356","nome":"Outro Nome Qualquer"}');

-- ========== Setor Pessoal com Editar ==========
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000c0013","role":"authenticated","session_id":"00000000-0000-4000-8000-00000005c013"}', true);
select pg_temp.tenta('Setor Pessoal com Editar: corrige', true, '{"id":"f_testeV356","nome":"José Teste da Silva Neto"}');

-- ========== sem entrar no sistema ==========
select set_config('request.jwt.claims', '{}', true);
select pg_temp.tenta('sem sessão: recusa', false, '{"id":"f_testeV356","nome":"Outro Nome Qualquer"}');
insert into r (teste, ok, detalhe) select 'visitante sem login não executa a função', not has_function_privilege('anon', 'public.jb_almoco_renomear(jsonb)', 'execute') and has_function_privilege('authenticated', 'public.jb_almoco_renomear(jsonb)', 'execute'), '';
insert into r (teste, ok, detalhe) select 'no fim, vale o último nome aceito', dados->>'nome' = 'José Teste da Silva Neto', dados->>'nome' from public.docs where colecao = 'funcionarios' and id = 'f_testeV356';

select n, teste, ok, left(detalhe, 200) detalhe from r order by n;
rollback;
