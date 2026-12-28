-- =====================================================================
-- V347 · Controller Virtual (chat da Controladoria): histórico das conversas
--
-- Esquema próprio "ctlia", separado de public.docs e de todos os outros. Guarda SÓ o texto das conversas e a memória de
-- cálculo mostrada em cada resposta. Não tem chave estrangeira, gatilho nem vínculo com tabela existente: nada do que já
-- existe é lido, alterado ou travado por este arquivo. O esquema não fica exposto na API; os únicos caminhos são:
--   public.jb_ctlia(acao, dados)            nuvem: sessão conferida + permissão de ler a Controladoria (seg.pode)
--   ctlia.api_ponte(acao, dados, uid_app)   Claude: conector do dono, só administrador ativo (jbcore.usuario_da_ponte)
-- Cada pessoa só alcança as próprias conversas. Excluir marca a data (nada é apagado do banco).
-- Reversão: 20261228140000_ctlia_01_historico.down.sql
-- =====================================================================
create schema if not exists ctlia;
revoke all on schema ctlia from public;

create table if not exists ctlia.conversas (
  id uuid primary key,
  user_id uuid not null,
  empresa text not null check (length(empresa) between 1 and 40),
  titulo text not null check (length(titulo) between 1 and 200),
  periodo text check (periodo is null or periodo ~ '^\d{4}-\d{2}$'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  excluida_em timestamptz
);
comment on table ctlia.conversas is 'Conversas do Controller Virtual (Controladoria). Uma linha por conversa, de uma pessoa e de uma empresa.';
create index if not exists conversas_da_pessoa on ctlia.conversas (user_id, empresa, atualizado_em desc) where excluida_em is null;

create table if not exists ctlia.mensagens (
  id bigint generated always as identity primary key,
  conversa_id uuid not null references ctlia.conversas(id),
  papel text not null check (papel in ('pessoa', 'ia')),
  texto text not null check (length(texto) between 1 and 60000),
  fontes jsonb not null default '[]'::jsonb,
  sugestoes jsonb not null default '[]'::jsonb,
  modelo text,
  uso jsonb,
  criado_em timestamptz not null default now()
);
comment on table ctlia.mensagens is 'Perguntas e respostas. fontes = consultas feitas (período, origem, fórmula e valores) no momento da resposta.';
create index if not exists mensagens_da_conversa on ctlia.mensagens (conversa_id, id);

alter table ctlia.conversas enable row level security;
alter table ctlia.mensagens enable row level security;
revoke all on ctlia.conversas, ctlia.mensagens from public, anon, authenticated;

create or replace function ctlia.executar(p_user uuid, p_acao text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_id uuid; v_emp text; v_n int; c ctlia.conversas%rowtype; m jsonb;
begin
  if p_user is null then raise exception 'pessoa não identificada' using errcode = '42501'; end if;
  p_dados := coalesce(p_dados, '{}'::jsonb);

  if p_acao = 'listar' then
    v_emp := left(coalesce(nullif(p_dados->>'empresa', ''), 'principal'), 40);
    return jsonb_build_object('conversas', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'titulo', x.titulo, 'periodo', x.periodo, 'atualizado_em', x.atualizado_em) order by x.atualizado_em desc)
      from (select * from ctlia.conversas k where k.user_id = p_user and k.empresa = v_emp and k.excluida_em is null order by k.atualizado_em desc limit 100) x), '[]'::jsonb));
  end if;

  begin v_id := (p_dados->>'id')::uuid; exception when others then v_id := null; end;
  if v_id is null then raise exception 'conversa inválida' using errcode = '22023'; end if;
  select * into c from ctlia.conversas k where k.id = v_id for update;
  if found and (c.user_id <> p_user or c.excluida_em is not null) then raise exception 'conversa não encontrada' using errcode = 'P0002'; end if;

  if p_acao = 'abrir' then
    if c.id is null then raise exception 'conversa não encontrada' using errcode = 'P0002'; end if;
    return jsonb_build_object('id', c.id, 'titulo', c.titulo, 'periodo', c.periodo, 'mensagens', coalesce((
      select jsonb_agg(jsonb_build_object('papel', x.papel, 'texto', x.texto, 'fontes', x.fontes, 'sugestoes', x.sugestoes, 'criado_em', x.criado_em) order by x.id)
      from (select * from ctlia.mensagens g where g.conversa_id = v_id order by g.id desc limit 80) x), '[]'::jsonb));

  elsif p_acao = 'gravar' then
    if jsonb_typeof(p_dados->'mensagens') is distinct from 'array' or jsonb_array_length(p_dados->'mensagens') not between 1 and 4 then
      raise exception 'mensagens inválidas' using errcode = '22023'; end if;
    if octet_length(p_dados::text) > 600000 then raise exception 'conversa grande demais' using errcode = '54000'; end if;
    if c.id is null then
      insert into ctlia.conversas (id, user_id, empresa, titulo, periodo)
      values (v_id, p_user, left(coalesce(nullif(p_dados->>'empresa', ''), 'principal'), 40), left(coalesce(nullif(btrim(p_dados->>'titulo'), ''), 'Conversa'), 200),
              case when p_dados->>'periodo' ~ '^\d{4}-\d{2}$' then p_dados->>'periodo' end);
    else
      select count(*) into v_n from ctlia.mensagens g where g.conversa_id = v_id;
      if v_n >= 400 then raise exception 'conversa longa demais: comece uma nova' using errcode = '54000'; end if;
      update ctlia.conversas k set atualizado_em = now() where k.id = v_id;
    end if;
    for m in select value from jsonb_array_elements(p_dados->'mensagens') loop
      insert into ctlia.mensagens (conversa_id, papel, texto, fontes, sugestoes, modelo, uso)
      values (v_id, m->>'papel', left(m->>'texto', 60000),
              case when jsonb_typeof(m->'fontes') = 'array' then m->'fontes' else '[]'::jsonb end,
              case when jsonb_typeof(m->'sugestoes') = 'array' then m->'sugestoes' else '[]'::jsonb end,
              left(nullif(m->>'modelo', ''), 80), case when jsonb_typeof(m->'uso') = 'object' then m->'uso' end);
    end loop;
    return jsonb_build_object('ok', true, 'id', v_id);

  elsif p_acao = 'excluir' then
    if c.id is null then raise exception 'conversa não encontrada' using errcode = 'P0002'; end if;
    update ctlia.conversas k set excluida_em = now() where k.id = v_id;
    return jsonb_build_object('ok', true);
  end if;
  raise exception 'ação desconhecida' using errcode = '22023';
end $$;
revoke all on function ctlia.executar(uuid, text, jsonb) from public, anon, authenticated;

-- nuvem (login próprio): a mesma permissão que abre o setor
create or replace function public.jb_ctlia(p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not seg.pode('controladoria', 'ler') then raise exception 'sem acesso à Controladoria' using errcode = '42501'; end if;
  return ctlia.executar(auth.uid(), p_acao, p_dados);
end $$;
revoke all on function public.jb_ctlia(text, jsonb) from public, anon;
grant execute on function public.jb_ctlia(text, jsonb) to authenticated;

-- ponte do Claude (conector do dono): só administrador ativo
create or replace function ctlia.api_ponte(p_acao text, p_dados jsonb, p_uid_app text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_user uuid := jbcore.usuario_da_ponte(p_uid_app);
begin
  if v_user is null then raise exception 'controller: acesso restrito' using errcode = '42501'; end if;
  return ctlia.executar(v_user, p_acao, p_dados);
end $$;
revoke all on function ctlia.api_ponte(text, jsonb, text) from public, anon, authenticated;
