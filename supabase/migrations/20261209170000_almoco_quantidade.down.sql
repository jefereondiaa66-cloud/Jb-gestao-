-- Reversão de 20261209170000_almoco_quantidade.sql: o gatilho seg.almoco_proteger volta a ser o da V162 (20261125120000), sem quantidade.
-- Nenhum lançamento é apagado. Os que já tiverem "qtd" continuam guardados com o valor total (quantidade × valor de uma refeição),
-- que é o que a folha desconta; a V162 só deixa de enxergar a "qtd" e, se alguém mudar aquele lançamento, ela a descarta
-- (o valor do SIM que já existia continua o mesmo). A tela precisa voltar à versão anterior junto.

create or replace function seg.almoco_proteger()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  a jsonb; b jsonb; k text; va jsonb; vb jsonb; ea boolean; eb boolean; v_mudou text[] := '{}';
  v_uid text; v_agora text; v_hoje date; v_dia date; v_meses text[] := '{}'; v_m text; v_sit text;
  v_sim jsonb; v_sim_ant jsonb; v_valor numeric; v_hist jsonb; v_ref text; v_pre text; v_nome text;
begin
  -- manutenção pelo próprio banco (sem usuário na sessão): sem regra
  if auth.uid() is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    if jsonb_typeof(old.dados->'items') = 'object'
       and exists (select 1 from jsonb_each(old.dados->'items') e where jsonb_typeof(e.value) = 'object') then
      raise exception 'Lançamento de refeição não se apaga: para corrigir, marque SIM ou NÃO.' using errcode = 'JB409';
    end if;
    return old;
  end if;

  a := case when tg_op = 'UPDATE' then old.dados->'items' end;
  if jsonb_typeof(a) is distinct from 'object' then a := '{}'::jsonb; end if;
  b := coalesce(new.dados->'items', '{}'::jsonb);
  if jsonb_typeof(b) <> 'object' then
    raise exception 'dados inválidos' using errcode = '22023';
  end if;

  -- 1ª passada: o que mudou e de que meses; lançamento que já existe não some
  for k in select jsonb_object_keys(a) union select jsonb_object_keys(b) loop
    va := a->k; vb := b->k;
    ea := coalesce(jsonb_typeof(va) = 'object', false); eb := coalesce(jsonb_typeof(vb) = 'object', false);
    continue when not ea and not eb;
    continue when ea and eb and va = vb;
    if not eb then
      raise exception 'Lançamento de refeição não se apaga: para corrigir, marque SIM ou NÃO.' using errcode = 'JB409';
    end if;
    v_mudou := v_mudou || k;
    if ea then v_meses := v_meses || left(va->>'data', 7); end if;
    v_meses := v_meses || left(vb->>'data', 7);
  end loop;
  if cardinality(v_mudou) = 0 then return new; end if;

  -- folha do mês fechada (ou paga) no Setor Pessoal: as refeições desse mês não mudam
  for v_m in select distinct x from unnest(v_meses) x where x is not null loop
    select d.dados->>'situacao' into v_sit from public.docs d where d.colecao = 'folhas' and d.id = v_m;
    if found and coalesce(v_sit, 'Aberta') <> 'Aberta' then
      raise exception 'A folha de %/% já foi fechada no Setor Pessoal. As refeições desse mês não mudam mais: para corrigir, o Pessoal precisa reabrir a folha.',
        substr(v_m, 6, 2), left(v_m, 4) using errcode = 'JB423';
    end if;
  end loop;

  -- 2ª passada: confere cada lançamento que mudou e grava quem marcou, a hora e o valor da refeição no dia
  v_uid := coalesce(seg.meu_uid_app(), auth.uid()::text);
  v_agora := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_hoje := (now() at time zone 'America/Fortaleza')::date;
  foreach k in array v_mudou loop
    va := a->k; vb := b->k; ea := coalesce(jsonb_typeof(va) = 'object', false);
    v_dia := seg.data_ou_nulo(vb->>'data');
    if v_dia is null or v_dia < date '2020-01-01' or v_dia > v_hoje + 1 then
      raise exception 'Dia da refeição inválido.' using errcode = '22023';
    end if;
    -- a refeição: a do lançamento (sem "ref" é almoço); o código começa com cf-, al- ou jt-
    v_ref := seg.almoco_ref(vb->>'ref');
    if v_ref is null or jsonb_typeof(coalesce(vb->'ref', 'null'::jsonb)) not in ('string', 'null') then
      raise exception 'Refeição inválida: use café, almoço ou janta.' using errcode = '22023';
    end if;
    v_pre := case v_ref when 'cafe' then 'cf' when 'janta' then 'jt' else 'al' end;
    v_nome := case v_ref when 'cafe' then 'do café' when 'janta' then 'da janta' else 'do almoço' end;
    if k <> v_pre || '-' || (vb->>'data') || '-' || coalesce(vb->>'funcionarioId', '')
       or (new.id ~ '^[0-9]{4}-[0-9]{2}' and left(new.id, 7) <> left(vb->>'data', 7)) then
      raise exception 'dados inválidos' using errcode = '22023';
    end if;
    if ea and ((va->>'funcionarioId') is distinct from (vb->>'funcionarioId') or (va->>'data') is distinct from (vb->>'data')
               or seg.almoco_ref(va->>'ref') is distinct from v_ref) then
      raise exception 'O lançamento da refeição não muda de pessoa, de dia nem de refeição.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.docs f where f.colecao = 'funcionarios' and f.id = vb->>'funcionarioId') then
      raise exception 'Funcionário não encontrado no Setor Pessoal.' using errcode = '22023';
    end if;

    v_sim := case when vb->'sim' in ('true'::jsonb, 'false'::jsonb) then vb->'sim' else 'null'::jsonb end;
    v_sim_ant := case when not ea then null
                      when va->'sim' in ('true'::jsonb, 'false'::jsonb) then va->'sim' else 'null'::jsonb end;
    if v_sim = 'true'::jsonb then
      if v_sim_ant = 'true'::jsonb and jsonb_typeof(va->'valor') = 'number' then
        v_valor := (va->>'valor')::numeric;            -- o SIM que já existia guarda o valor de quando foi marcado
      else
        v_valor := seg.almoco_preco(v_dia, v_ref);    -- SIM novo: o valor daquela refeição em vigor naquele dia
        if v_valor is null then
          raise exception 'O valor % ainda não foi definido para %. Peça ao Setor Pessoal para definir o valor.',
            v_nome, to_char(v_dia, 'DD/MM/YYYY') using errcode = 'JB422';
        end if;
      end if;
    else
      v_valor := 0;
    end if;
    v_hist := case when ea and jsonb_typeof(va->'hist') = 'array' then va->'hist' else '[]'::jsonb end;
    if not ea or v_sim_ant is distinct from v_sim then
      v_hist := v_hist || jsonb_build_array(jsonb_build_array(
        case when v_sim = 'true'::jsonb then '1'::jsonb when v_sim = 'false'::jsonb then '0'::jsonb else 'null'::jsonb end,
        v_uid, v_agora));
    end if;
    b := jsonb_set(b, array[k], jsonb_build_object('id', k, 'funcionarioId', vb->'funcionarioId', 'data', vb->'data',
      'ref', v_ref, 'sim', v_sim, 'valor', trim_scale(round(v_valor, 2)), 'hist', v_hist));
  end loop;

  new.dados := jsonb_set(new.dados, '{items}', b);
  return new;
end $function$;
