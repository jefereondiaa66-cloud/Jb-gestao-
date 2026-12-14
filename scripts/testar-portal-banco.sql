-- =====================================================================================================
-- V263 · Área do funcionário no celular — teste das regras do banco (servidor), com dados FICTÍCIOS.
-- Roda tudo numa transação que termina em ROLLBACK: nada fica gravado no banco.
-- Uso (conector do Supabase, execute_sql): antes de a migração estar aplicada, cole o conteúdo de
-- supabase/migrations/20261214120000_portal_funcionario.sql no lugar da linha "-- [MIGRAÇÃO AQUI]"; depois, rode como está.
-- As funções são chamadas com o "crachá" (token) de cada pessoa fictícia; a leitura direta (regras de linha) é
-- conferida com o papel "authenticated", igual ao que o site usa.
-- Pessoas: A e B (só funcionários, login da área do funcionário), C (escritório com permissão no DP e ligado ao
-- próprio cadastro de funcionário), D (motorista), E (administrador), F (escritório comum, sem ligação).
-- Resultado: uma linha por conferência (teste, ok, detalhe). Todas precisam vir com ok = true.
-- =====================================================================================================
begin;

create temp table r (n serial, teste text, ok boolean, detalhe text);
grant all on r to authenticated;
grant all on sequence r_n_seq to authenticated;

insert into auth.users (id, email) values
 ('00000000-0000-4000-8000-0000000f0001', 'teste-func-a@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000f0002', 'teste-func-b@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000f0003', 'teste-func-c@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000f0004', 'teste-func-d@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000f0005', 'teste-func-e@jbgestao.invalid'),
 ('00000000-0000-4000-8000-0000000f0006', 'teste-func-f@jbgestao.invalid');
insert into seg.perfis (user_id, usuario, nome, uid_app, admin, trocar_senha) values
 ('00000000-0000-4000-8000-0000000f0001', 'teste.funca', 'Funcionario Teste A', 'u_testeFuncA1', false, false),
 ('00000000-0000-4000-8000-0000000f0002', 'teste.funcb', 'Funcionario Teste B', 'u_testeFuncB1', false, false),
 ('00000000-0000-4000-8000-0000000f0003', 'teste.funcc', 'Escritorio Teste C', 'u_testeFuncC1', false, false),
 ('00000000-0000-4000-8000-0000000f0004', 'teste.funcd', 'Motorista Teste D', 'u_testeFuncD1', false, false),
 ('00000000-0000-4000-8000-0000000f0005', 'teste.funce', 'Administrador Teste E', 'u_testeFuncE1', true, false),
 ('00000000-0000-4000-8000-0000000f0006', 'teste.funcf', 'Escritorio Teste F', 'u_testeFuncF1', false, false);
insert into seg.sessoes (session_id, user_id) values
 ('00000000-0000-4000-8000-0000000fe001', '00000000-0000-4000-8000-0000000f0001'),
 ('00000000-0000-4000-8000-0000000fe002', '00000000-0000-4000-8000-0000000f0002'),
 ('00000000-0000-4000-8000-0000000fe003', '00000000-0000-4000-8000-0000000f0003'),
 ('00000000-0000-4000-8000-0000000fe004', '00000000-0000-4000-8000-0000000f0004'),
 ('00000000-0000-4000-8000-0000000fe005', '00000000-0000-4000-8000-0000000f0005'),
 ('00000000-0000-4000-8000-0000000fe006', '00000000-0000-4000-8000-0000000f0006');
insert into seg.permissoes (user_id, modulo, ler, criar, editar, excluir) values
 ('00000000-0000-4000-8000-0000000f0003', 'dp', true, true, true, false),
 ('00000000-0000-4000-8000-0000000f0003', 'folha', true, true, true, false),
 ('00000000-0000-4000-8000-0000000f0006', 'vendas', true, true, true, false),
 ('00000000-0000-4000-8000-0000000f0006', 'dp', true, false, false, false);

-- o que os logins de escritório (F) e o motorista (D) liam ANTES da migração (D ainda sem cadastro de motorista)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0006","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe006"}', true);
select set_config('role', 'authenticated', true);
select set_config('jb.t_f0', (select count(*)::text from public.docs), true);
select set_config('role', 'postgres', true);

