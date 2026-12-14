-- =====================================================================================================
-- V191 · Link de teste do app do motorista (entra sem digitar senha) — 07/12/2026
-- Pedido do Jeferson: "me mande o link, tire a senha, deixe no modo teste".
--
-- Como funciona: o administrador pede um link de teste para UM login de motorista. O link tem um código
-- secreto (aparece uma vez só; no banco fica só o "hash"). Quem abre o link entra como aquele motorista,
-- sem digitar senha, até o prazo acabar (padrão 7 dias, no máximo 14) ou o link ser desligado.
-- A senha normal do motorista não é tocada e continua valendo.
--
-- Regras de segurança:
--   * só vale para conta de motorista ativa e não bloqueada; conta de administrador NUNCA tem link de teste
--     (o link abre só a página do motorista);
--   * um link novo desliga os anteriores do mesmo motorista;
--   * desligar encerra também as sessões abertas daquele motorista;
--   * tudo fica no registro de eventos (criado, usado, recusado, desligado), nunca o código.
--
-- ACRESCENTA (nada existente é alterado ou apagado):
--   seg.acesso_teste             links de teste (RLS ligado, nenhuma política, nenhum acesso direto)
--   public.jb_srv_teste_criar    cria o link (devolve o código uma única vez)
--   public.jb_srv_teste_usar     confere o código e conta o uso
--   public.jb_srv_teste_revogar  desliga os links do motorista e encerra as sessões dele
-- Só a chave de serviço do sistema (função jb-teste) executa essas funções.
-- Reversão: 20261207180000_acesso_teste_motorista.down.sql
-- Antes de aplicar: select seg.fazer_copia();
-- =====================================================================================================

create table if not exists seg.acesso_teste (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  codigo_hash text not null unique,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  revogado_em timestamptz,
  usos int not null default 0,
  ultimo_uso_em timestamptz,
  ultimo_ip text
);
create index if not exists acesso_teste_user_idx on seg.acesso_teste (user_id, criado_em desc);
alter table seg.acesso_teste enable row level security;
revoke all on seg.acesso_teste from public, anon, authenticated;

-- cria o link de teste de um motorista; devolve o código UMA vez (só o hash fica guardado)
create or replace function public.jb_srv_teste_criar(p_user uuid, p_dias int, p_autor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p seg.perfis%rowtype; v_cod text; v_exp timestamptz;
begin
  select * into p from seg.perfis where user_id = p_user;
  if not found then raise exception 'usuário não encontrado' using errcode = 'P0002'; end if;
  if p.admin then raise exception 'conta de administrador não tem link de teste' using errcode = '42501'; end if;
  if not p.ativo or p.bloqueado then raise exception 'conta inativa ou bloqueada' using errcode = '42501'; end if;
  update seg.acesso_teste set revogado_em = now() where user_id = p_user and revogado_em is null;
  v_cod := encode(extensions.gen_random_bytes(32), 'hex');
  v_exp := now() + make_interval(days => greatest(1, least(coalesce(p_dias, 7), 14)));
  insert into seg.acesso_teste(user_id, codigo_hash, expira_em)
    values (p_user, encode(extensions.digest(v_cod, 'sha256'), 'hex'), v_exp);
  perform seg.registrar_evento('acesso_teste_criado', p_user, p_autor, null,
    jsonb_build_object('expira_em', v_exp));
  return jsonb_build_object('codigo', v_cod, 'expira_em', v_exp, 'usuario', p.usuario, 'nome', p.nome);
end $$;

-- confere o código (hash) e conta o uso; devolve quem é, para o jb-teste abrir a sessão
create or replace function public.jb_srv_teste_usar(p_hash text, p_ip text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a seg.acesso_teste%rowtype; p seg.perfis%rowtype; v_email text;
begin
  select * into a from seg.acesso_teste where codigo_hash = p_hash for update;
  if not found then
    perform seg.registrar_evento('acesso_teste_recusado', null, null, p_ip, jsonb_build_object('motivo', 'invalido'));
    return jsonb_build_object('ok', false, 'motivo', 'invalido');
  end if;
  if a.revogado_em is not null then
    perform seg.registrar_evento('acesso_teste_recusado', a.user_id, null, p_ip, jsonb_build_object('motivo', 'desligado'));
    return jsonb_build_object('ok', false, 'motivo', 'desligado');
  end if;
  if a.expira_em < now() then
    perform seg.registrar_evento('acesso_teste_recusado', a.user_id, null, p_ip, jsonb_build_object('motivo', 'expirado'));
    return jsonb_build_object('ok', false, 'motivo', 'expirado');
  end if;
  select * into p from seg.perfis where user_id = a.user_id;
  if not found or p.admin or not p.ativo or p.bloqueado then
    perform seg.registrar_evento('acesso_teste_recusado', a.user_id, null, p_ip, jsonb_build_object('motivo', 'conta'));
    return jsonb_build_object('ok', false, 'motivo', 'conta');
  end if;
  select email into v_email from auth.users where id = a.user_id;
  if v_email is null then return jsonb_build_object('ok', false, 'motivo', 'conta'); end if;
  update seg.acesso_teste set usos = usos + 1, ultimo_uso_em = now(), ultimo_ip = p_ip where id = a.id;
  perform seg.registrar_evento('acesso_teste_usado', a.user_id, null, p_ip, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'user_id', a.user_id, 'usuario', p.usuario, 'nome', p.nome, 'email', v_email);
end $$;

-- desliga os links do motorista e encerra as sessões abertas dele; devolve quantos links foram desligados
create or replace function public.jb_srv_teste_revogar(p_user uuid, p_autor uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  update seg.acesso_teste set revogado_em = now() where user_id = p_user and revogado_em is null;
  get diagnostics v_n = row_count;
  update seg.sessoes set encerrada_em = now(), motivo_encerramento = 'acesso de teste desligado'
   where user_id = p_user and encerrada_em is null;
  perform seg.registrar_evento('acesso_teste_desligado', p_user, p_autor, null, jsonb_build_object('links', v_n));
  return v_n;
end $$;

revoke all on function public.jb_srv_teste_criar(uuid, int, uuid) from public, anon, authenticated;
revoke all on function public.jb_srv_teste_usar(text, text) from public, anon, authenticated;
revoke all on function public.jb_srv_teste_revogar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.jb_srv_teste_criar(uuid, int, uuid) to service_role;
grant execute on function public.jb_srv_teste_usar(text, text) to service_role;
grant execute on function public.jb_srv_teste_revogar(uuid, uuid) to service_role;
