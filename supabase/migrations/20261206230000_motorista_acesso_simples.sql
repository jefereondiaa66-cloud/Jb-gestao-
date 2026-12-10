-- V191 · Acesso do motorista simples e funcionando.
-- (1) CORREÇÃO: jb_mot_eu e jb_mot_lista eram "stable" mas anotam o último uso da sessão (seg.tocar_sessao, um UPDATE).
--     O PostgREST roda funções "stable" em transação só de leitura -> erro 25006 -> HTTP 405 -> o celular do motorista
--     desconectava logo depois de entrar (parecia que a senha "não salvava"). Agora são "volatile", como as outras jb_mot_*.
-- (2) A senha que o administrador cria para o motorista vale direto: sem a troca obrigatória no primeiro acesso.
--     Só para login ligado a um motorista, sem administrador e sem nenhuma permissão no sistema; só o administrador chama.
-- Reversão: 20261206230000_motorista_acesso_simples.down.sql
alter function public.jb_mot_eu() volatile;
alter function public.jb_mot_lista(jsonb) volatile;

create or replace function public.jb_desp_senha_definitiva(p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_usuario text;
begin
  if not seg.eh_admin() then raise exception 'Somente administradores podem fazer isso.' using errcode = '42501'; end if;
  if not exists (select 1 from public.docs d where d.colecao = 'despEntCad' and d.dados->>'tipo' = 'motorista' and d.dados->>'userId' = p_user::text) then
    raise exception 'Este login não é de motorista.' using errcode = '42501'; end if;
  select p.usuario into v_usuario from seg.perfis p where p.user_id = p_user and not p.admin
     and not exists (select 1 from seg.permissoes x where x.user_id = p.user_id and (x.ler or x.criar or x.editar or x.excluir));
  if v_usuario is null then raise exception 'Só vale para login de motorista sem permissões no sistema.' using errcode = '42501'; end if;
  update seg.perfis set trocar_senha = false where user_id = p_user;
  return jsonb_build_object('ok', true, 'usuario', v_usuario);
end $$;
revoke all on function public.jb_desp_senha_definitiva(uuid) from public, anon;
grant execute on function public.jb_desp_senha_definitiva(uuid) to authenticated;
