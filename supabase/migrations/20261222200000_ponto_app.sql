-- =====================================================================
-- V290 · JB Ponto: aplicativo só do ponto facial (22/12/2026, pedido do dono)
--
-- O celular do ponto entra UMA vez com um usuário autorizado e vira um "aparelho ligado": recebe um código secreto
-- próprio (aqui só fica o hash), que serve apenas para as funções jb_pt_*. Com ele o celular recebe nome, matrícula,
-- setor e função dos ativos, os códigos dos rostos e as marcações dos últimos dias, e só consegue registrar ponto.
-- Não lê nem grava mais nada: CPF, salário, folha e os outros setores não chegam ao aparelho.
--  1. seg.pt_usuarios: quem pode ligar um celular (só quem o administrador autorizar, nem o próprio administrador entra sem isso)
--  2. seg.pt_aparelhos: os celulares ligados; desligar corta o acesso na hora
--  3. jb_pt_*: funções do celular (todas conferem o código do aparelho)
--  4. jb_pt_painel / jb_pt_desligar / jb_pt_autorizar: para a Gestão do ponto
-- Nenhum dado existente é alterado. As proteções das marcações (só entram, NSR, encadeamento) continuam as mesmas.
-- Antes de aplicar: select seg.fazer_copia();
-- Reverter: rodar 20261222200000_ponto_app.down.sql
-- =====================================================================

create table if not exists seg.pt_usuarios (
  user_id uuid primary key references seg.perfis(user_id) on delete cascade,
  autorizado_em timestamptz not null default now(),
  autorizado_por uuid
);
create table if not exists seg.pt_aparelhos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references seg.perfis(user_id) on delete cascade,
  nome text not null default 'Celular do ponto',
  codigo_hash text not null unique,
  criado_em timestamptz not null default now(),
  ultimo_uso_em timestamptz not null default now(),
  desligado_em timestamptz,
  desligado_por uuid,
  senha_erros int not null default 0,
  senha_espera timestamptz
);
create index if not exists pt_aparelhos_user on seg.pt_aparelhos(user_id);
alter table seg.pt_usuarios enable row level security;
alter table seg.pt_aparelhos enable row level security;
revoke all on seg.pt_usuarios, seg.pt_aparelhos from public, anon, authenticated;

create or replace function seg.pt_hash(p text) returns text language sql immutable set search_path to ''
as $function$ select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex') $function$;

-- confere o código do aparelho; a auditoria passa a mostrar quem ligou o celular
create or replace function seg.pt_entrar(p_codigo text)
 returns seg.pt_aparelhos language plpgsql security definer set search_path to ''
as $function$
declare a seg.pt_aparelhos%rowtype;
begin
  if coalesce(p_codigo, '') !~ '^[0-9a-f]{64}$' then raise exception 'Celular não ligado ao ponto.' using errcode = '28000'; end if;
  select x.* into a from seg.pt_aparelhos x join seg.perfis p on p.user_id = x.user_id
   where x.codigo_hash = seg.pt_hash(p_codigo) and x.desligado_em is null and p.ativo and not p.bloqueado
     and exists (select 1 from seg.pt_usuarios u where u.user_id = x.user_id);
  if not found then raise exception 'Este celular foi desligado do ponto. Entre de novo.' using errcode = '28000'; end if;
  if a.ultimo_uso_em < now() - interval '1 minute' then update seg.pt_aparelhos set ultimo_uso_em = now() where id = a.id; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', a.user_id, 'role', 'authenticated')::text, true);
  return a;
end $function$;

create or replace function seg.pt_cfg() returns jsonb language sql stable security definer set search_path to ''
as $function$
  select coalesce((select d.dados from public.docs d where d.colecao = 'config' and d.id = 'empresa'), '{}'::jsonb)
$function$;

create or replace function seg.pt_prestador(p_tipo text) returns boolean language sql immutable set search_path to ''
as $function$
  select coalesce(p_tipo, '') in ('Prestador de serviços PJ', 'Prestador de serviços autônomo (pessoa física)')