-- [MIGRAÇÃO AQUI]

select set_config('request.jwt.claims', '', true);   -- daqui em diante, o sistema (sem login) grava os fictícios
select set_config('jb.t_hoje', seg.desp_agora()::date::text, true);

-- cadastros e lançamentos fictícios (o sistema grava sem login)
insert into public.docs (colecao, id, dados) values
 ('funcionarios', 'tfA0000001', '{"id":"tfA0000001","nome":"Funcionario Teste A","matricula":"T-0001","cargo":"Forneiro","setor":"Fornos","situacao":"Ativo","entrada":"06:00","saida":"16:00","intervalo":"120"}'),
 ('funcionarios', 'tfB0000001', '{"id":"tfB0000001","nome":"Funcionario Teste B","matricula":"T-0002","cargo":"Ajudante","setor":"Pátio","situacao":"Ativo"}'),
 ('funcionarios', 'tfC0000001', '{"id":"tfC0000001","nome":"Escritorio Teste C","matricula":"T-0003","cargo":"Auxiliar de DP","setor":"Escritório","situacao":"Ativo"}'),
 ('despEntCad', 'mt_testeFuncD1', '{"id":"mt_testeFuncD1","tipo":"motorista","nome":"Motorista Teste D","situacao":"Ativo","veiculos":[],"userId":"00000000-0000-4000-8000-0000000f0004"}'),
 ('diario', 'teste-portal', jsonb_build_object('chave', 'teste-portal', 'items', jsonb_build_object(
   'dtA1', jsonb_build_object('id', 'dtA1', 'funcionarioId', 'tfA0000001', 'data', current_setting('jb.t_hoje'), 'tipo', 'Presença normal', 'entrada', '05:58'),
   'dtA2', jsonb_build_object('id', 'dtA2', 'funcionarioId', 'tfA0000001', 'data', current_setting('jb.t_hoje'), 'tipo', 'Falta justificada'),
   'dtB1', jsonb_build_object('id', 'dtB1', 'funcionarioId', 'tfB0000001', 'data', current_setting('jb.t_hoje'), 'tipo', 'Falta não justificada')))),
 ('pontoMarcacoes', 'teste-portal', jsonb_build_object('chave', 'teste-portal', 'items', jsonb_build_object(
   'pmA1', jsonb_build_object('id', 'pmA1', 'funcionarioId', 'tfA0000001', 'data', current_setting('jb.t_hoje'), 'hora', '05:58', 'k', 'entrada', 'fase', 'oficial', 'origem', 'facial'),
   'pmB1', jsonb_build_object('id', 'pmB1', 'funcionarioId', 'tfB0000001', 'data', current_setting('jb.t_hoje'), 'hora', '07:03', 'k', 'entrada', 'fase', 'oficial', 'origem', 'facial')))),
 ('horasExtras', 'teste-portal', jsonb_build_object('chave', 'teste-portal', 'items', jsonb_build_object(
   'heA1', jsonb_build_object('id', 'heA1', 'funcionarioId', 'tfA0000001', 'data', current_setting('jb.t_hoje'), 'horas', 6, 'situacao', 'Aprovado'),
   'heA2', jsonb_build_object('id', 'heA2', 'funcionarioId', 'tfA0000001', 'data', current_setting('jb.t_hoje'), 'horas', 2, 'situacao', 'Pendente'),
   'heB1', jsonb_build_object('id', 'heB1', 'funcionarioId', 'tfB0000001', 'data', current_setting('jb.t_hoje'), 'horas', 9, 'situacao', 'Aprovado')))),
 ('producao', 'teste-portal', jsonb_build_object('chave', 'teste-portal', 'items', jsonb_build_object(
   'prA1', jsonb_build_object('id', 'prA1', 'funcionarioId', 'tfA0000001', 'data', current_setting('jb.t_hoje'), 'unidade', 'Grades', 'quantidade', 212),
   'prB1', jsonb_build_object('id', 'prB1', 'funcionarioId', 'tfB0000001', 'data', current_setting('jb.t_hoje'), 'unidade', 'Grades', 'quantidade', 50)))),
 ('folhas', '2098-11', '{"id":"2098-11","competencia":"2098-11","situacao":"Fechada","fechadoEm":"2098-12-01T10:00:00.000Z","itens":[{"funcionarioId":"tfA0000001","nome":"Funcionario Teste A","fixo":7000,"producao":800,"extras":520.53,"bruto":8320.53,"descontos":0,"total":8320.53},{"funcionarioId":"tfB0000001","nome":"Funcionario Teste B","fixo":1234,"bruto":1234,"descontos":0,"total":1234}]}'),
 ('folhas', '2098-12', '{"id":"2098-12","competencia":"2098-12","situacao":"Aberta","itens":[{"funcionarioId":"tfA0000001","total":1}]}'),
 ('folhas', '2098-10', '{"id":"2098-10","competencia":"2098-10","situacao":"Paga","lancamentoPorTotal":true,"itens":[{"funcionarioId":"tfA0000001","total":2}]}'),
 ('ferias', 'tferA00001', jsonb_build_object('id', 'tferA00001', 'funcionarioId', 'tfA0000001', 'situacao', 'Programada', 'dias', 30,
   'inicio', (current_setting('jb.t_hoje')::date + 17)::text, 'fim', (current_setting('jb.t_hoje')::date + 46)::text, 'avisoEm', (current_setting('jb.t_hoje')::date - 30)::text)),
 ('ferias', 'tferB00001', jsonb_build_object('id', 'tferB00001', 'funcionarioId', 'tfB0000001', 'situacao', 'Programada', 'dias', 20,
   'inicio', (current_setting('jb.t_hoje')::date + 5)::text, 'fim', (current_setting('jb.t_hoje')::date + 24)::text))
