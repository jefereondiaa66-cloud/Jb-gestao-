-- 09/12/2026 (pedido do Jeferson): quantidade de refeições por pessoa no dia. "Teve um funcionário que pegou 2 jantas, então
-- seria o valor de R$ 30": ao marcar SIM, a Cozinha informa quantas refeições a pessoa pegou e o valor vira quantidade × valor de
-- UMA refeição no dia.
--
-- Só muda o gatilho seg.almoco_proteger (create or replace; o gatilho em si continua ligado igual):
--  · o lançamento ganha "qtd" (inteiro de 1 a 10) quando é SIM; sem "qtd" vale 1, então todos os lançamentos já salvos continuam
--    valendo exatamente o que valiam (nenhum registro é alterado por esta migração);
--  · SIM novo: valor = valor da refeição no dia × qtd; SIM que já existia e só muda a quantidade: o valor de UMA refeição daquele
--    dia (o de quando foi marcada) é mantido e multiplicado pela nova quantidade; NÃO zera o valor e tira a "qtd";
--  · o histórico do lançamento guarda a quantidade como 4º item do SIM e registra também a troca só de quantidade;
--  · "qtd" fora de 1 a 10, decimal ou que não é número é recusada com mensagem em português;
--  · o resto é igual: folha fechada trava o mês, nada se apaga, o banco grava quem marcou, a hora e o valor.
-- Sem usuário na sessão (manutenção pelo próprio banco, cópia de segurança) o gatilho continua sem agir.
-- Reverter: 20261209170000_almoco_quantidade.down.sql.

create or replace function seg.almoco_proteger()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  a jsonb; b jsonb; k text; va jsonb; vb jsonb; ea boolean; eb boolean; v_mudou text[] := '{}';
  v_uid text; v_agora text; v_hoje date; v_dia date; v_meses text[] := '{}'; v_m text; v_sit text;
  v_sim jsonb; v_sim_ant jsonb; v_valor numeric; v_hist jsonb; v_ref text; v_pre text; v_nome text;
  v_qtd int; v_qtd_ant int; v_un numeric; v_n numeric;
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
    -- quantidade que o SIM anterior tinha (sem "qtd" é 1)
    v_qtd_ant := case when v_sim_ant is distinct from 'true'::jsonb then null
                      when jsonb_typeof(va->'qtd') = 'number' then greatest(1, least(10, round((va->>'qtd')::numeric)::int))
                      else 1 end;
    v_qtd := null;
    if v_sim = 'true'::jsonb then
      -- quantidade de refeições que a pessoa pegou: inteiro de 1 a 10. Sem "qtd": a que já tinha (ou 1)
      if vb->'qtd' is null or jsonb_typeof(vb->'qtd') = 'null' then
        v_qtd := coalesce(v_qtd_ant, 1);
      else
        v_n := case when jsonb_typeof(vb->'qtd') = 'number' then (vb->>'qtd')::numeric end;
        if v_n is null or v_n <> trunc(v_n) or v_n < 1 or v_n > 10 then
          raise exception 'A quantidade de refeições deve ser um número inteiro de 1 a 10.' using errcode = '22023';
        end if;
        v_qtd := v_n::int;
      end if;
      if v_sim_ant = 'true'::jsonb and jsonb_typeof(va->'valor') = 'number' then
        -- o SIM que já existia guarda o valor de UMA refeição do dia em que foi marcado: mudar a quantidade só multiplica
        v_valor := round((va->>'valor')::numeric / v_qtd_ant * v_qtd, 2);
      else
        v_un := seg.almoco_preco(v_dia, v_ref);       -- SIM novo: o valor daquela refeição em vigor naquele dia
        if v_un is null then
          raise exception 'O valor % ainda não foi definido para %. Peça ao Setor Pessoal para definir o valor.',
            v_nome, to_char(v_dia, 'DD/MM/YYYY') using errcode = 'JB422';
        end if;
        v_valor := v_un * v_qtd;
      end if;
    else
      v_valor := 0;
    end if;
    v_hist := case when ea and jsonb_typeof(va->'hist') = 'array' then va->'hist' else '[]'::jsonb end;
    -- o histórico guarda cada troca de SIM e NÃO e, no SIM, a quantidade (4º item); mudar só a quantidade também fica registrado
    if not ea or v_sim_ant is distinct from v_sim or (v_sim = 'true'::jsonb and v_qtd is distinct from v_qtd_ant) then
      v_hist := v_hist || jsonb_build_array(jsonb_build_array(
        case when v_sim = 'true'::jsonb then '1'::jsonb when v_sim = 'false'::jsonb then '0'::jsonb else 'null'::jsonb end,
        v_uid, v_agora)
        || case when v_sim = 'true'::jsonb then jsonb_build_array(v_qtd) else '[]'::jsonb end);
    end if;
    b := jsonb_set(b, array[k], jsonb_build_object('id', k, 'funcionarioId', vb->'funcionarioId', 'data', vb->'data',
      'ref', v_ref, 'sim', v_sim, 'valor', trim_scale(round(v_valor, 2)), 'hist', v_hist)
      || case when v_sim = 'true'::jsonb then jsonb_build_object('qtd', v_qtd) else '{}'::jsonb end);
  end loop;

  new.dados := jsonb_set(new.dados, '{items}', b);
  return new;
end $function$;