$function$;

-- liga este celular (chamada com a sessão de quem acabou de entrar com usuário e senha)
create or replace function public.jb_pt_ligar(p jsonb default '{}'::jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_cod text; v_id uuid; p0 seg.perfis%rowtype;
begin
  if not seg.liberado() then raise exception 'sessão encerrada ou inválida' using errcode = '28000'; end if;
  select * into p0 from seg.perfis where user_id = auth.uid();
  if not exists (select 1 from seg.pt_usuarios u where u.user_id = p0.user_id) then
    raise exception 'Este usuário não está autorizado a usar o aplicativo do ponto. Fale com o administrador.' using errcode = '42501';
  end if;
  if coalesce(p->>'anterior', '') ~ '^[0-9a-f]{64}$' then
    update seg.pt_aparelhos set desligado_em = now(), desligado_por = p0.user_id
     where codigo_hash = seg.pt_hash(p->>'anterior') and desligado_em is null;
  end if;
  v_cod := encode(extensions.gen_random_bytes(32), 'hex');
  insert into seg.pt_aparelhos (user_id, nome, codigo_hash)
    values (p0.user_id, left(coalesce(nullif(btrim(p->>'nome'), ''), 'Celular do ponto'), 60), seg.pt_hash(v_cod)) returning id into v_id;
  perform seg.registrar_evento('ponto_celular_ligado', p0.user_id, p0.user_id, seg.ip_atual(), jsonb_build_object('aparelho', v_id, 'nome', left(coalesce(p->>'nome', ''), 60)));
  return jsonb_build_object('codigo', v_cod, 'aparelho', v_id, 'nome', p0.nome);
end $function$;

-- tudo o que a tela do ponto precisa, e nada além disso
create or replace function public.jb_pt_dados(p_codigo text, p_rostos text default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare a seg.pt_aparelhos%rowtype; c jsonb; j jsonb; v_de text; v_versao text; v_marc jsonb; v_diario boolean; p0 seg.perfis%rowtype;
begin
  a := seg.pt_entrar(p_codigo); c := seg.pt_cfg();
  select * into p0 from seg.perfis where user_id = a.user_id;
  v_de := ((now() at time zone 'America/Fortaleza')::date - 3)::text;
  v_diario := coalesce(c->'pontoFacial'->>'fase', '') = 'oficial' or coalesce(c->'pontoFacial'->>'lancarDiario', '') = 'true';
  select md5(coalesce(string_agg(d.id || ':' || d.versao, ',' order by d.id), '')) into v_versao from public.docs d where d.colecao = 'rostos';
  select d.dados into j from public.docs d where d.colecao = 'jorCfg' and d.id = 'cfg';
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.key, 'funcionarioId', e.value->>'funcionarioId', 'data', e.value->>'data', 'k', e.value->>'k',
           'hora', e.value->>'hora', 'em', e.value->>'em', 'srv', e.value->>'srv', 'origem', e.value->>'origem', 'fase', e.value->>'fase', 'rep', e.value->'rep'))), '[]'::jsonb)
    into v_marc
    from public.docs d, jsonb_each(d.dados->'items') e
   where d.colecao = 'pontoMarcacoes' and left(d.id, 7) >= left(v_de, 7) and jsonb_typeof(e.value) = 'object' and e.value->>'data' >= v_de;
  return jsonb_build_object(
    'usuario', jsonb_build_object('uid', p0.uid_app, 'nome', p0.nome), 'aparelho', a.nome,
    'cfg', jsonb_strip_nulls(jsonb_build_object('pontoFacial', c->'pontoFacial', 'jornadas', c->'jornadas', 'feriados', c->'feriados')),
    'jornada', case when j is null then null else jsonb_build_object('inicio', j->'inicio', 'horarios', j->'horarios', 'isentos', j->'isentos', 'feriados', j->'feriados') end,
    'funcionarios', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', d.id, 'nome', d.dados->>'nome', 'matricula', nullif(d.dados->>'matricula', ''),
        'setor', nullif(d.dados->>'setor', ''), 'cargo', nullif(d.dados->>'cargo', ''), 'prest', case when seg.pt_prestador(d.dados->>'tipoContratacao') then true end,
        'jornadaId', nullif(d.dados->>'jornadaId', ''), 'entrada', nullif(d.dados->>'entrada', ''), 'saida', nullif(d.dados->>'saida', ''), 'intervalo', nullif(d.dados->>'intervalo', ''),
        'admissao', nullif(d.dados->>'admissao', '')))) from public.docs d where d.colecao = 'funcionarios' and coalesce(d.dados->>'situacao', '') <> 'Desligado'), '[]'::jsonb),
    'rostosVersao', v_versao,
    'rostos', case when p_rostos is distinct from v_versao then coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'cods', d.dados->'cods', 'ativo', coalesce(d.dados->'ativo', 'true'::jsonb)))
        from public.docs d where d.colecao = 'rostos' and jsonb_typeof(d.dados->'cods') = 'array'
         and exists (select 1 from public.docs f where f.colecao = 'funcionarios' and f.id = d.id and coalesce(f.dados->>'situacao', '') <> 'Desligado')), '[]'::jsonb) end,
    'temSenha', exists (select 1 from public.docs d where d.colecao = 'rostos' and d.id = '_senha' and d.dados ? 'hash'),
    'marcacoes', v_marc,
    'eventos', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.key, 'tipo', e.value->>'tipo', 'acao', e.value->>'acao', 'marcacaoId', e.value->>'marcacaoId')))
        from public.docs d, jsonb_each(d.dados->'items') e
       where d.colecao = 'pontoEventos' and left(d.id, 7) >= left(v_de, 7) and e.value->>'tipo' in ('tratamento', 'relogio')
         and e.value->>'marcacaoId' in (select x->>'id' from jsonb_array_elements(v_marc) x)), '[]'::jsonb),
    'diario', case when v_diario then coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.key, 'funcionarioId', e.value->>'funcionarioId', 'data', e.value->>'data', 'tipo', e.value->>'tipo',
         'entrada', nullif(e.value->>'entrada', ''), 'saidaIntervalo', nullif(e.value->>'saidaIntervalo', ''), 'retornoIntervalo', nullif(e.value->>'retornoIntervalo', ''),
         'saida', nullif(e.value->>'saida', ''), 'pontoIds', e.value->'pontoIds')))
        from public.docs d, jsonb_each(d.dados->'items') e where d.colecao = 'diario' and d.id >= v_de and jsonb_typeof(e.value) = 'object'), '[]'::jsonb) else '[]'::jsonb end);