on conflict (colecao, id) do update set dados = excluded.dados;

-- C (escritório) antes de ganhar a ligação com o próprio cadastro
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0003","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe003"}', true);
select set_config('role', 'authenticated', true);
select set_config('jb.t_c0', (select count(*)::text from public.docs), true);
select set_config('role', 'postgres', true);

-- logins ligados (o sistema grava sem login; na vida real é o administrador)
select set_config('request.jwt.claims', '', true);
insert into public.docs (colecao, id, dados) values
 ('dpPortal', 'ac_tfA0000001', '{"id":"ac_tfA0000001","tipo":"acesso","funcionarioId":"tfA0000001","userId":"00000000-0000-4000-8000-0000000f0001","situacao":"Ativo"}'),
 ('dpPortal', 'ac_tfB0000001', '{"id":"ac_tfB0000001","tipo":"acesso","funcionarioId":"tfB0000001","userId":"00000000-0000-4000-8000-0000000f0002","situacao":"Ativo"}'),
 ('dpPortal', 'ac_tfC0000001', '{"id":"ac_tfC0000001","tipo":"acesso","funcionarioId":"tfC0000001","userId":"00000000-0000-4000-8000-0000000f0003","situacao":"Ativo"}');

-- ================= F: escritório comum (não é funcionário ligado) =================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0006","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe006"}', true);
select set_config('role', 'authenticated', true);
select set_config('jb.t_f1', (select count(*)::text from public.docs where colecao <> 'dpPortal' and id not in ('tfA0000001','tfB0000001','tfC0000001','teste-portal','2098-10','2098-11','2098-12','tferA00001','tferB00001','mt_testeFuncD1')), true);
select set_config('jb.t_f1b', (select count(*)::text from public.docs where id in ('2098-11') or colecao = 'dpPortal'), true);
select set_config('role', 'postgres', true);
insert into r (teste, ok, detalhe) select '(4) escritório comum continua lendo o que lia antes da migração',
  current_setting('jb.t_f1') = current_setting('jb.t_f0'), 'antes ' || current_setting('jb.t_f0') || ' · depois (sem os fictícios) ' || current_setting('jb.t_f1');
insert into r (teste, ok, detalhe) select '(4) escritório com permissão de DP lê a coleção nova', current_setting('jb.t_f1b')::int >= 3, current_setting('jb.t_f1b');
insert into r (teste, ok, detalhe) select 'escritório comum não é da área do funcionário', not public.jb_func_sou(), '';

