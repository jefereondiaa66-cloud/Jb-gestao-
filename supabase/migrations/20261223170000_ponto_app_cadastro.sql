-- =====================================================================
-- V311 · JB Ponto: quem o administrador liberar também faz o CADASTRO DO ROSTO pelo aplicativo (23/12/2026, pedido do dono)
--
-- Até a V290 o celular do ponto só marcava ponto; o cadastro do rosto era só no Setor Pessoal. O dono pediu para liberar
-- o cadastro para quem recolhe os pontos. A liberação é POR PESSOA e só o administrador liga ou desliga.
--  1. seg.pt_usuarios ganha "cadastra_rosto" (nasce desligado: quem já usa o aplicativo continua só marcando ponto)
--  2. jb_pt_cad: diz ao celular se ele pode cadastrar e a situação de cada cadastro (capturas, termo, ativo, data)
--  3. jb_pt_rosto: grava o cadastro. Confere o celular, a liberação, a pessoa (ativa no DP), o formato dos códigos e o
--     termo de ciência (LGPD). Quem cadastrou, de qual celular e quando são escritos AQUI, não pelo celular.
--     O celular NÃO desativa, NÃO reativa e NÃO apaga cadastro: cadastro desativado pelo Setor Pessoal é recusado.
--  4. jb_pt_cadastra: o administrador liga ou desliga a liberação de uma pessoa autorizada
--  5. jb_pt_painel: passa a dizer quem está liberado (a Gestão do ponto desenha a chave)
-- Nenhum dado existente é alterado. As funções da V290 (marcar, dados, evento, senha...) não mudam.
-- Antes de aplicar: select seg.fazer_copia();
-- Reverter: rodar 20261223170000_ponto_app_cadastro.down.sql
-- =====================================================================

alter table seg.pt_usuarios add column if not exists cadastra_rosto boolean not null default false;
alter table seg.pt_usuarios add column if not exists cadastra_em timestamptz;
alter table seg.pt_usuarios add column if not exists cadastra_por uuid;

create or replace function seg.pt_cadastra(p_user uuid) returns boolean language sql stable security definer set search_path to ''
as $function$ select exists (select 1 from seg.pt_usuarios u where u.user_id = p_user and u.cadastra_rosto) $function$;

-- o termo de ciência é exigido, a não ser que o DP tenha desligado nas Configurações do ponto (mesma regra do programa)
create or replace function seg.pt_exige_termo() returns boolean language sql stable security definer set search_path to ''
as $function$ select coalesce(seg.pt_cfg()->'pontoFacial'->>'exigirTermo', 'true') <> 'false' $function$;

-- o que a tela "Cadastrar rosto" do aplicativo precisa. Não leva os códigos (esses já vão em jb_pt_dados) nem dado do DP.
create or replace function public.jb_pt_cad(p_codigo text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare a seg.pt_aparelhos%rowtype;
begin
  a := seg.pt_entrar(p_codigo);
  if not seg.pt_cadastra(a.user_id) then return jsonb_build_object('pode', false); end if;
  return jsonb_build_object('pode', true, 'exigirTermo', seg.pt_exige_termo(),
    'rostos', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', d.id, 'n', jsonb_array_length(d.dados->'cods'),
          'ativo', case when d.dados->'ativo' = 'false'::jsonb then false end,
          'termo', case when jsonb_typeof(d.dados->'termo') = 'object' then true end,
          'em', nullif(left(coalesce(d.dados->>'cadastradoEm', ''), 10), ''))))
        from public.docs d where d.colecao = 'rostos' and jsonb_typeof(d.dados->'cods') = 'array'
         and exists (select 1 from public.docs f where f.colecao = 'funcionarios' and f.id = d.id and coalesce(f.dados->>'situacao', '') <> 'Desligado')), '[]'::jsonb));
end $function$;