end $function$;

-- acrescenta um item num arquivo do mês (cria o arquivo se ainda não existe)
create or replace function seg.pt_acrescentar(p_colecao text, p_doc text, p_id text, p_item jsonb, p_user uuid)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v jsonb;
begin
  -- o arquivo nasce vazio e o item entra depois, numa alteração só: o gatilho das marcações numera cada item uma única vez.
  -- "chave" é por onde o programa procura os meses: sem ela a marcação ficaria gravada, mas invisível no Setor Pessoal
  if not exists (select 1 from public.docs d where d.colecao = p_colecao and d.id = p_doc) then
    insert into public.docs (colecao, id, dados, criado_por, atualizado_por) values (p_colecao, p_doc, jsonb_build_object('chave', p_doc, 'items', '{}'::jsonb), p_user, p_user) on conflict (colecao, id) do nothing;
  end if;
  update public.docs d set dados = d.dados || jsonb_build_object('items', coalesce(d.dados->'items', '{}'::jsonb) || jsonb_build_object(p_id, p_item)),
         versao = d.versao + 1, atualizado_em = now(), atualizado_por = p_user
   where d.colecao = p_colecao and d.id = p_doc
  returning d.dados->'items'->p_id into v;
  return v;
end $function$;

create or replace function public.jb_pt_marcar(p_codigo text, p_m jsonb, p_parte int)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare a seg.pt_aparelhos%rowtype; f jsonb; v_uid text; v_id text; v_fid text; v_k text; v_data date; v_em timestamptz; v_base text; v_sufixo text; v jsonb; v_ja jsonb;
begin
  a := seg.pt_entrar(p_codigo);
  select p.uid_app into v_uid from seg.perfis p where p.user_id = a.user_id;
  if p_m is null or jsonb_typeof(p_m) <> 'object' or octet_length(p_m::text) > 4000 or coalesce(p_parte, -1) not between 0 and 3 then
    raise exception 'dados inválidos' using errcode = '22023'; end if;
  v_id := coalesce(p_m->>'id', ''); v_fid := coalesce(p_m->>'funcionarioId', ''); v_k := coalesce(p_m->>'k', '');
  v_data := seg.data_ou_nulo(p_m->>'data');
  if v_data is null or v_k not in ('entrada', 'saidaIntervalo', 'retornoIntervalo', 'saida') or coalesce(p_m->>'em', '') !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$'
     or coalesce(p_m->>'hora', '') !~ '^\d\d:\d\d$' or coalesce(p_m->>'origem', '') <> 'facial' or coalesce(p_m->>'fase', '') not in ('teste', 'oficial') then
    raise exception 'dados inválidos' using errcode = '22023'; end if;
  v_em := (p_m->>'em')::timestamptz;
  if abs(extract(epoch from now() - v_em)) > 60 * 86400 or abs((v_em at time zone 'America/Fortaleza')::date - v_data) > 1 then
    raise exception 'dados inválidos: data da marcação' using errcode = '22023'; end if;
  v_base := 'pm' || to_char(v_data, 'YYYYMMDD') || regexp_replace(v_fid, '[^A-Za-z0-9_-]', '', 'g') || '-' || v_k;
  v_sufixo := substr(v_id, length(v_base) + 1);
  if left(v_id, length(v_base)) <> v_base or v_sufixo !~ '^(-\d{1,2})?(-r[a-z0-9]{1,8})?$' then raise exception 'dados inválidos' using errcode = '22023'; end if;
  select d.dados into f from public.docs d where d.colecao = 'funcionarios' and d.id = v_fid;
  if f is null then raise exception 'Funcionário não encontrado.' using errcode = '22023'; end if;
  -- uma gravação por vez para o mesmo código: reenviar a mesma marcação não duplica; outra diferente é recusada
  perform pg_advisory_xact_lock(hashtextextended('pt:' || v_id, 0));
  select d.dados->'items'->v_id into v_ja from public.docs d where d.colecao = 'pontoMarcacoes' and left(d.id, 7) = left(v_data::text, 7) and d.dados->'items' ? v_id limit 1;
  if v_ja is not null then
    if v_ja->>'em' = p_m->>'em' and v_ja->>'funcionarioId' = v_fid then return v_ja || jsonb_build_object('jaTinha', true); end if;
    raise exception 'marcação de ponto já registrada' using errcode = 'JB409';
  end if;
  v := jsonb_build_object('id', v_id, 'funcionarioId', v_fid, 'setor', coalesce(f->>'setor', ''), 'data', v_data::text, 'k', v_k, 'hora', p_m->>'hora', 'em', p_m->>'em',
    'origem', p_m->>'origem', 'fase', p_m->>'fase', 'por', v_uid, 'camera', case when p_m->>'camera' = 'frente' then 'frente' else 'traseira' end,
    'conf', case when jsonb_typeof(p_m->'conf') = 'object' then p_m->'conf' end, 'vivo', p_m->'vivo', 'motivo', left(p_m->>'motivo', 60),
    'relogioCorrigidoSeg', case when jsonb_typeof(p_m->'relogioCorrigidoSeg') = 'number' then p_m->'relogioCorrigidoSeg' end, 'modelo', left(p_m->>'modelo', 40),
    'aparelho', a.id, 'app', true);
  if p_m->'semNet' = 'true'::jsonb then v := v || '{"semNet":true}'::jsonb; end if;
  if v_sufixo ~ '-r[a-z0-9]+$' then v := v || '{"rep":true}'::jsonb; end if;
  return seg.pt_acrescentar('pontoMarcacoes', left(v_data::text, 7) || '-s' || p_parte, v_id, v, a.user_id);
