-- Reverte 20261223170000_ponto_app_cadastro.sql: o aplicativo JB Ponto volta a só marcar ponto (V290).
-- Nenhum cadastro de rosto é apagado: os que foram feitos pelo aplicativo continuam valendo e o Setor Pessoal segue cadastrando.
drop function if exists public.jb_pt_rosto(text, jsonb), public.jb_pt_cad(text), public.jb_pt_cadastra(uuid, boolean);

-- o painel volta ao texto da V290 (sem "cadastra")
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

drop function if exists seg.pt_cadastra(uuid), seg.pt_exige_termo();
alter table seg.pt_usuarios drop column if exists cadastra_rosto, drop column if exists cadastra_em, drop column if exists cadastra_por;
