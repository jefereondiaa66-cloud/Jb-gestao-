-- =====================================================================
-- V356 · Cozinha: editar o nome da pessoa na lista das Refeições do dia (29/12/2026, pedido do dono)
--
-- O lápis ao lado do nome corrige o nome no cadastro do Setor Pessoal (a mesma base; não existe lista separada).
-- Quem tem só a Cozinha não grava no cadastro de funcionários, então a troca passa por esta função:
--  · quem pode: administrador, ou quem tem "editar" na Cozinha ou no Setor Pessoal
--  · muda SÓ o nome (e quem alterou e quando); nenhum outro campo do cadastro é lido de volta nem alterado
--  · as mesmas regras de nome do cadastro rápido (nome e sobrenome, até 120 letras)
--  · o antes e o depois ficam na auditoria (gatilho docs_auditoria), como em toda gravação
-- Só acrescenta uma função. Nenhum dado existente é alterado ao aplicar.
-- Cópia antes: select seg.fazer_copia();
-- Reversão: 20261229130000_almoco_renomear.down.sql
-- =====================================================================

create or replace function public.jb_almoco_renomear(p jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_id text; v_nome text; v_antes jsonb; v_uid text;
begin
  if not seg.liberado() then
    raise exception 'sessão encerrada ou inválida' using errcode = '28000';
  end if;
  if not (seg.eh_admin() or seg.pode('cozinha', 'editar') or seg.pode('dp', 'editar')) then
    raise exception 'Seu perfil não edita o nome de funcionário.' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'dados inválidos' using errcode = '22023';
  end if;
  v_id := p->>'id';
  if v_id is null or v_id !~ '^[A-Za-z0-9_-]{1,80}$' then
    raise exception 'dados inválidos' using errcode = '22023';
  end if;
  v_nome := regexp_replace(btrim(coalesce(p->>'nome', '')), '\s+', ' ', 'g');
  if length(v_nome) < 5 or length(v_nome) > 120 or position(' ' in v_nome) = 0 then
    raise exception 'Escreva o nome completo do funcionário (nome e sobrenome).' using errcode = '22023';
  end if;

  select d.dados into v_antes from public.docs d where d.colecao = 'funcionarios' and d.id = v_id for update;
  if not found then
    raise exception 'Funcionário não encontrado no Setor Pessoal.' using errcode = 'P0002';
  end if;
  -- o mesmo envio de novo não regrava nem repete a auditoria
  if v_antes->>'nome' is distinct from v_nome then
    v_uid := coalesce(seg.meu_uid_app(), auth.uid()::text);
    update public.docs set dados = dados || jsonb_build_object('nome', v_nome,
        'alteradoEm', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'alteradoPor', v_uid),
      versao = versao + 1, atualizado_em = now(), atualizado_por = auth.uid()
      where colecao = 'funcionarios' and id = v_id;
  end if;
  perform seg.tocar_sessao();
  return jsonb_build_object('id', v_id, 'nome', v_nome);
end $function$;

revoke all on function public.jb_almoco_renomear(jsonb) from public, anon;
grant execute on function public.jb_almoco_renomear(jsonb) to authenticated;