end $function$;

-- leva uma marcação já gravada para o Diário do DP (só quando o ponto lança lá). Só preenche campo vazio.
create or replace function public.jb_pt_diario(p_codigo text, p_marcacao text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare a seg.pt_aparelhos%rowtype; c jsonb; m jsonb; f jsonb; v_uid text; r jsonb; v_rid text; v_novo jsonb; v_agora text; v_k text;
begin
  a := seg.pt_entrar(p_codigo); c := seg.pt_cfg();
  if not (coalesce(c->'pontoFacial'->>'fase', '') = 'oficial' or coalesce(c->'pontoFacial'->>'lancarDiario', '') = 'true') then return jsonb_build_object('lancou', false); end if;
  select p.uid_app into v_uid from seg.perfis p where p.user_id = a.user_id;
  select d.dados->'items'->p_marcacao into m from public.docs d where d.colecao = 'pontoMarcacoes' and d.dados->'items' ? p_marcacao limit 1;
  if m is null or m->>'aparelho' is distinct from a.id::text then raise exception 'Marcação não encontrada.' using errcode = '22023'; end if;
  select d.dados into f from public.docs d where d.colecao = 'funcionarios' and d.id = m->>'funcionarioId';
  if f is null or seg.pt_prestador(f->>'tipoContratacao') or m->'rep' = 'true'::jsonb then return jsonb_build_object('lancou', false); end if;
  perform pg_advisory_xact_lock(hashtextextended('pt-diario:' || (m->>'data'), 0));
  v_k := m->>'k'; v_agora := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  select e.key, e.value into v_rid, r from public.docs d, jsonb_each(d.dados->'items') e
   where d.colecao = 'diario' and d.id = m->>'data' and jsonb_typeof(e.value) = 'object' and e.value->>'funcionarioId' = m->>'funcionarioId'
     and e.value->>'tipo' in ('Presença normal', 'Atraso', 'Saída antecipada', 'Hora extra', 'Serviço externo', 'Trabalho em feriado')
   order by (coalesce(e.value->>'entrada', '') <> '' or coalesce(e.value->>'saida', '') <> '') desc limit 1;
  if r is null then
    v_rid := 'pt' || replace(m->>'data', '-', '') || regexp_replace(m->>'funcionarioId', '[^A-Za-z0-9_-]', '', 'g');
    if exists (select 1 from public.docs d where d.colecao = 'diario' and d.id = m->>'data' and d.dados->'items' ? v_rid) then v_rid := v_rid || '-' || encode(extensions.gen_random_bytes(3), 'hex'); end if;
    v_novo := jsonb_build_object('id', v_rid, 'data', m->>'data', 'funcionarioId', m->>'funcionarioId', 'setor', coalesce(f->>'setor', ''), 'tipo', 'Presença normal',
      'statusAjuste', 'Não se aplica', 'lancadoPor', v_uid, 'criadoEm', v_agora, 'criadoPor', v_uid, v_k, m->>'hora');
  else
    if r->'pontoIds'->>v_k = p_marcacao then return jsonb_build_object('lancou', true, 'jaTinha', true); end if;
    v_novo := r; if coalesce(r->>v_k, '') = '' then v_novo := v_novo || jsonb_build_object(v_k, m->>'hora'); end if;
  end if;
  v_novo := v_novo || jsonb_build_object('pontoIds', coalesce(r->'pontoIds', '{}'::jsonb) || jsonb_build_object(v_k, p_marcacao), 'alteradoEm', v_agora, 'alteradoPor', v_uid);
  perform seg.pt_acrescentar('diario', m->>'data', v_rid, v_novo, a.user_id);
  return jsonb_build_object('lancou', true);
end $function$;

create or replace function public.jb_pt_evento(p_codigo text, p_e jsonb, p_parte int)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare a seg.pt_aparelhos%rowtype; v_uid text; v_id text; v jsonb; v_tipo text; v_mes text;
begin
  a := seg.pt_entrar(p_codigo);
  select p.uid_app into v_uid from seg.perfis p where p.user_id = a.user_id;
  v_tipo := coalesce(p_e->>'tipo', ''); v_id := coalesce(p_e->>'id', ''); v_mes := left(coalesce(p_e->>'ts', ''), 7);
  if p_e is null or jsonb_typeof(p_e) <> 'object' or octet_length(p_e::text) > 2000 or coalesce(p_parte, -1) not between 0 and 1 or v_id !~ '^[A-Za-z0-9_-]{6,120}$'
     or v_tipo not in ('foto', 'falha', 'acesso', 'relogio') or coalesce(p_e->>'ts', '') !~ '^\d{4}-\d\d-\d\dT' or abs(extract(epoch from now() - (p_e->>'ts')::timestamptz)) > 60 * 86400 then
    raise exception 'dados inválidos' using errcode = '22023'; end if;
  if v_tipo in ('foto', 'relogio') and not exists (select 1 from public.docs d where d.colecao = 'pontoMarcacoes' and d.dados->'items' ? (p_e->>'marcacaoId')) then
    raise exception 'Marcação não encontrada.' using errcode = '22023'; end if;
  if v_tipo = 'foto' and coalesce(p_e->'foto'->>'id', '') !~ '^[0-9a-f]{32}$' then raise exception 'dados inválidos' using errcode = '22023'; end if;
  if exists (select 1 from public.docs d where d.colecao = 'pontoEventos' and d.dados->'items' ? v_id) then return jsonb_build_object('ok', true, 'jaTinha', true); end if;
  select jsonb_object_agg(x.key, x.value) into v from jsonb_each(p_e) x
   where x.key in ('id', 'ts', 'tipo', 'fase', 'marcacaoId', 'funcionarioId', 'data', 'foto', 'motivo', 'camera', 'modo', 'erro', 'perto', 'd', 'escuro', 'acao', 'txt') and x.value <> 'null'::jsonb;
  perform seg.pt_acrescentar('pontoEventos', v_mes || '-s' || p_parte, v_id, v || jsonb_build_object('uid', v_uid, 'aparelho', a.id), a.user_id);
  return jsonb_build_object('ok', true);
end $function$;

-- senha do ponto conferida no servidor: o celular nunca recebe o resumo dela
create or replace function public.jb_pt_senha(p_codigo text, p_senha text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare a seg.pt_aparelhos%rowtype; s jsonb;
begin
  a := seg.pt_entrar(p_codigo);
  select * into a from seg.pt_aparelhos where id = a.id for update;
  if a.senha_espera > now() then return jsonb_build_object('ok', false, 'espera', ceil(extract(epoch from a.senha_espera - now()))); end if;
  select d.dados into s from public.docs d where d.colecao = 'rostos' and d.id = '_senha';
  if s is not null and s->>'hash' = seg.pt_hash((s->>'sal') || ':' || left(coalesce(p_senha, ''), 100)) then
    update seg.pt_aparelhos set senha_erros = 0, senha_espera = null where id = a.id;
    return jsonb_build_object('ok', true);
  end if;
  update seg.pt_aparelhos set senha_erros = case when a.senha_erros >= 4 then 0 else a.senha_erros + 1 end,
    senha_espera = case when a.senha_erros >= 4 then now() + interval '1 minute' end where id = a.id;
  return jsonb_build_object('ok', false);
end $function$;

create or replace function public.jb_pt_sair(p_codigo text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
begin
  update seg.pt_aparelhos set desligado_em = now(), desligado_por = user_id where codigo_hash = seg.pt_hash(p_codigo) and desligado_em is null;
  return jsonb_build_object('ok', true);
end $function$;

-- a função jb-ponto (servidor) confere o aparelho antes de guardar a foto da marcação
create or replace function public.jb_srv_pt_foto(p_codigo text)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare a seg.pt_aparelhos%rowtype;
begin a := seg.pt_entrar(p_codigo); return a.user_id; end $function$;

-- ---------- Gestão do ponto ----------
create or replace function seg.pt_gere() returns boolean language sql stable security definer set search_path to ''
as $function$ select seg.eh_admin() or seg.pode('dp', 'editar') $function$;

create or replace function public.jb_pt_painel()
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not seg.pt_gere() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return jsonb_build_object('admin', seg.eh_admin(),
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'quem', p.nome, 'desde', a.criado_em, 'uso', a.ultimo_uso_em) order by a.criado_em desc)
        from seg.pt_aparelhos a join seg.perfis p on p.user_id = a.user_id where a.desligado_em is null), '[]'::jsonb),
    'usuarios', coalesce((select jsonb_agg(jsonb_build_object('id', p.user_id, 'nome', p.nome, 'usuario', p.usuario, 'pode', u.user_id is not null) order by (u.user_id is null), p.nome)
        from seg.perfis p left join seg.pt_usuarios u on u.user_id = p.user_id where p.ativo), '[]'::jsonb));
