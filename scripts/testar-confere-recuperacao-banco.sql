-- =====================================================================================================
-- V190 · Despesas de Entrega — teste do banco para (1) "quem confere o quê" e (2) recuperação de senha por e-mail.
-- Dados FICTÍCIOS. Roda tudo numa transação que termina em ROLLBACK: nada fica gravado.
-- Uso (conector do Supabase, execute_sql): com as migrações 20261206210000 e 20261206211000 já aplicadas, rode como está.
-- Resultado: uma linha por conferência (n, teste, ok, detalhe). Todas precisam vir com ok = true.
-- =====================================================================================================
begin;
create temp table r (n serial, teste text, ok boolean, detalhe text);

insert into auth.users (id, email) values
 ('00000000-0000-4000-8000-0000000e0001', 'teste-arthur@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000e0002', 'teste-gustavo@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000e0003', 'teste-tudo@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000e0004', 'teste-legado@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000e0005', 'teste-func@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000e0006', 'teste-adm@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000e0007', 'teste-mot@jbgestao.invalid');
insert into seg.perfis (user_id, usuario, nome, uid_app, admin, trocar_senha) values
 ('00000000-0000-4000-8000-0000000e0001', 'teste.arthur', 'Arthur Teste', 'u_testeArthur1', false, false),
 ('00000000-0000-4000-8000-0000000e0002', 'teste.gustavo', 'Gustavo Teste', 'u_testeGustav1', false, false),
 ('00000000-0000-4000-8000-0000000e0003', 'teste.tudo', 'Confere Tudo Teste', 'u_testeTudo0001', false, false),
 ('00000000-0000-4000-8000-0000000e0004', 'teste.legado', 'Aprovador Antigo Teste', 'u_testeLegado1', false, false),
 ('00000000-0000-4000-8000-0000000e0005', 'teste.func', 'Funcionário Teste', 'u_testeFunc0001', false, false),
 ('00000000-0000-4000-8000-0000000e0006', 'teste.adm', 'Administrador Teste', 'u_testeAdm0001', true, false),
 ('00000000-0000-4000-8000-0000000e0007', 'teste.motor', 'Motorista Teste', 'u_testeMot0001', false, true);
insert into seg.sessoes (session_id, user_id)
 select ('00000000-0000-4000-8000-00000005f00' || i)::uuid, ('00000000-0000-4000-8000-0000000e000' || i)::uuid from generate_series(1, 7) i;
insert into seg.permissoes (user_id, modulo, ler, criar, editar, excluir)
 select ('00000000-0000-4000-8000-0000000e000' || i)::uuid, 'compras', true, true, true, (i = 2) from generate_series(1, 5) i;  -- o Gustavo de teste pode excluir: assim a recusa vem da regra "lançamento não se apaga", não da falta de permissão

insert into public.docs (colecao, id, dados) values
 ('despEntCad', 'cfg', '{"id":"cfg","tipo":"cfg","aprovadores":["u_testeLegado1"],"confere":{"u_testeArthur1":"comb","u_testeGustav1":"geral","u_testeTudo0001":"tudo"}}'),
 ('despEnt', '2026-12-s1', '{"items":{
  "de_tcomb00001":{"id":"de_tcomb00001","tipo":"desp","numero":9001,"tipoDesp":"combustivel","st":"aguardando","valor":850,"data":"2026-12-05","motoristaId":"mt_t1"},
  "de_tcomb00002":{"id":"de_tcomb00002","tipo":"desp","numero":9002,"tipoDesp":"combustivel","st":"aguardando","valor":700,"data":"2026-12-05","motoristaId":"mt_t1"},
  "de_tarla00001":{"id":"de_tarla00001","tipo":"desp","numero":9003,"tipoDesp":"arla","st":"aguardando","valor":90,"data":"2026-12-05","motoristaId":"mt_t1"},
  "de_talim00001":{"id":"de_talim00001","tipo":"desp","numero":9004,"tipoDesp":"alimentacao","st":"aguardando","valor":45,"data":"2026-12-05","motoristaId":"mt_t1"},
  "de_talim00002":{"id":"de_talim00002","tipo":"desp","numero":9005,"tipoDesp":"alimentacao","st":"aguardando","valor":50,"data":"2026-12-05","motoristaId":"mt_t1"},
  "de_tpedag0001":{"id":"de_tpedag0001","tipo":"desp","numero":9006,"tipoDesp":"pedagio","st":"aguardando","valor":30,"data":"2026-12-05","motoristaId":"mt_t1"},
  "de_tmanut0001":{"id":"de_tmanut0001","tipo":"desp","numero":9008,"tipoDesp":"manutencao","st":"aguardando","valor":120,"data":"2026-12-05","motoristaId":"mt_t1"},
  "vg_tviagem001":{"id":"vg_tviagem001","tipo":"viagem","numero":9007,"st":"concluida","data":"2026-12-05","motoristaId":"mt_t1"}}}');

