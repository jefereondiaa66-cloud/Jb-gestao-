-- =====================================================================================================
-- V355 · Acesso total no Setor de Combustível para quem o dono escolheu
-- 29/12/2026 · pedido do Jefferson: o responsável do combustível faz no setor o que ele faz (apagar, editar, tudo).
--
-- Vale só para quem está com "Tudo" em Despesas de entrega > Configurações > Quem corrige e cancela (só o
-- administrador muda essa lista) e que já tem a permissão do módulo Compras/Combustível para a operação:
--   · corrige e cancela a despesa com combustível que mora no Financeiro (categoria de combustível ou origem Setor de
--     Combustível). O resto do Financeiro continua fechado, e um lançamento não sai do Combustível por aqui;
--   · muda a classificação e as regras das Despesas de entrega. Quem corrige e os logins dos motoristas continuam
--     só com o administrador.
--
-- Só ACRESCENTA duas funções e SUBSTITUI duas que já existem. Nenhum dado é apagado, convertido ou regravado.
-- Reversão: 20261229120000_seg_combustivel_acesso_total.down.sql.
-- Antes de aplicar: select seg.fazer_copia();
-- =====================================================================================================

-- ---------- 1. o compromisso do Financeiro que é do Setor de Combustível ----------
create or replace function seg.fin_comb(p_item jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(p_item) = 'object' and p_item->>'tipo' = 'titulo'
    and (p_item->>'setorOrigem' = 'Setor de Combustível' or coalesce(p_item->>'categoria', '') ~* 'combust'), false)
$$;

-- ---------- 2. quem cuida de tudo no Combustível ----------
create or replace function seg.comb_total() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(seg.liberado() and not seg.eh_motorista()
    and seg.desp_escopo(seg.desp_config(), seg.meu_uid_app()) = 'tudo', false)
$$;

revoke all on function seg.fin_comb(jsonb) from public, anon;
revoke all on function seg.comb_total() from public, anon;

-- ---------- 3. gravação ----------
CREATE OR REPLACE FUNCTION seg.verificar_escrita(p_colecao text, p_id text, p_antes jsonb, p_depois jsonb)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_raiz text := split_part(p_colecao, '/', 1);
  c seg.colecoes%rowtype; v_eu text; v_ops text[] := '{}'; op text;
  k text; a jsonb; b jsonb; va jsonb; vb jsonb; ea boolean; eb boolean;
  v_op text; v_mudou_item boolean := false; m_a text; m_b text;