end $function$;

create or replace function public.jb_pt_desligar(p_id uuid)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_user uuid;
begin
  if not seg.pt_gere() then raise exception 'sem permissão' using errcode = '42501'; end if;
  update seg.pt_aparelhos set desligado_em = now(), desligado_por = auth.uid() where id = p_id and desligado_em is null returning user_id into v_user;
  if v_user is not null then perform seg.registrar_evento('ponto_celular_desligado', v_user, auth.uid(), seg.ip_atual(), jsonb_build_object('aparelho', p_id)); end if;
  return jsonb_build_object('ok', v_user is not null);
end $function$;

create or replace function public.jb_pt_autorizar(p_user uuid, p_sim boolean)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
begin
  if not seg.eh_admin() then raise exception 'Somente o administrador autoriza.' using errcode = '42501'; end if;
  if p_sim then insert into seg.pt_usuarios (user_id, autorizado_por) values (p_user, auth.uid()) on conflict (user_id) do nothing;
  else
    delete from seg.pt_usuarios where user_id = p_user;
    update seg.pt_aparelhos set desligado_em = now(), desligado_por = auth.uid() where user_id = p_user and desligado_em is null;
  end if;
  perform seg.registrar_evento('ponto_autorizacao', p_user, auth.uid(), seg.ip_atual(), jsonb_build_object('pode', p_sim));
  return jsonb_build_object('ok', true);