-- ================= A: só funcionário =================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0001","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe001"}', true);
select set_config('role', 'authenticated', true);
select set_config('jb.t_docs', (select count(*)::text from public.docs), true);
select set_config('jb.t_fotos', (select count(*)::text from storage.objects where bucket_id = 'anexos'), true);
select set_config('role', 'postgres', true);
insert into r (teste, ok, detalhe) select '(2) funcionário não lê nenhum documento direto', current_setting('jb.t_docs') = '0', current_setting('jb.t_docs');
insert into r (teste, ok, detalhe) select '(2) funcionário não abre arquivos de outras pessoas', current_setting('jb.t_fotos') = '0', current_setting('jb.t_fotos');
insert into r (teste, ok, detalhe) select 'jb_func_sou: é da área do funcionário', public.jb_func_sou(), '';
insert into r (teste, ok, detalhe) select '(1) jb_func_eu: nome, matrícula e cargo dele',
  x->'funcionario'->>'id' = 'tfA0000001' and x->'funcionario'->>'matricula' = 'T-0001' and x->'funcionario'->>'cargo' = 'Forneiro', x::text
  from (select public.jb_func_eu() x) s;
insert into r (teste, ok, detalhe) select '(1) jb_func_ponto: só as marcações, faltas, extras e produção dele',
  jsonb_array_length(x->'hojeDia'->'marcacoes') = 1 and x->'hojeDia'->'marcacoes'->0->>'hora' = '05:58'
  and (x->'horasExtras'->>'aprovadas')::numeric = 6 and (x->'horasExtras'->>'pendentes')::numeric = 2
  and (x->'faltas'->>'justificadas')::int = 1 and (x->'faltas'->>'naoJustificadas')::int = 0
  and x->'producao' @> '[{"unidade":"Grades","quantidade":212}]' and jsonb_array_length(x->'producao') = 1
  and x->'jornada'->>'entrada' = '06:00', x::text
  from (select public.jb_func_ponto('{}') x) s;
insert into r (teste, ok, detalhe) select '(1) jb_func_holerites: só a folha fechada com o item dele (aberta e "pelo total" ficam de fora)',
  jsonb_array_length(x->'holerites') = 1 and (x->'holerites'->0->>'liquido')::numeric = 8320.53 and x->'holerites'->0->>'competencia' = '2098-11', x::text
  from (select public.jb_func_holerites() x) s;
insert into r (teste, ok, detalhe) select '(1) jb_func_ferias: as próximas dele, volta no dia seguinte ao fim e pagamento 2 dias antes',
  jsonb_array_length(x->'proximas') = 1 and x->'proximas'->0->>'id' = 'tferA00001'
  and x->'proximas'->0->>'volta' = (current_setting('jb.t_hoje')::date + 47)::text
  and x->'proximas'->0->>'pagarAte' = (current_setting('jb.t_hoje')::date + 15)::text
  and x->'proximas'->0->>'avisoEm' = (current_setting('jb.t_hoje')::date - 30)::text, x::text
  from (select public.jb_func_ferias() x) s;
insert into r (teste, ok, detalhe) select 'pedir vale', x->>'st' = 'aberto' and (x->>'valor')::numeric = 150 and not (x->>'repetido')::boolean, x::text
  from (select public.jb_func_pedir('{"id":"pd_testeValeA0001","pedido":"vale","valor":150,"motivo":"Remédio"}') x) s;
insert into r (teste, ok, detalhe) select 'o mesmo pedido enviado de novo não duplica', (x->>'repetido')::boolean, x::text
  from (select public.jb_func_pedir('{"id":"pd_testeValeA0001","pedido":"vale","valor":150}') x) s;