-- executa uma gravação como uma pessoa; esperado = null (tem que dar certo) ou um pedaço da mensagem de erro
create function pg_temp.tentar(p_teste text, p_n int, p_patch jsonb, p_esperado text default null) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000e000' || p_n, 'role', 'authenticated',
    'session_id', '00000000-0000-4000-8000-00000005f00' || p_n)::text, true);
  perform public.jb_atualizar('despEnt', '2026-12-s1', p_patch);
  perform set_config('request.jwt.claims', '', true);
  insert into r (teste, ok, detalhe) values (p_teste, p_esperado is null, case when p_esperado is null then '' else 'aceitou (devia recusar)' end);
exception when others then
  perform set_config('request.jwt.claims', '', true);
  insert into r (teste, ok, detalhe) values (p_teste, p_esperado is not null and sqlerrm like '%' || p_esperado || '%', sqlerrm);
end $f$;

-- ================= as regras puras =================
insert into r (teste, ok, detalhe) select 'escopo: comb / geral / tudo / lista antiga / ninguém',
  seg.desp_escopo(c.dados, 'u_testeArthur1') = 'comb' and seg.desp_escopo(c.dados, 'u_testeGustav1') = 'geral'
  and seg.desp_escopo(c.dados, 'u_testeTudo0001') = 'tudo' and seg.desp_escopo(c.dados, 'u_testeLegado1') = 'tudo'
  and seg.desp_escopo(c.dados, 'u_testeFunc0001') is null and seg.desp_escopo(c.dados, null) is null, ''
  from public.docs c where c.colecao = 'despEntCad' and c.id = 'cfg';
insert into r (teste, ok, detalhe) select 'tipos: combustível e Arla são do combustível; o resto é geral',
  seg.desp_pode('comb', 'combustivel') and seg.desp_pode('comb', 'arla') and not seg.desp_pode('comb', 'alimentacao')
  and not seg.desp_pode('geral', 'combustivel') and not seg.desp_pode('geral', 'arla') and seg.desp_pode('geral', 'pedagio')
  and seg.desp_pode('geral', 'manutencao') and seg.desp_pode('geral', 'outros') and seg.desp_pode('tudo', 'arla') and not seg.desp_pode(null, 'arla'), '';

-- ================= Arthur (só combustível) =================
select pg_temp.tentar('Arthur aprova combustível', 1, '{"items":{"de_tcomb00001":{"st":"aprovado"}}}');
select pg_temp.tentar('Arthur aprova Arla 32', 1, '{"items":{"de_tarla00001":{"st":"aprovado"}}}');
select pg_temp.tentar('Arthur NÃO aprova alimentação', 1, '{"items":{"de_talim00001":{"st":"aprovado"}}}', 'conferidas pelo financeiro');
select pg_temp.tentar('Arthur NÃO rejeita pedágio', 1, '{"items":{"de_tpedag0001":{"st":"rejeitado"}}}', 'conferidas pelo financeiro');
select pg_temp.tentar('Arthur NÃO registra o adiantamento da viagem', 1, '{"items":{"vg_tviagem001":{"adiant":{"valor":500}}}}', 'registra o adiantamento');