end $function$;

revoke execute on function seg.pt_hash(text), seg.pt_entrar(text), seg.pt_cfg(), seg.pt_prestador(text), seg.pt_acrescentar(text, text, text, jsonb, uuid), seg.pt_gere() from public, anon, authenticated;
revoke execute on function public.jb_pt_ligar(jsonb), public.jb_pt_painel(), public.jb_pt_desligar(uuid), public.jb_pt_autorizar(uuid, boolean), public.jb_srv_pt_foto(text) from public, anon;
revoke execute on function public.jb_srv_pt_foto(text) from authenticated;
grant execute on function public.jb_pt_ligar(jsonb), public.jb_pt_painel(), public.jb_pt_desligar(uuid), public.jb_pt_autorizar(uuid, boolean) to authenticated;
grant execute on function public.jb_srv_pt_foto(text) to service_role;
-- o celular do ponto não tem sessão: o que protege estas é o código secreto do aparelho
revoke execute on function public.jb_pt_dados(text, text), public.jb_pt_marcar(text, jsonb, int), public.jb_pt_diario(text, text), public.jb_pt_evento(text, jsonb, int), public.jb_pt_senha(text, text), public.jb_pt_sair(text) from public;
grant execute on function public.jb_pt_dados(text, text), public.jb_pt_marcar(text, jsonb, int), public.jb_pt_diario(text, text), public.jb_pt_evento(text, jsonb, int), public.jb_pt_senha(text, text), public.jb_pt_sair(text) to anon, authenticated;
