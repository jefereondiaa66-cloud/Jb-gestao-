-- =====================================================================================================
-- V190 · Recuperação de senha por e-mail (motoristas das Despesas de Entrega) — 06/12/2026
-- Pedido do Jeferson: "se o motorista perder a senha, vai cair no e-mail dele e ele mesmo altera".
--
-- O login do JB não usa o e-mail nativo do Supabase (o e-mail interno é usuario@jbgestao.invalid), então a
-- recuperação é própria: o motorista pede o link, o link chega no e-mail que o escritório cadastrou, e ele cria
-- a senha nova. O link vale 60 minutos e só funciona uma vez.
--
-- ACRESCENTA (nada existente é alterado ou apagado):
--   seg.recuperacao_email   e-mail de recuperação de cada usuário (fora de seg.perfis, para não vazar pelo cadastro)
--   seg.recuperacao_senha   links pedidos (só o "hash" do código fica guardado, nunca o código)
--   public.jb_srv_rec_*     funções que só a chave de serviço do sistema (jb-auth) executa
-- Mesmo padrão das demais tabelas de segurança: RLS ligado, nenhuma política, nenhum acesso direto.
-- Regras: conta de administrador não recupera por link (só "Nova senha" feita por outro administrador);
-- conta inativa ou bloqueada pelo administrador não recupera; no máximo 3 pedidos por hora por usuário
-- e 10 por hora por IP; o pedido novo invalida os anteriores.
-- Reversão: 20261206211000_recuperacao_senha_email.down.sql
-- Antes de aplicar: select seg.fazer_copia();
-- =====================================================================================================

create table if not exists seg.recuperacao_email (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null check (position('@' in email) > 1 and length(email) <= 160),
  atualizado_em timestamptz not null default now()
);
alter table seg.recuperacao_email enable row level security;
revoke all on seg.recuperacao_email from public, anon, authenticated;

create table if not exists seg.recuperacao_senha (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  codigo_hash text not null unique,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  usado_em timestamptz,
  ip text
);
create index if not exists recuperacao_senha_user_idx on seg.recuperacao_senha (user_id, criado_em desc);
create index if not exists recuperacao_senha_ip_idx on seg.recuperacao_senha (ip, criado_em desc);
alter table seg.recuperacao_senha enable row level security;
revoke all on seg.recuperacao_senha from public, anon, authenticated;

-- guarda (ou troca) o e-mail de recuperação de um usuário
create or replace function public.jb_srv_rec_email_definir(p_user uuid, p_email text, p_autor uuid, p_ip text)
returns void language plpgsql security definer set search_path = '' as $$
declare v text := lower(trim(coalesce(p_email, '')));
begin
  if v !~ '^[a-z0-9._%+''-]+@[a-z0-9.-]+\.[a-z]{2,}$' or length(v) > 160 then
    raise exception 'e-mail inválido' using errcode = '22023';
  end if;
  if not exists (select 1 from seg.perfis where user_id = p_user) then
    raise exception 'usuário não encontrado' using errcode = 'P0002';
  end if;
  insert into seg.recuperacao_email(user_id, email) values (p_user, v)
    on conflict (user_id) do update set email = excluded.email, atualizado_em = now();
  -- no registro de eventos fica só a máscara (nunca o e-mail inteiro)
  perform seg.registrar_evento('email_recuperacao_definido', p_user, p_autor, p_ip,
    jsonb_build_object('email', left(v, 2) || '***@' || split_part(v, '@', 2)));
end $$;