-- ================= Gustavo (demais despesas) =================
select pg_temp.tentar('Gustavo aprova alimentação', 2, '{"items":{"de_talim00001":{"st":"aprovado"}}}');
select pg_temp.tentar('Gustavo aprova pedágio', 2, '{"items":{"de_tpedag0001":{"st":"aprovado"}}}');
select pg_temp.tentar('Gustavo NÃO aprova combustível', 2, '{"items":{"de_tcomb00002":{"st":"aprovado"}}}', 'responsável do combustível');
select pg_temp.tentar('Gustavo NÃO rejeita Arla', 2, '{"items":{"de_tarla00001":{"st":"cancelado"}}}', 'responsável do combustível');
select pg_temp.tentar('Gustavo registra o adiantamento da viagem', 2, '{"items":{"vg_tviagem001":{"adiant":{"valor":500}}}}');
select pg_temp.tentar('Gustavo NÃO altera o valor do combustível já aprovado', 2, '{"items":{"de_tcomb00001":{"valor":1}}}', 'só é corrigido por quem aprova');

-- ================= confere tudo, lista antiga, e quem não confere =================
select pg_temp.tentar('quem confere tudo aprova combustível', 3, '{"items":{"de_tcomb00002":{"st":"aprovado"}}}');
select pg_temp.tentar('quem confere tudo aprova alimentação', 3, '{"items":{"de_talim00002":{"st":"aprovado"}}}');
select pg_temp.tentar('lista antiga de aprovadores continua valendo (tudo): corrige aprovado', 4, '{"items":{"de_talim00002":{"valor":55}}}');
select pg_temp.tentar('funcionário sem função de conferir não aprova', 5, '{"items":{"de_tpedag0001":{"st":"correcao"}}}', 'Só quem aprova');
select pg_temp.tentar('funcionário anota observação (não é decisão)', 5, '{"items":{"de_tpedag0001":{"obs":"cupom conferido"}}}');
select pg_temp.tentar('administrador aprova qualquer tipo', 6, '{"items":{"de_tmanut0001":{"st":"aprovado"}}}');
select pg_temp.tentar('ninguém apaga lançamento (Gustavo)', 2, '{"items":{"de_talim00001":null}}', 'não são apagados');

insert into r (teste, ok, detalhe) select 'ao final há 7 lançamentos aprovados (2 do Arthur, 2 do Gustavo, 2 de quem confere tudo, 1 do administrador)',
  (select count(*) from public.docs d, jsonb_each(d.dados->'items') e where d.colecao = 'despEnt' and d.id = '2026-12-s1' and e.value->>'st' = 'aprovado') = 7, '';

insert into r (teste, ok, detalhe) select 'jb_mot_eu e jb_mot_lista não são stable (anotam o último uso da sessão; stable dava 405)',
  (select bool_and(provolatile = 'v') from pg_proc where proname in ('jb_mot_eu','jb_mot_lista')), '';

-- ================= recuperação de senha por e-mail =================
insert into r (teste, ok, detalhe) select 'as funções de recuperação só rodam com a chave de serviço',
  not has_function_privilege('anon', 'public.jb_srv_rec_pedir(text,text,text,int)', 'execute')
  and not has_function_privilege('authenticated', 'public.jb_srv_rec_pedir(text,text,text,int)', 'execute')
  and not has_function_privilege('authenticated', 'public.jb_srv_rec_usar(text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.jb_srv_rec_email_definir(uuid,text,uuid,text)', 'execute')
  and has_function_privilege('service_role', 'public.jb_srv_rec_pedir(text,text,text,int)', 'execute')
  and has_function_privilege('service_role', 'public.jb_srv_rec_usar(text,text)', 'execute'), '';
insert into r (teste, ok, detalhe) select 'tabelas de recuperação sem acesso direto',
  not has_table_privilege('authenticated', 'seg.recuperacao_email', 'select') and not has_table_privilege('anon', 'seg.recuperacao_email', 'select')
  and not has_table_privilege('authenticated', 'seg.recuperacao_senha', 'select') and not has_table_privilege('anon', 'seg.recuperacao_senha', 'select'), '';