begin
  if not seg.liberado() then
    raise exception 'sessão encerrada ou inválida' using errcode = '28000';
  end if;
  if seg.eh_admin() then return; end if;
  select * into c from seg.colecoes where raiz = v_raiz;
  if not found then raise exception 'sem permissão' using errcode = '42501'; end if;
  v_eu := seg.meu_uid_app();

  if c.tipo = 'proprio' then
    if v_raiz = 'ws' and p_colecao = 'ws' and p_id = v_eu then return; end if;
    if v_raiz = 'ccAuditoria' and split_part(p_colecao, '/', 2) = v_eu and p_depois is not null then return; end if;
    -- V68: as próprias preferências (tema de cores etc.), só gravar, só o próprio documento
    if v_raiz = 'data' and v_eu is not null and p_colecao = 'data/users/' || v_eu and p_id = 'prefs' and p_depois is not null then return; end if;
    raise exception 'sem permissão' using errcode = '42501';
  end if;

  if c.tipo = 'log' then
    if p_depois is null then raise exception 'sem permissão' using errcode = '42501'; end if;
    if p_antes is not null then
      if (p_antes - 'items') is distinct from (p_depois - 'items') then
        raise exception 'sem permissão' using errcode = '42501';
      end if;
      for k in select jsonb_object_keys(coalesce(p_antes->'items', '{}'::jsonb)) loop
        va := p_antes->'items'->k;
        if va is not null and va <> 'null'::jsonb and (p_depois->'items'->k) is distinct from va then
          raise exception 'sem permissão' using errcode = '42501';
        end if;
      end loop;
    end if;
    return;
  end if;

  -- V281: vendedor só cria e altera venda ou orçamento no próprio nome (antes e depois)
  if v_raiz in ('vendas', 'orcamentos') and seg.vendedor_restrito() then
    if v_raiz = 'orcamentos' then
      if (p_antes is not null and not seg.venda_minha(v_raiz, p_antes)) or (p_depois is not null and not seg.venda_minha(v_raiz, p_depois)) then
        raise exception 'sem permissão: orçamento de outro vendedor' using errcode = '42501';
      end if;
    else
      a := case when jsonb_typeof(p_antes->'items') = 'object' then p_antes->'items' else '{}'::jsonb end;
      b := case when jsonb_typeof(p_depois->'items') = 'object' then p_depois->'items' else '{}'::jsonb end;
      for k in select jsonb_object_keys(a) union select jsonb_object_keys(b) loop
        va := nullif(a->k, 'null'::jsonb); vb := nullif(b->k, 'null'::jsonb);
        continue when va is not distinct from vb;
        if (va is not null and not seg.venda_minha(v_raiz, va)) or (vb is not null and not seg.venda_minha(v_raiz, vb)) then
          raise exception 'sem permissão: venda de outro vendedor' using errcode = '42501';
        end if;
      end loop;
    end if;
  end if;

  if c.agrupada then
    a := coalesce(p_antes->'items', '{}'::jsonb);
    b := coalesce(p_depois->'items', '{}'::jsonb);
    for k in select jsonb_object_keys(a) union select jsonb_object_keys(b) loop
      va := a->k; vb := b->k;
      ea := va is not null and va <> 'null'::jsonb;
      eb := vb is not null and vb <> 'null'::jsonb;
      v_op := null;
      if not ea and eb then v_op := 'criar';
      elsif ea and not eb then v_op := 'excluir';
      elsif ea and eb and va <> vb then v_op := 'editar';
      end if;
      continue when v_op is null;
      v_mudou_item := true;
      continue when seg.pode(c.modulo, v_op);
      -- V355 (29/12/2026): a despesa com combustível que mora no Financeiro, para quem cuida de tudo no Combustível
      -- ("Tudo" em Despesas de entrega > Configurações); antes e depois ela tem que ser do Combustível
      continue when v_raiz = 'fin' and (not ea or seg.fin_comb(va)) and (not eb or seg.fin_comb(vb))
                    and seg.pode('compras', v_op) and seg.comb_total();
      -- 16/11/2026: item que é de um setor (terceiro, responsável do setor, compromisso lançado
      -- pelo setor) pode ser gravado com a permissão desse setor; antes e depois do mesmo setor
      m_a := case when ea then seg.escrita_item(v_raiz, va) end;
      m_b := case when eb then seg.escrita_item(v_raiz, vb) end;
      if (ea and m_a is null) or (eb and m_b is null) or (ea and eb and m_a is distinct from m_b)
         or not seg.pode(coalesce(m_b, m_a), v_op) then
        v_ops := v_ops || v_op;
      end if;
    end loop;
    if p_antes is not null and p_depois is not null
       and (p_antes - 'items') is distinct from (p_depois - 'items') then
      v_ops := v_ops || 'editar'::text;
    end if;
    if p_antes is null and not v_mudou_item then v_ops := v_ops || 'criar'::text; end if;
    if p_depois is null then v_ops := v_ops || 'excluir'::text; end if;
  else
    if p_antes is null then v_ops := array['criar'];
    elsif p_depois is null then v_ops := array['excluir'];
    elsif p_antes is distinct from p_depois then v_ops := array['editar'];
    end if;
    -- V176: registro de coleção não agrupada que é de outro setor (produto do Combustível criado pelo item mestre do
    -- Almoxarifado): a mesma regra do item das agrupadas, só quando o módulo da coleção não basta; antes e depois
    -- do mesmo setor
    if cardinality(v_ops) = 1 and not seg.pode(c.modulo, v_ops[1]) then
      m_a := case when p_antes is not null then seg.escrita_item(v_raiz, p_antes) end;
      m_b := case when p_depois is not null then seg.escrita_item(v_raiz, p_depois) end;
      if not ((p_antes is not null and m_a is null) or (p_depois is not null and m_b is null)
              or (p_antes is not null and p_depois is not null and m_a is distinct from m_b))
         and seg.pode(coalesce(m_b, m_a), v_ops[1]) then
        return;
      end if;
    end if;
  end if;

  foreach op in array coalesce((select array_agg(distinct x) from unnest(v_ops) x), '{}'::text[]) loop
    if op is not null and not seg.pode(c.modulo, op) then
      raise exception 'sem permissão para % em %', op, c.modulo using errcode = '42501';
    end if;
  end loop;
end $function$;