-- grava o cadastro do rosto feito no aplicativo (as 7 etapas guiadas: 5 capturas; a 6ª, opcional, é a do boné ou dos óculos)
create or replace function public.jb_pt_rosto(p_codigo text, p_r jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare a seg.pt_aparelhos%rowtype; f jsonb; ant jsonb; v jsonb; x jsonb; v_termo jsonb; v_uid text; v_fid text; v_cods jsonb; v_n int; v_agora text; v_ev text; v_extra boolean; v_refez boolean;
begin
  a := seg.pt_entrar(p_codigo);
  if not seg.pt_cadastra(a.user_id) then
    raise exception 'Este celular não está liberado para cadastrar rosto. Fale com o administrador.' using errcode = '42501'; end if;
  if p_r is null or jsonb_typeof(p_r) <> 'object' or octet_length(p_r::text) > 6000 then raise exception 'dados inválidos' using errcode = '22023'; end if;
  v_fid := coalesce(p_r->>'funcionarioId', ''); v_cods := p_r->'cods';
  if v_fid = '' or left(v_fid, 1) = '_' or length(v_fid) > 80 or v_cods is null or jsonb_typeof(v_cods) <> 'array' or coalesce(p_r->>'roteiro', '') <> 'guiado' then
    raise exception 'dados inválidos' using errcode = '22023'; end if;
  v_n := jsonb_array_length(v_cods);
  if v_n not between 5 and 6 then raise exception 'dados inválidos: o cadastro precisa das capturas de todas as etapas' using errcode = '22023'; end if;
  -- cada código são 128 números em 256 bytes, escritos em base64 (o mesmo formato que o programa grava): 342 letras e "=="
  for x in select e.value from jsonb_array_elements(v_cods) e loop
    if jsonb_typeof(x) <> 'string' or length(x #>> '{}') <> 344 or (x #>> '{}') !~ '^[A-Za-z0-9+/]+==$' then raise exception 'dados inválidos' using errcode = '22023'; end if;
  end loop;
  select d.dados into f from public.docs d where d.colecao = 'funcionarios' and d.id = v_fid;
  if f is null then raise exception 'Funcionário não encontrado.' using errcode = '22023'; end if;
  if coalesce(f->>'situacao', '') = 'Desligado' then
    raise exception 'O cadastro facial é só para quem está ativo no Departamento Pessoal.' using errcode = '22023'; end if;
  -- um cadastro por vez para a mesma pessoa
  perform pg_advisory_xact_lock(hashtextextended('pt-rosto:' || v_fid, 0));
  select d.dados into ant from public.docs d where d.colecao = 'rostos' and d.id = v_fid;
  if ant is not null and jsonb_typeof(ant->'cods') <> 'array' then ant := null; end if;
  if ant is not null and ant->'ativo' = 'false'::jsonb then
    raise exception 'O reconhecimento desta pessoa foi desativado no Setor Pessoal. Só o Setor Pessoal reativa.' using errcode = '42501'; end if;
  -- o mesmo envio de novo (a resposta se perdeu e a pessoa tocou em "Tentar de novo"): já está gravado, não regrava nem repete a auditoria
  if ant is not null and ant->'cods' = v_cods and ant->>'aparelho' = a.id::text then
    return jsonb_build_object('ok', true, 'jaTinha', true, 'rosto', jsonb_build_object('id', v_fid, 'n', v_n, 'termo', jsonb_typeof(ant->'termo') = 'object', 'em', left(ant->>'cadastradoEm', 10)));
  end if;
  select p.uid_app into v_uid from seg.perfis p where p.user_id = a.user_id;
  v_agora := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_extra := v_n = 6; v_refez := ant is not null and not v_extra;
  if v_extra then
    -- a captura a mais só se junta ao cadastro que ESTE celular acabou de gravar, com as mesmas 5 capturas
    if ant is null or ant->>'aparelho' is distinct from a.id::text or jsonb_array_length(ant->'cods') <> 5 or (v_cods - 5) is distinct from ant->'cods'
       or coalesce(ant->>'cadastradoEm', '') !~ '^\d{4}-\d\d-\d\dT' or (ant->>'cadastradoEm')::timestamptz < now() - interval '30 minutes' then
      raise exception 'dados inválidos: a captura a mais só vale logo depois do cadastro' using errcode = '22023'; end if;
    v := ant || jsonb_build_object('cods', v_cods, 'fotos', v_n, 'acessorioEm', v_agora);
  else
    -- termo de ciência (LGPD): o que já existe fica; sem ele, quem cadastra precisa confirmar que a pessoa assinou
    v_termo := case when jsonb_typeof(ant->'termo') = 'object' then ant->'termo' end;
    if v_termo is null and p_r->'termo' = 'true'::jsonb then v_termo := jsonb_build_object('em', v_agora, 'por', v_uid, 'aparelho', a.id); end if;
    if v_termo is null and seg.pt_exige_termo() then
      raise exception 'Antes do cadastro, confirme que a pessoa leu e assinou o termo de ciência.' using errcode = '22023'; end if;
    v := jsonb_build_object('id', v_fid, 'funcionarioId', v_fid, 'cods', v_cods, 'fotos', v_n, 'modelo', left(coalesce(p_r->>'modelo', ''), 40), 'ativo', true,
      'cadastradoEm', v_agora, 'cadastradoPor', v_uid, 'termo', coalesce(v_termo, 'null'::jsonb), 'roteiro', 'guiado', 'app', true, 'aparelho', a.id);
  end if;
  insert into public.docs (colecao, id, dados, criado_por, atualizado_por) values ('rostos', v_fid, v, a.user_id, a.user_id)
  on conflict (colecao, id) do update set dados = excluded.dados, versao = public.docs.versao + 1, atualizado_em = now(), atualizado_por = excluded.atualizado_por;
  -- fica escrito quem fez, de qual celular e quando: no histórico do ponto (aba Auditoria) e nos eventos de segurança
  v_ev := 'rc' || encode(extensions.gen_random_bytes(9), 'hex');
  perform seg.pt_acrescentar('pontoEventos', left(v_agora, 7) || '-s' || (get_byte(decode(right(v_ev, 2), 'hex'), 0) % 2), v_ev,
    jsonb_build_object('id', v_ev, 'ts', v_agora, 'uid', v_uid, 'tipo', 'admin', 'fase', coalesce(seg.pt_cfg()->'pontoFacial'->>'fase', 'teste'),
      'acao', case when v_extra or v_refez then 'biometria_atualizada' else 'biometria_cadastrada' end, 'funcionarioId', v_fid,
      'txt', (case when v_extra then 'Captura com acessório acrescentada ao cadastro facial: ' when v_refez then 'Cadastro facial atualizado: ' else 'Cadastro facial feito: ' end)
             || coalesce(f->>'nome', '') || ' (' || v_n || ' capturas, pelo aplicativo JB Ponto)',
      'aparelho', a.id, 'app', true), a.user_id);
  perform seg.registrar_evento('ponto_rosto_cadastrado', a.user_id, a.user_id, seg.ip_atual(),
    jsonb_build_object('funcionario', v_fid, 'aparelho', a.id, 'capturas', v_n, 'refez', v_refez, 'extra', v_extra));
  return jsonb_build_object('ok', true, 'rosto', jsonb_build_object('id', v_fid, 'n', v_n, 'termo', jsonb_typeof(v->'termo') = 'object', 'em', left(v->>'cadastradoEm', 10)));
end $function$;

-- ---------- Gestão do ponto ----------
create or replace function public.jb_pt_cadastra(p_user uuid, p_sim boolean)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
begin
  if not seg.eh_admin() then raise exception 'Somente o administrador libera o cadastro de rosto.' using errcode = '42501'; end if;
  update seg.pt_usuarios set cadastra_rosto = coalesce(p_sim, false), cadastra_em = now(), cadastra_por = auth.uid() where user_id = p_user;
  if not found then raise exception 'Primeiro autorize a pessoa a usar o aplicativo do ponto.' using errcode = '22023'; end if;
  perform seg.registrar_evento('ponto_autorizacao_cadastro', p_user, auth.uid(), seg.ip_atual(), jsonb_build_object('pode', coalesce(p_sim, false)));
  return jsonb_build_object('ok', true);
end $function$;

-- o mesmo painel da V290, com "cadastra" em cada pessoa
create or replace function public.jb_pt_painel()
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not seg.pt_gere() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return jsonb_build_object('admin', seg.eh_admin(),
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'quem', p.nome, 'desde', a.criado_em, 'uso', a.ultimo_uso_em) order by a.criado_em desc)
        from seg.pt_aparelhos a join seg.perfis p on p.user_id = a.user_id where a.desligado_em is null), '[]'::jsonb),
    'usuarios', coalesce((select jsonb_agg(jsonb_build_object('id', p.user_id, 'nome', p.nome, 'usuario', p.usuario, 'pode', u.user_id is not null, 'cadastra', coalesce(u.cadastra_rosto, false)) order by (u.user_id is null), p.nome)
        from seg.perfis p left join seg.pt_usuarios u on u.user_id = p.user_id where p.ativo), '[]'::jsonb));
end $function$;

revoke execute on function seg.pt_cadastra(uuid), seg.pt_exige_termo() from public, anon, authenticated;
revoke execute on function public.jb_pt_cadastra(uuid, boolean) from public, anon;
grant execute on function public.jb_pt_cadastra(uuid, boolean) to authenticated;
-- o celular do ponto não tem sessão: o que protege estas duas é o código secreto do aparelho e a liberação da pessoa
revoke execute on function public.jb_pt_cad(text), public.jb_pt_rosto(text, jsonb) from public;
grant execute on function public.jb_pt_cad(text), public.jb_pt_rosto(text, jsonb) to anon, authenticated;