insert into r (teste, ok, detalhe) select 'pedido sem e-mail cadastrado é recusado', x->>'motivo' = 'sem_email', x::text
  from (select public.jb_srv_rec_pedir('teste.motor', '10.0.0.1', repeat('a', 64), 60) x) s;
do $t$ begin perform public.jb_srv_rec_email_definir('00000000-0000-4000-8000-0000000e0007', 'isso-nao-e-email', null, '10.0.0.1');
  insert into r (teste, ok, detalhe) values ('e-mail inválido é recusado', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('e-mail inválido é recusado', sqlerrm like '%e-mail inválido%', sqlerrm); end $t$;
select public.jb_srv_rec_email_definir('00000000-0000-4000-8000-0000000e0007', '  Motorista@Teste.com.br ', '00000000-0000-4000-8000-0000000e0006', '10.0.0.1');
insert into r (teste, ok, detalhe) select 'e-mail guardado em minúsculas; só a máscara aparece', public.jb_srv_rec_email_mascara('00000000-0000-4000-8000-0000000e0007') = 'mo***@teste.com.br', public.jb_srv_rec_email_mascara('00000000-0000-4000-8000-0000000e0007');
insert into r (teste, ok, detalhe) select 'o registro de segurança não guarda o e-mail inteiro',
  not exists (select 1 from seg.eventos where tipo = 'email_recuperacao_definido' and detalhes::text ilike '%motorista@teste.com.br%')
  and exists (select 1 from seg.eventos where tipo = 'email_recuperacao_definido' and user_id = '00000000-0000-4000-8000-0000000e0007'), '';

insert into r (teste, ok, detalhe) select 'código curto demais é recusado', x->>'motivo' = 'codigo', x::text from (select public.jb_srv_rec_pedir('teste.motor', '10.0.0.1', 'curto', 60) x) s;
insert into r (teste, ok, detalhe) select 'usuário que não existe: recusado', x->>'motivo' = 'inexistente', x::text from (select public.jb_srv_rec_pedir('nao.existe', '10.0.0.1', repeat('b', 64), 60) x) s;
insert into r (teste, ok, detalhe) select 'pedido com e-mail cadastrado (maiúsculas e espaços no usuário)', (x->>'ok')::boolean and x->>'email' = 'motorista@teste.com.br' and x->>'nome' = 'Motorista Teste', x::text
  from (select public.jb_srv_rec_pedir('  TESTE.Motor ', '10.0.0.1', repeat('1', 64), 60) x) s;
insert into r (teste, ok, detalhe) select 'segundo pedido vale', (x->>'ok')::boolean, x::text from (select public.jb_srv_rec_pedir('teste.motor', '10.0.0.1', repeat('2', 64), 60) x) s;
insert into r (teste, ok, detalhe) select 'o primeiro link deixa de valer quando sai outro', x->>'motivo' = 'usado', x::text from (select public.jb_srv_rec_usar(repeat('1', 64), '10.0.0.1') x) s;
insert into r (teste, ok, detalhe) select 'código que nunca foi pedido é inválido', x->>'motivo' = 'invalido', x::text from (select public.jb_srv_rec_usar(repeat('9', 64), '10.0.0.1') x) s;

-- a conta estava travada por tentativas erradas; o link destrava
update seg.perfis set tentativas_falhas = 5, bloqueado_ate = now() + interval '30 minutes', trocar_senha = true where user_id = '00000000-0000-4000-8000-0000000e0007';
create temp table uso as select public.jb_srv_rec_usar(repeat('2', 64), '10.0.0.1') x;
insert into r (teste, ok, detalhe) select 'link bom: gasta o código e diz de quem é', (x->>'ok')::boolean and x->>'usuario' = 'teste.motor' and x->>'user_id' = '00000000-0000-4000-8000-0000000e0007', x::text from uso;
insert into r (teste, ok, detalhe) select 'o mesmo link não vale duas vezes', x->>'motivo' = 'usado', x::text from (select public.jb_srv_rec_usar(repeat('2', 64), '10.0.0.1') x) s;
select public.jb_srv_rec_devolver((select (x->>'id')::bigint from uso));
insert into r (teste, ok, detalhe) select 'se a senha não gravou, o link é devolvido e vale de novo', (x->>'ok')::boolean, x::text from (select public.jb_srv_rec_usar(repeat('2', 64), '10.0.0.1') x) s;
select public.jb_srv_rec_concluida('00000000-0000-4000-8000-0000000e0007', '10.0.0.1');
insert into r (teste, ok, detalhe) select 'senha trocada: conta destravada, sem "trocar senha" e sessões encerradas',
  p.tentativas_falhas = 0 and p.bloqueado_ate is null and not p.trocar_senha and p.senha_alterada_em is not null
  and not exists (select 1 from seg.sessoes s where s.user_id = p.user_id and s.encerrada_em is null)
  and exists (select 1 from seg.eventos where tipo = 'senha_recuperada' and user_id = p.user_id), ''
  from seg.perfis p where p.user_id = '00000000-0000-4000-8000-0000000e0007';

-- prazo, limite por pessoa e por IP
insert into r (teste, ok, detalhe) select 'terceiro pedido da hora', (x->>'ok')::boolean, x::text from (select public.jb_srv_rec_pedir('teste.motor', '10.0.0.1', repeat('3', 64), 60) x) s;
update seg.recuperacao_senha set expira_em = now() - interval '1 minute' where codigo_hash = repeat('3', 64);
insert into r (teste, ok, detalhe) select 'link vencido é recusado', x->>'motivo' = 'expirado', x::text from (select public.jb_srv_rec_usar(repeat('3', 64), '10.0.0.1') x) s;
insert into r (teste, ok, detalhe) select 'quarto pedido na mesma hora: limite por pessoa', x->>'motivo' = 'limite_usuario', x::text from (select public.jb_srv_rec_pedir('teste.motor', '10.0.0.1', repeat('4', 64), 60) x) s;
insert into seg.recuperacao_senha (user_id, codigo_hash, expira_em, ip)
  select '00000000-0000-4000-8000-0000000e0001', md5(i::text) || md5('x' || i::text), now() + interval '1 hour', '10.9.9.9' from generate_series(1, 10) i;
insert into r (teste, ok, detalhe) select 'muitos pedidos do mesmo IP: limite por IP', x->>'motivo' = 'limite_ip', x::text from (select public.jb_srv_rec_pedir('teste.motor', '10.9.9.9', repeat('5', 64), 60) x) s;

-- administrador e conta inativa não recuperam por link
select public.jb_srv_rec_email_definir('00000000-0000-4000-8000-0000000e0006', 'adm@teste.com.br', null, '10.0.0.2');
insert into r (teste, ok, detalhe) select 'conta de administrador não recupera por link', x->>'motivo' = 'admin', x::text from (select public.jb_srv_rec_pedir('teste.adm', '10.0.0.2', repeat('6', 64), 60) x) s;
select public.jb_srv_rec_email_definir('00000000-0000-4000-8000-0000000e0005', 'func@teste.com.br', null, '10.0.0.2');
update seg.perfis set ativo = false where user_id = '00000000-0000-4000-8000-0000000e0005';
insert into r (teste, ok, detalhe) select 'conta desativada não recupera por link', x->>'motivo' = 'inativo', x::text from (select public.jb_srv_rec_pedir('teste.func', '10.0.0.2', repeat('7', 64), 60) x) s;
select public.jb_srv_rec_email_retirar('00000000-0000-4000-8000-0000000e0007', '00000000-0000-4000-8000-0000000e0006', '10.0.0.2');
insert into r (teste, ok, detalhe) select 'retirar o e-mail some com o e-mail', public.jb_srv_rec_email_mascara('00000000-0000-4000-8000-0000000e0007') is null, '';

select n, teste, ok, left(detalhe, 220) detalhe from r order by n;
rollback;