-- ---------- 4. configurações das Despesas de entrega ----------
CREATE OR REPLACE FUNCTION seg.desp_proteger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_raiz text; v_priv boolean; v_esc text; v_eu text; v_cfg jsonb; v_pode boolean;
  a jsonb; b jsonb; k text; va jsonb; vb jsonb; n bigint; v_tipo text; v_num text; v_dono boolean;
begin
  if tg_op = 'DELETE' then v_raiz := split_part(old.colecao, '/', 1); else v_raiz := split_part(new.colecao, '/', 1); end if;
  v_priv := auth.uid() is null
         or coalesce(current_setting('jb.desp_rpc', true), '') = 'on'
         or exists (select 1 from seg.perfis p where p.user_id = auth.uid() and p.admin and p.ativo);

  if v_raiz = 'despEntCad' then
    if tg_op = 'DELETE' then
      if not v_priv then raise exception 'Cadastro das Despesas de Entrega não é apagado: marque como inativo.' using errcode = '42501'; end if;
      return old;
    end if;
    if not v_priv then
      if new.id = 'cfg' then
        -- V355 (29/12/2026): quem está com "Tudo" muda a classificação e as regras; quem corrige continua só com o administrador
        if tg_op = 'UPDATE' and seg.comb_total() and seg.pode('compras', 'editar')
           and (old.dados - array['mapa', 'catAdiant', 'regras', 'alteradoEm', 'alteradoPor'])
               is not distinct from (new.dados - array['mapa', 'catAdiant', 'regras', 'alteradoEm', 'alteradoPor']) then
          return new;
        end if;
        raise exception 'Só o administrador muda as configurações das Despesas de Entrega.' using errcode = '42501';
      end if;
      if (case when tg_op = 'UPDATE' then old.dados->'userId' end) is distinct from (new.dados->'userId')
         or (case when tg_op = 'UPDATE' then old.dados->'acesso' end) is distinct from (new.dados->'acesso') then
        raise exception 'Só o administrador liga ou tira o login do motorista.' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not v_priv then raise exception 'Lançamentos e viagens das Despesas de Entrega não são apagados.' using errcode = '42501'; end if;
    return old;
  end if;
  b := new.dados->'items';
  if b is null or jsonb_typeof(b) <> 'object' then return new; end if;
  a := case when tg_op = 'UPDATE' then old.dados->'items' end;
  if a is null or jsonb_typeof(a) <> 'object' then a := '{}'::jsonb; end if;

  if not v_priv then
    v_eu := seg.meu_uid_app();
    select d.dados into v_cfg from public.docs d where d.colecao = 'despEntCad' and d.id = 'cfg';
    v_esc := seg.desp_escopo(v_cfg, v_eu);
    for k in select jsonb_object_keys(a) union select jsonb_object_keys(b) loop
      va := a->k; vb := b->k;
      continue when va is not distinct from vb;
      if jsonb_typeof(va) = 'object' and jsonb_typeof(vb) is distinct from 'object' then
        if not exists (select 1 from public.docs d where d.colecao = 'despEnt' and d.id <> new.id and jsonb_typeof(d.dados->'items'->k) = 'object') then
          raise exception 'Lançamentos e viagens das Despesas de Entrega não são apagados: use Cancelar.' using errcode = '42501';
        end if;
        continue;
      end if;
      continue when jsonb_typeof(vb) is distinct from 'object';
      if coalesce(vb->>'tipo', '') = 'desp' then
        -- V353: o que já existe em outro mês (a data mudou) é comparado com o que era lá
        if jsonb_typeof(va) is distinct from 'object' then
          select d.dados->'items'->k into va from public.docs d
           where d.colecao = 'despEnt' and d.id <> new.id and jsonb_typeof(d.dados->'items'->k) = 'object' limit 1;
        end if;
        if jsonb_typeof(va) = 'object' and ((va->'criadoPor') is distinct from (vb->'criadoPor') or (va->'origemLanc') is distinct from (vb->'origemLanc')) then
          raise exception 'Quem lançou a despesa não muda.' using errcode = '42501';
        end if;
        -- V353: não há mais aprovação. O escritório lança direto, e quem lançou corrige e cancela o próprio lançamento
        v_dono := v_eu is not null and coalesce(vb->>'origemLanc', '') = 'escritorio' and coalesce(vb->>'criadoPor', '') = v_eu;
        v_pode := v_dono or (seg.desp_pode(v_esc, coalesce(va->>'tipoDesp', vb->>'tipoDesp')) and seg.desp_pode(v_esc, vb->>'tipoDesp'));
        if not v_pode then
          if coalesce(vb->>'st', '') is distinct from coalesce(va->>'st', '')
             and (coalesce(vb->>'st', '') in ('aprovado', 'rejeitado', 'correcao', 'cancelado')
                  or coalesce(va->>'st', '') in ('aprovado', 'rejeitado', 'cancelado')) then
            raise exception '%', case
              when v_esc is null then 'Esta despesa foi lançada por outra pessoa: só quem lançou ou quem cuida das despesas de entrega muda.'
              when v_esc = 'comb' then 'Você cuida só de combustível e Arla 32: as outras despesas ficam com o financeiro.'
              else 'Combustível e Arla 32 ficam com o responsável do combustível.' end
              using errcode = '42501';
          end if;
          if coalesce(va->>'st', '') = 'aprovado' and (
               (va->'valor') is distinct from (vb->'valor') or (va->'tipoDesp') is distinct from (vb->'tipoDesp')
            or (va->'data') is distinct from (vb->'data') or (va->'motoristaId') is distinct from (vb->'motoristaId')
            or (va->'veiculoId') is distinct from (vb->'veiculoId') or (va->'viagemId') is distinct from (vb->'viagemId')) then
            raise exception 'Esta despesa foi lançada por outra pessoa: só quem lançou ou quem cuida das despesas de entrega corrige.' using errcode = '42501';
          end if;
        end if;
      end if;
      if coalesce(vb->>'tipo', '') = 'viagem' and v_esc is distinct from 'tudo' and v_esc is distinct from 'geral'
         and ((va->'adiant') is distinct from (vb->'adiant') or (va->'acerto') is distinct from (vb->'acerto')) then
        raise exception 'Só o financeiro das despesas de entrega registra o adiantamento e o acerto da viagem.' using errcode = '42501';
      end if;
    end loop;
  end if;

  if exists (select 1 from jsonb_each(b) e where jsonb_typeof(e.value) = 'object' and e.value->>'tipo' in ('desp', 'viagem')
             and jsonb_typeof(a->e.key) is distinct from 'object') then
    perform pg_advisory_xact_lock(hashtext('jb-desp-numero'));
    for k in select e.key from jsonb_each(b) e
              where jsonb_typeof(e.value) = 'object' and e.value->>'tipo' in ('desp', 'viagem')
                and jsonb_typeof(a->e.key) is distinct from 'object' order by e.key loop
      v_tipo := b->k->>'tipo'; v_num := coalesce(b->k->>'numero', '');
      continue when exists (select 1 from public.docs d where d.colecao = 'despEnt' and d.id <> new.id
                              and (d.dados->'items'->k->>'numero') = v_num and v_num <> '');
      if v_num ~ '^[0-9]{1,9}$' and not exists (
           select 1 from public.docs d, jsonb_each(d.dados->'items') e
            where d.colecao = 'despEnt' and d.id <> new.id and jsonb_typeof(d.dados->'items') = 'object'
              and jsonb_typeof(e.value) = 'object' and e.value->>'tipo' = v_tipo and e.value->>'numero' = v_num and e.key <> k)
         and not exists (select 1 from jsonb_each(b) e where e.key <> k and jsonb_typeof(e.value) = 'object'
              and e.value->>'tipo' = v_tipo and e.value->>'numero' = v_num) then
        continue;
      end if;
      select coalesce(max(x.num), 0) + 1 into n from (
        select (e.value->>'numero')::bigint num from public.docs d, jsonb_each(d.dados->'items') e
         where d.colecao = 'despEnt' and d.id <> new.id and jsonb_typeof(d.dados->'items') = 'object'
           and jsonb_typeof(e.value) = 'object' and e.value->>'tipo' = v_tipo and coalesce(e.value->>'numero', '') ~ '^[0-9]{1,9}$'
        union all
        select (e.value->>'numero')::bigint from jsonb_each(b) e
         where e.key <> k and jsonb_typeof(e.value) = 'object' and e.value->>'tipo' = v_tipo and coalesce(e.value->>'numero', '') ~ '^[0-9]{1,9}$'
      ) x;
      b := jsonb_set(b, array[k, 'numero'], to_jsonb(n));
    end loop;
    new.dados := jsonb_set(new.dados, '{items}', b);
  end if;
  return new;
end $function$;