do $t$ begin perform public.jb_func_pedir('{"id":"pd_testeValeA0002","pedido":"vale","valor":0}');
  insert into r (teste, ok, detalhe) values ('vale zero é recusado', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('vale zero é recusado', sqlerrm like '%maior que zero%', sqlerrm); end $t$;
do $t$ begin perform public.jb_func_pedir('{"id":"pd_testeValeA0003","pedido":"vale","valor":99999}');
  insert into r (teste, ok, detalhe) values ('vale alto demais é recusado', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('vale alto demais é recusado', sqlerrm like '%alto demais%', sqlerrm); end $t$;
do $t$ begin perform public.jb_func_pedir('{"id":"pd_testeMsgA00001","pedido":"mensagem","texto":"o"}');
  insert into r (teste, ok, detalhe) values ('mensagem vazia é recusada', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('mensagem vazia é recusada', sqlerrm like '%Escreva a mensagem%', sqlerrm); end $t$;
do $t$ begin perform public.jb_func_pedir(jsonb_build_object('id', 'pd_testeAtesA0001', 'pedido', 'atestado', 'de', current_setting('jb.t_hoje'), 'foto', jsonb_build_object('id', '0123456789abcdef0123456789abcdef')));
  insert into r (teste, ok, detalhe) values ('atestado com foto que não chegou é recusado', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('atestado com foto que não chegou é recusado', sqlerrm like '%não chegou ao servidor%', sqlerrm); end $t$;
do $t$ begin perform public.jb_func_pedir('{"id":"pd_testeXxxA00001","pedido":"outra coisa"}');
  insert into r (teste, ok, detalhe) values ('tipo de pedido desconhecido é recusado', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('tipo de pedido desconhecido é recusado', sqlerrm like '%tipo do pedido%', sqlerrm); end $t$;
do $t$ begin perform public.jb_func_pedir('{"id":"pd_testeCienA0009","pedido":"ciencia_ferias","feriasId":"tferB00001"}');
  insert into r (teste, ok, detalhe) values ('ciência nas férias de outra pessoa é recusada', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('ciência nas férias de outra pessoa é recusada', sqlerrm like '%não encontradas%', sqlerrm); end $t$;
insert into r (teste, ok, detalhe) select 'ciência do aviso de férias registra data e hora', x->>'st' = 'registrado' and x->>'criadoEm' is not null and x->>'texto' like 'Declaro que recebi%', x::text
  from (select public.jb_func_pedir('{"id":"pd_testeCienA0001","pedido":"ciencia_ferias","feriasId":"tferA00001"}') x) s;
insert into r (teste, ok, detalhe) select 'ciência repetida não duplica', (x->>'repetido')::boolean, x::text
  from (select public.jb_func_pedir('{"id":"pd_testeCienA0002","pedido":"ciencia_ferias","feriasId":"tferA00001"}') x) s;
insert into r (teste, ok, detalhe) select 'as férias mostram a ciência', x->'proximas'->0->'ciencia'->>'id' = 'pd_testeCienA0001', x::text
  from (select public.jb_func_ferias() x) s;
insert into r (teste, ok, detalhe) select 'mensagem ao DP', x->>'st' = 'aberto', x::text
  from (select public.jb_func_pedir('{"id":"pd_testeMsgA00002","pedido":"mensagem","assunto":"Uniforme","texto":"Preciso de uma bota nova."}') x) s;
insert into r (teste, ok, detalhe) select 'lista dos pedidos dele', jsonb_array_length(x->'pedidos') = 3, x::text
  from (select public.jb_func_pedidos() x) s;
do $t$ begin perform public.jb_gravar('dpPortal', 'ac_tfA0000001', '{"id":"ac_tfA0000001","tipo":"acesso","funcionarioId":"tfB0000001","userId":"00000000-0000-4000-8000-0000000f0001"}');
  insert into r (teste, ok, detalhe) values ('(3) funcionário não grava direto (nem troca o próprio acesso)', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('(3) funcionário não grava direto (nem troca o próprio acesso)', sqlerrm like '%área do funcionário%' or sqlerrm like '%sem permissão%', sqlerrm); end $t$;
-- as preferências próprias (data/users/<uid>/prefs) são a única gravação que a conferência de permissões deixa passar para
-- quem não tem permissão nenhuma: aqui quem recusa é o gatilho novo
do $t$ begin perform public.jb_gravar('data/users/u_testeFuncA1', 'prefs', '{"tema":"x"}');
  insert into r (teste, ok, detalhe) values ('(3) funcionário não grava nem as preferências pelo acesso direto (gatilho)', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('(3) funcionário não grava nem as preferências pelo acesso direto (gatilho)', sqlerrm like '%área do funcionário%', sqlerrm); end $t$;
do $t$ begin perform public.jb_gravar('vales', '2099-01', '{"chave":"2099-01","items":{}}');
  insert into r (teste, ok, detalhe) values ('(3) funcionário não grava vale direto', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('(3) funcionário não grava vale direto', sqlerrm like '%área do funcionário%' or sqlerrm like '%sem permissão%', sqlerrm); end $t$;
do $t$ begin perform public.jb_func_logins();
  insert into r (teste, ok, detalhe) values ('funcionário não vê a lista de logins', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('funcionário não vê a lista de logins', sqlerrm like '%administradores%', sqlerrm); end $t$;

-- ================= B: outro funcionário =================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0002","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe002"}', true);
insert into r (teste, ok, detalhe) select '(1) outro funcionário não vê os pedidos do A', jsonb_array_length(x->'pedidos') = 0, x::text from (select public.jb_func_pedidos() x) s;
insert into r (teste, ok, detalhe) select '(1) outro funcionário vê só o holerite dele', jsonb_array_length(x->'holerites') = 1 and (x->'holerites'->0->>'liquido')::numeric = 1234, x::text
  from (select public.jb_func_holerites() x) s;
insert into r (teste, ok, detalhe) select '(1) outro funcionário vê só o ponto dele', (x->'horasExtras'->>'aprovadas')::numeric = 9 and x->'hojeDia'->'marcacoes'->0->>'hora' = '07:03'
  and (x->'faltas'->>'naoJustificadas')::int = 1, x::text from (select public.jb_func_ponto('{}') x) s;
do $t$ begin perform public.jb_func_pedir('{"id":"pd_testeValeA0001","pedido":"vale","valor":10}');
  insert into r (teste, ok, detalhe) values ('código de pedido de outra pessoa é recusado', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('código de pedido de outra pessoa é recusado', sqlerrm like '%dados inválidos%', sqlerrm); end $t$;

-- ================= C: escritório (DP) ligado ao próprio cadastro =================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0003","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe003"}', true);
select set_config('role', 'authenticated', true);
select set_config('jb.t_c1', (select count(*)::text from public.docs where colecao <> 'dpPortal'), true);
select set_config('role', 'postgres', true);
insert into r (teste, ok, detalhe) select '(4) login de escritório que também é funcionário continua lendo tudo que lia',
  current_setting('jb.t_c1') = current_setting('jb.t_c0') and current_setting('jb.t_c0')::int > 0, 'antes ' || current_setting('jb.t_c0') || ' · depois ' || current_setting('jb.t_c1');
insert into r (teste, ok, detalhe) select '(4) login de escritório não é levado para a página do funcionário', not public.jb_func_sou(), '';
insert into r (teste, ok, detalhe) select '(4) login de escritório também vê os próprios dados pelas funções', x->'funcionario'->>'id' = 'tfC0000001', x::text
  from (select public.jb_func_eu() x) s;
insert into r (teste, ok, detalhe) select '(4) o DP responde o pedido (situação e resposta)', public.jb_gravar('dpPortal', 'pd_testeValeA0001',
  (select d.dados || '{"st":"aprovado","resposta":"Pode pegar no caixa amanhã."}'::jsonb from public.docs d where d.colecao = 'dpPortal' and d.id = 'pd_testeValeA0001')) > 0, '';
do $t$ begin perform public.jb_gravar('dpPortal', 'pd_testeValeA0001',
  (select d.dados || '{"valor":9999}'::jsonb from public.docs d where d.colecao = 'dpPortal' and d.id = 'pd_testeValeA0001'));
  insert into r (teste, ok, detalhe) values ('o DP não muda o que o funcionário pediu', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('o DP não muda o que o funcionário pediu', sqlerrm like '%não é alterado%', sqlerrm); end $t$;
do $t$ begin perform public.jb_gravar('dpPortal', 'pd_testeFalsoC0001', '{"id":"pd_testeFalsoC0001","tipo":"pedido","pedido":"vale","funcionarioId":"tfA0000001","valor":1,"st":"aberto"}');
  insert into r (teste, ok, detalhe) values ('ninguém cria pedido em nome do funcionário', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('ninguém cria pedido em nome do funcionário', sqlerrm like '%próprio funcionário%', sqlerrm); end $t$;
do $t$ begin perform public.jb_gravar('dpPortal', 'ac_tfB0000001', '{"id":"ac_tfB0000001","tipo":"acesso","funcionarioId":"tfB0000001","userId":"00000000-0000-4000-8000-0000000f0003"}');
  insert into r (teste, ok, detalhe) values ('só o administrador liga o login (DP não liga)', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('só o administrador liga o login (DP não liga)', sqlerrm like '%Só o administrador%', sqlerrm); end $t$;
do $t$ begin perform public.jb_apagar('dpPortal', 'pd_testeMsgA00002');
  insert into r (teste, ok, detalhe) values ('pedido não é apagado', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('pedido não é apagado', sqlerrm like '%não são apagados%' or sqlerrm like '%sem permissão%', sqlerrm); end $t$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0001","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe001"}', true);
insert into r (teste, ok, detalhe) select 'o funcionário vê a resposta do DP', x->'pedidos' @> '[{"id":"pd_testeValeA0001","st":"aprovado","resposta":"Pode pegar no caixa amanhã."}]', ''
  from (select public.jb_func_pedidos() x) s;

-- ================= D: motorista (continua igual) =================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0004","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe004"}', true);
select set_config('role', 'authenticated', true);
select set_config('jb.t_mot', (select count(*)::text from public.docs), true);
select set_config('role', 'postgres', true);
insert into r (teste, ok, detalhe) select '(5) motorista continua motorista e sem leitura direta', public.jb_mot_sou() and not public.jb_func_sou() and current_setting('jb.t_mot') = '0', current_setting('jb.t_mot');
insert into r (teste, ok, detalhe) select '(5) a página do motorista continua abrindo', x->'motorista'->>'id' = 'mt_testeFuncD1', left(x::text, 200) from (select public.jb_mot_eu() x) s;

-- ================= E: administrador =================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0005","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe005"}', true);
insert into r (teste, ok, detalhe) select 'administrador vê os logins ligados', jsonb_array_length(x) = 3 and x @> '[{"usuario":"teste.funcc","permissoes":2}]', x::text from (select public.jb_func_logins() x) s;
do $t$ begin perform public.jb_gravar('dpPortal', 'ac_tfB0000001', '{"id":"ac_tfB0000001","tipo":"acesso","funcionarioId":"tfB0000001","userId":"00000000-0000-4000-8000-0000000f0001","situacao":"Ativo"}');
  insert into r (teste, ok, detalhe) values ('o mesmo login não liga em dois funcionários', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('o mesmo login não liga em dois funcionários', sqlerrm like '%outro funcionário%', sqlerrm); end $t$;
do $t$ begin perform public.jb_gravar('dpPortal', 'ac_outroId01', '{"id":"ac_outroId01","tipo":"acesso","funcionarioId":"tfB0000001","userId":null}');
  insert into r (teste, ok, detalhe) values ('acesso só com o código do próprio funcionário', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('acesso só com o código do próprio funcionário', sqlerrm like '%não encontrado%', sqlerrm); end $t$;
insert into r (teste, ok, detalhe) select 'administrador desliga o acesso do B', public.jb_gravar('dpPortal', 'ac_tfB0000001',
  '{"id":"ac_tfB0000001","tipo":"acesso","funcionarioId":"tfB0000001","userId":"00000000-0000-4000-8000-0000000f0002","situacao":"Inativo"}') > 0, '';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000f0002","role":"authenticated","session_id":"00000000-0000-4000-8000-0000000fe002"}', true);
do $t$ begin perform public.jb_func_eu();
  insert into r (teste, ok, detalhe) values ('acesso desligado não abre mais', false, 'aceitou');
exception when others then insert into r (teste, ok, detalhe) values ('acesso desligado não abre mais', sqlerrm like '%não está ligado%' and not public.jb_func_sou(), sqlerrm); end $t$;

select set_config('role', 'postgres', true);
select n, teste, ok, left(detalhe, 300) detalhe from r order by n;
rollback;
