-- =====================================================================================================
-- V190 · Despesas de Entrega: quem confere o quê (combustível x demais despesas) — regra no BANCO
-- 06/12/2026 · pedido do Jeferson: "o responsável do setor só verifica combustível; o financeiro verifica o que
-- não é combustível e vê todas as despesas".
--
-- Como fica (configuração em despEntCad/cfg, campo "confere": { <uid_app>: "comb" | "geral" | "tudo" }):
--   comb  = confere só combustível e Arla 32
--   geral = confere as demais despesas (alimentação, pedágio, hospedagem, manutenção, óleo, outros) e cuida
--           do adiantamento e do acerto das viagens
--   tudo  = confere tudo
--   O administrador ativo continua podendo tudo. A lista antiga "aprovadores" continua valendo como "tudo"
--   para quem não está em "confere" (nenhum dado antigo muda).
--
-- Só ACRESCENTA duas funções e SUBSTITUI seg.desp_proteger (o gatilho passa a olhar o tipo da despesa).
-- Nada é apagado, convertido ou regravado.
-- Reversão: 20261206210000_desp_entrega_confere_por_tipo.down.sql (volta o gatilho como estava e tira as funções).
-- Antes de aplicar: select seg.fazer_copia();
-- =====================================================================================================

-- escopo de quem está logado, a partir da configuração: 'comb', 'geral', 'tudo' ou nulo (não confere)
create or replace function seg.desp_escopo(p_cfg jsonb, p_eu text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_eu is null then null
    when jsonb_typeof(p_cfg->'confere'->p_eu) = 'string' and (p_cfg->'confere'->>p_eu) in ('comb', 'geral', 'tudo')
      then p_cfg->'confere'->>p_eu
    when jsonb_typeof(p_cfg->'aprovadores') = 'array' and (p_cfg->'aprovadores') ? p_eu then 'tudo'
    else null end
$$;

-- o escopo cobre este tipo de despesa? (combustível e Arla 32 são "combustível"; o resto é "geral")
create or replace function seg.desp_pode(p_escopo text, p_tipo text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_escopo
    when 'tudo' then true
    when 'comb' then coalesce(p_tipo, '') in ('combustivel', 'arla')
    when 'geral' then coalesce(p_tipo, '') not in ('combustivel', 'arla')
    else false end
$$;

create or replace function seg.desp_proteger()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_raiz text; v_priv boolean; v_esc text; v_eu text; v_cfg jsonb; v_pode boolean;
  a jsonb; b jsonb; k text; va jsonb; vb jsonb; n bigint; v_tipo text; v_num text;
begin
  if tg_op = 'DELETE' then v_raiz := split_part(old.colecao, '/', 1); else v_raiz := split_part(new.colecao, '/', 1); end if;
  -- quem grava sem restrição: o sistema (sem login), um administrador ativo, ou as funções do motorista (já conferidas)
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
        -- sair de um documento para outro (mudou o mês) é permitido; sumir de vez, não
        if not exists (select 1 from public.docs d where d.colecao = 'despEnt' and d.id <> new.id and jsonb_typeof(d.dados->'items'->k) = 'object') then
          raise exception 'Lançamentos e viagens das Despesas de Entrega não são apagados: use Cancelar.' using errcode = '42501';
        end if;
        continue;
      end if;
      continue when jsonb_typeof(vb) is distinct from 'object';
      if coalesce(vb->>'tipo', '') = 'desp' then
        -- a pessoa confere este tipo de despesa (o de antes e o de depois)? o administrador já passou por v_priv
        v_pode := seg.desp_pode(v_esc, coalesce(va->>'tipoDesp', vb->>'tipoDesp')) and seg.desp_pode(v_esc, vb->>'tipoDesp');
        if not v_pode then
          if coalesce(vb->>'st', '') is distinct from coalesce(va->>'st', '')
             and (coalesce(vb->>'st', '') in ('aprovado', 'rejeitado', 'correcao', 'cancelado')
                  or coalesce(va->>'st', '') in ('aprovado', 'rejeitado', 'cancelado')) then
            raise exception '%', case
              when v_esc is null then 'Só quem aprova as despesas de entrega pode aprovar, rejeitar, pedir correção ou cancelar.'
              when v_esc = 'comb' then 'Você confere só combustível e Arla 32: as outras despesas são conferidas pelo financeiro.'
              else 'Combustível e Arla 32 são conferidos pelo responsável do combustível.' end
              using errcode = '42501';
          end if;
          if coalesce(va->>'st', '') = 'aprovado' and (
               (va->'valor') is distinct from (vb->'valor') or (va->'tipoDesp') is distinct from (vb->'tipoDesp')
            or (va->'data') is distinct from (vb->'data') or (va->'motoristaId') is distinct from (vb->'motoristaId')
            or (va->'veiculoId') is distinct from (vb->'veiculoId') or (va->'viagemId') is distinct from (vb->'viagemId')) then
            raise exception 'Lançamento aprovado só é corrigido por quem aprova (fica guardado o antes e o depois).' using errcode = '42501';
          end if;
        end if;
      end if;
      -- adiantamento e acerto da viagem: financeiro (geral) ou quem confere tudo
      if coalesce(vb->>'tipo', '') = 'viagem' and v_esc is distinct from 'tudo' and v_esc is distinct from 'geral'
         and ((va->'adiant') is distinct from (vb->'adiant') or (va->'acerto') is distinct from (vb->'acerto')) then
        raise exception 'Só quem aprova as despesas de entrega registra o adiantamento e o acerto da viagem.' using errcode = '42501';
      end if;
    end loop;
  end if;

  -- número único: o que veio é mantido se ninguém usa; senão, o próximo livre (como os compromissos do Financeiro)
  if exists (select 1 from jsonb_each(b) e where jsonb_typeof(e.value) = 'object' and e.value->>'tipo' in ('desp', 'viagem')
             and jsonb_typeof(a->e.key) is distinct from 'object') then
    perform pg_advisory_xact_lock(hashtext('jb-desp-numero'));
    for k in select e.key from jsonb_each(b) e
              where jsonb_typeof(e.value) = 'object' and e.value->>'tipo' in ('desp', 'viagem')
                and jsonb_typeof(a->e.key) is distinct from 'object' order by e.key loop
      v_tipo := b->k->>'tipo'; v_num := coalesce(b->k->>'numero', '');
      -- o mesmo registro que só trocou de documento (mudou o mês) mantém o número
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