-- retira o e-mail de recuperação
create or replace function public.jb_srv_rec_email_retirar(p_user uuid, p_autor uuid, p_ip text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from seg.recuperacao_email where user_id = p_user;
  update seg.recuperacao_senha set usado_em = now() where user_id = p_user and usado_em is null;
  perform seg.registrar_evento('email_recuperacao_retirado', p_user, p_autor, p_ip, '{}'::jsonb);
end $$;

-- o usuário tem e-mail de recuperação? (devolve só a máscara, para mostrar ao escritório)
create or replace function public.jb_srv_rec_email_mascara(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select left(email, 2) || '***@' || split_part(email, '@', 2) from seg.recuperacao_email where user_id = p_user
$$;

-- pedido de recuperação: confere as regras, invalida os pedidos anteriores e guarda o novo (só o hash do código)
-- devolve {ok:true, email, nome} para o jb-auth enviar o e-mail, ou {ok:false, motivo} (o jb-auth responde igual
-- para qualquer motivo, para ninguém descobrir quais usuários existem)
create or replace function public.jb_srv_rec_pedir(p_usuario text, p_ip text, p_hash text, p_minutos int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p seg.perfis%rowtype; v_email text; v_n int;
begin
  if coalesce(length(p_hash), 0) < 32 then return jsonb_build_object('ok', false, 'motivo', 'codigo'); end if;
  if p_ip is not null then
    select count(*) into v_n from seg.recuperacao_senha where ip = p_ip and criado_em > now() - interval '1 hour';
    if v_n >= 10 then
      perform seg.registrar_evento('recuperacao_recusada_ip', null, null, p_ip, '{}'::jsonb);
      return jsonb_build_object('ok', false, 'motivo', 'limite_ip');
    end if;
  end if;
  select * into p from seg.perfis where usuario = lower(trim(coalesce(p_usuario, '')));
  if not found then return jsonb_build_object('ok', false, 'motivo', 'inexistente'); end if;
  if not p.ativo or p.bloqueado then return jsonb_build_object('ok', false, 'motivo', 'inativo'); end if;
  if p.admin then
    perform seg.registrar_evento('recuperacao_recusada_admin', p.user_id, null, p_ip, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'motivo', 'admin');
  end if;
  select email into v_email from seg.recuperacao_email where user_id = p.user_id;
  if v_email is null then
    perform seg.registrar_evento('recuperacao_sem_email', p.user_id, null, p_ip, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'motivo', 'sem_email');
  end if;
  select count(*) into v_n from seg.recuperacao_senha where user_id = p.user_id and criado_em > now() - interval '1 hour';
  if v_n >= 3 then
    perform seg.registrar_evento('recuperacao_recusada_limite', p.user_id, null, p_ip, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'motivo', 'limite_usuario');
  end if;
  update seg.recuperacao_senha set usado_em = now() where user_id = p.user_id and usado_em is null;
  delete from seg.recuperacao_senha where criado_em < now() - interval '7 days';
  insert into seg.recuperacao_senha(user_id, codigo_hash, expira_em, ip)
    values (p.user_id, p_hash, now() + make_interval(mins => greatest(5, least(coalesce(p_minutos, 60), 180))), p_ip);
  perform seg.registrar_evento('recuperacao_pedida', p.user_id, null, p_ip, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'email', v_email, 'nome', p.nome);
end $$;

-- usa o link: gasta o código (só uma vez, até o prazo) e devolve de quem é; o jb-auth troca a senha em seguida
create or replace function public.jb_srv_rec_usar(p_hash text, p_ip text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r seg.recuperacao_senha%rowtype; p seg.perfis%rowtype;
begin
  select * into r from seg.recuperacao_senha where codigo_hash = p_hash for update;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'invalido'); end if;
  if r.usado_em is not null then return jsonb_build_object('ok', false, 'motivo', 'usado'); end if;
  if r.expira_em < now() then return jsonb_build_object('ok', false, 'motivo', 'expirado'); end if;
  select * into p from seg.perfis where user_id = r.user_id;
  if not found or not p.ativo or p.bloqueado or p.admin then
    return jsonb_build_object('ok', false, 'motivo', 'inativo');
  end if;
  update seg.recuperacao_senha set usado_em = now() where id = r.id;
  return jsonb_build_object('ok', true, 'user_id', r.user_id, 'usuario', p.usuario, 'nome', p.nome, 'id', r.id);
end $$;

-- a senha nova foi gravada: destrava a conta, encerra as sessões abertas e registra
create or replace function public.jb_srv_rec_concluida(p_user uuid, p_ip text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update seg.perfis set trocar_senha = false, bloqueado_ate = null, tentativas_falhas = 0, senha_alterada_em = now()
   where user_id = p_user;
  update seg.sessoes set encerrada_em = now(), motivo_encerramento = 'senha recuperada por e-mail'
   where user_id = p_user and encerrada_em is null;
  perform seg.registrar_evento('senha_recuperada', p_user, p_user, p_ip, '{}'::jsonb);
end $$;

-- não deu para gravar a senha nova: devolve o link para o motorista tentar de novo
create or replace function public.jb_srv_rec_devolver(p_id bigint)
returns void language sql security definer set search_path = '' as $$
  update seg.recuperacao_senha set usado_em = null where id = p_id and expira_em > now()
$$;

revoke all on function public.jb_srv_rec_email_definir(uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.jb_srv_rec_email_retirar(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.jb_srv_rec_email_mascara(uuid) from public, anon, authenticated;
revoke all on function public.jb_srv_rec_pedir(text, text, text, int) from public, anon, authenticated;
revoke all on function public.jb_srv_rec_usar(text, text) from public, anon, authenticated;
revoke all on function public.jb_srv_rec_concluida(uuid, text) from public, anon, authenticated;
revoke all on function public.jb_srv_rec_devolver(bigint) from public, anon, authenticated;
grant execute on function public.jb_srv_rec_email_definir(uuid, text, uuid, text) to service_role;
grant execute on function public.jb_srv_rec_email_retirar(uuid, uuid, text) to service_role;
grant execute on function public.jb_srv_rec_email_mascara(uuid) to service_role;
grant execute on function public.jb_srv_rec_pedir(text, text, text, int) to service_role;
grant execute on function public.jb_srv_rec_usar(text, text) to service_role;
grant execute on function public.jb_srv_rec_concluida(uuid, text) to service_role;
grant execute on function public.jb_srv_rec_devolver(bigint) to service_role;
