-- Reversão de 20261229010000_desp_sem_aprovacao.sql: volta as seis funções como estavam (com a conferência) e tira
-- as funções novas. Não apaga nem altera nenhum dado: o que já foi lançado continua valendo.
CREATE OR REPLACE FUNCTION seg.desp_validar(m jsonb, p jsonb, p_cfg jsonb, p_atual jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tipo text := coalesce(p->>'tipoDesp', ''); v_valor numeric; v_data date; v_hoje date := seg.desp_agora()::date;
  v_hora text := coalesce(p->>'hora', ''); v_veic text := nullif(p->>'veiculoId', ''); v_viag text := nullif(p->>'viagemId', '');
  v_veics jsonb := case when jsonb_typeof(m->'veiculos') = 'array' then m->'veiculos' else '[]'::jsonb end;
  v_dias int; v_trip jsonb; v_just text := left(btrim(coalesce(p->>'justificativa', '')), 300); v_foto jsonb := p->'foto';
  v_forma text := coalesce(p->>'forma', ''); v_orig text := coalesce(p->>'origem', ''); v_lit numeric; v_km numeric; v_mapa jsonb;
begin
  if v_tipo not in ('combustivel', 'arla', 'alimentacao', 'pedagio', 'hospedagem', 'manutencao', 'oleo', 'outros') then
    raise exception 'Escolha o tipo da despesa.' using errcode = '22023';
  end if;
  begin v_valor := round((p->>'valor')::numeric, 2); exception when others then v_valor := null; end;
  if v_valor is null or v_valor <= 0 then raise exception 'Informe o valor da despesa (maior que zero).' using errcode = '22023'; end if;
  if v_valor > 50000 then raise exception 'Valor alto demais para uma despesa de viagem. Confira o número.' using errcode = '22023'; end if;

  if seg.desp_regra(p_cfg, 'ajustarData', true) then
    begin v_data := (p->>'data')::date; exception when others then v_data := null; end;
    v_data := coalesce(v_data, v_hoje);
    v_dias := least(greatest(coalesce(case when jsonb_typeof(p_cfg->'regras'->'diasAtras') = 'number' then (p_cfg->'regras'->>'diasAtras')::int end, 7), 0), 60);
    if v_data > v_hoje then raise exception 'A data da despesa não pode ser depois de hoje.' using errcode = '22023'; end if;
    if v_data < v_hoje - v_dias and (p_atual is null or (p_atual->>'data') is distinct from v_data::text) then
      raise exception 'A data passa do limite de % dia(s) para trás. Fale com o escritório.', v_dias using errcode = '22023';
    end if;
    if v_hora !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then v_hora := to_char(seg.desp_agora(), 'HH24:MI'); end if;
  elsif p_atual is not null then
    v_data := (p_atual->>'data')::date; v_hora := coalesce(p_atual->>'hora', to_char(seg.desp_agora(), 'HH24:MI'));
  else
    v_data := v_hoje; v_hora := to_char(seg.desp_agora(), 'HH24:MI');
  end if;

  if v_veic is not null and not (v_veics ? v_veic) and (p_atual is null or (p_atual->>'veiculoId') is distinct from v_veic) then
    raise exception 'Este caminhão não está liberado para você. Fale com o escritório.' using errcode = '42501';
  end if;

  if v_viag is not null then
    select e.value into v_trip from public.docs d, jsonb_each(d.dados->'items') e
     where d.colecao = 'despEnt' and e.key = v_viag and jsonb_typeof(e.value) = 'object' limit 1;
    if v_trip is null or coalesce(v_trip->>'tipo', '') <> 'viagem' or (v_trip->>'motoristaId') is distinct from (m->>'id') then
      raise exception 'Viagem não encontrada para você.' using errcode = '22023';
    end if;
    if coalesce(v_trip->>'st', '') not in ('planejada', 'andamento') and (p_atual is null or (p_atual->>'viagemId') is distinct from v_viag) then
      raise exception 'Esta viagem já foi encerrada. Escolha outra ou lance sem viagem.' using errcode = '22023';
    end if;
    if v_veic is null then v_veic := nullif(v_trip->>'veiculoId', ''); end if;
    v_just := '';
  else
    if seg.desp_regra(p_cfg, 'exigirViagem', false) then raise exception 'Escolha a viagem desta despesa.' using errcode = '22023'; end if;
    if seg.desp_regra(p_cfg, 'avulsaJustificativa', true) and length(v_just) < 5 then
      raise exception 'Despesa sem viagem: escreva o motivo (pelo menos 5 letras).' using errcode = '22023';
    end if;
  end if;
  if v_veic is null and jsonb_array_length(v_veics) = 1 then v_veic := v_veics->>0; end if;
  if v_veic is null and jsonb_array_length(v_veics) > 1 then raise exception 'Escolha o caminhão.' using errcode = '22023'; end if;

  if jsonb_typeof(v_foto) = 'object' and coalesce(v_foto->>'id', '') <> '' then
    if (v_foto->>'id') !~ '^[0-9a-f]{32}$' then raise exception 'Foto inválida.' using errcode = '22023'; end if;
    if not (p_atual is not null and (p_atual->'foto'->>'id') is not distinct from (v_foto->>'id'))
       and not exists (select 1 from storage.objects o where o.bucket_id = 'anexos' and o.name = v_foto->>'id' and o.owner_id = auth.uid()::text) then
      raise exception 'A foto do comprovante não chegou ao servidor. Tente enviar de novo.' using errcode = '22023';
    end if;
    v_foto := jsonb_build_object('id', v_foto->>'id', 'nome', left(coalesce(nullif(v_foto->>'nome', ''), 'comprovante.jpg'), 80),
      'tipo', left(coalesce(nullif(v_foto->>'tipo', ''), 'image/jpeg'), 60),
      'tam', case when jsonb_typeof(v_foto->'tam') = 'number' then (v_foto->>'tam')::bigint else 0 end);
  else
    v_foto := null;
  end if;
  if v_foto is null and seg.desp_regra(p_cfg, 'fotoObrigatoria', false) then
    raise exception 'Tire a foto do comprovante (cupom, nota ou recibo).' using errcode = '22023';
  end if;

  if v_forma not in ('', 'Dinheiro', 'Cartão', 'PIX', 'Faturado', 'Outro') then v_forma := ''; end if;
  if v_orig not in ('', 'adiantamento', 'motorista', 'empresa') then v_orig := ''; end if;
  begin v_lit := round((p->>'litros')::numeric, 3); exception when others then v_lit := null; end;
  if v_lit is not null and (v_lit <= 0 or v_lit > 3000) then raise exception 'Confira os litros.' using errcode = '22023'; end if;
  begin v_km := round((p->>'km')::numeric, 0); exception when others then v_km := null; end;
  if v_km is not null and (v_km < 0 or v_km > 9999999) then raise exception 'Confira o km do painel.' using errcode = '22023'; end if;
  if v_tipo not in ('combustivel', 'arla') then v_lit := null; end if;

  v_mapa := seg.desp_mapa(v_tipo, p_cfg);
  return jsonb_strip_nulls(jsonb_build_object(
    'tipoDesp', v_tipo, 'valor', v_valor, 'data', v_data::text, 'hora', v_hora,
    'veiculoId', v_veic, 'viagemId', v_viag, 'avulsa', v_viag is null, 'justificativa', nullif(v_just, ''),
    'local', nullif(left(btrim(coalesce(p->>'local', '')), 120), ''),
    'descricao', nullif(left(btrim(coalesce(p->>'descricao', '')), 300), ''),
    'obs', nullif(left(btrim(coalesce(p->>'obs', '')), 500), ''),
    'forma', nullif(v_forma, ''), 'origem', nullif(v_orig, ''), 'litros', v_lit, 'km', v_km, 'foto', v_foto,
    'destino', coalesce(v_mapa->>'destino', 'gerais'), 'categoria', coalesce(v_mapa->>'categoria', '')));
end $function$;

CREATE OR REPLACE FUNCTION seg.desp_resumo(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_trip jsonb; v_veic jsonb; v_pago numeric := 0; v_fin jsonb; v_dec jsonb; v_fid text; v_fdata text; v_canc boolean := false;
begin
  if p is null then return null; end if;
  if coalesce(p->>'viagemId', '') <> '' then select i.item into v_trip from seg.desp_item(p->>'viagemId') i; end if;
  if coalesce(p->>'veiculoId', '') <> '' then select l.dados into v_veic from public.docs l where l.colecao = 'locais' and l.id = p->>'veiculoId'; end if;
  v_fid := coalesce(p->'fin'->>'id', '');
  if v_fid <> '' then
    v_fdata := coalesce(nullif(p->'fin'->>'data', ''), p->>'data', '');
    if v_fdata ~ '^\d{4}-\d{2}' then
      select d.dados->'items'->v_fid into v_fin from public.docs d
       where d.colecao = 'fin' and d.id = seg.desp_chave(v_fdata, v_fid) and jsonb_typeof(d.dados->'items'->v_fid) = 'object';
    end if;
    if v_fin is null then
      select e.value into v_fin from public.docs d, jsonb_each(d.dados->'items') e
       where d.colecao = 'fin' and e.key = v_fid and jsonb_typeof(e.value) = 'object' limit 1;
    end if;
    v_canc := v_fin is not null and (jsonb_typeof(v_fin->'cancelado') = 'object' or v_fin->'cancelado' = 'true'::jsonb);
    if v_fin is not null and not v_canc then
      select coalesce(sum((x->>'valor')::numeric), 0) into v_pago from jsonb_array_elements(coalesce(v_fin->'pagamentos', '[]'::jsonb)) x
       where jsonb_typeof(x->'valor') = 'number'
         and (x->'estornado' is null or jsonb_typeof(x->'estornado') = 'null' or x->'estornado' = 'false'::jsonb);
    end if;
  end if;
  select h into v_dec from jsonb_array_elements(coalesce(p->'hist', '[]'::jsonb)) h
   where h->>'acao' in ('rejeitou', 'pediu correção', 'aprovou') order by h->>'em' desc limit 1;
  return jsonb_strip_nulls(jsonb_build_object(
    'id', p->>'id', 'numero', p->'numero', 'data', p->>'data', 'hora', p->>'hora', 'tipoDesp', p->>'tipoDesp', 'valor', p->'valor',
    'litros', p->'litros', 'km', p->'km', 'st', p->>'st', 'local', p->>'local', 'descricao', p->>'descricao', 'obs', p->>'obs',
    'forma', p->>'forma', 'origem', p->>'origem', 'justificativa', p->>'justificativa', 'foto', p->'foto',
    'destino', p->>'destino', 'categoria', p->>'categoria',
    'viagemId', p->>'viagemId', 'viagemNumero', v_trip->'numero', 'viagemDestino', v_trip->>'destino',
    'veiculoId', p->>'veiculoId', 'veiculoNome', v_veic->>'nome', 'veiculoPlaca', v_veic->>'identificacao',
    'motivo', case when v_dec->>'acao' in ('rejeitou', 'pediu correção') then v_dec->>'motivo' end,
    'pedidoCorrecao', p->'pedidoCorrecao', 'criadoEm', p->>'criadoEm',
    'pago', case
      when coalesce(p->>'st', '') = 'aprovado' and coalesce(p->>'origem', '') = 'adiantamento' then 'adiantamento'
      when v_fin is null then null
      when v_canc then null
      when v_pago >= coalesce((v_fin->>'valor')::numeric, 0) - 0.004 then 'pago'
      when v_pago > 0 then 'parcial' else 'aberto' end,
    'noFinanceiro', v_fin is not null and not v_canc));
end $function$;

CREATE OR REPLACE FUNCTION seg.desp_proteger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_raiz text; v_priv boolean; v_esc text; v_eu text; v_cfg jsonb; v_pode boolean;
  a jsonb; b jsonb; k text; va jsonb; vb jsonb; n bigint; v_tipo text; v_num text;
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
      if coalesce(vb->>'tipo', '') = 'viagem' and v_esc is distinct from 'tudo' and v_esc is distinct from 'geral'
         and ((va->'adiant') is distinct from (vb->'adiant') or (va->'acerto') is distinct from (vb->'acerto')) then
        raise exception 'Só quem aprova as despesas de entrega registra o adiantamento e o acerto da viagem.' using errcode = '42501';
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

CREATE OR REPLACE FUNCTION public.jb_mot_lancar(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m jsonb; v_cfg jsonb; v_id text := coalesce(p->>'id', ''); v_ex jsonb; r jsonb; v_agora text;
begin
  m := seg.desp_eu_motorista();
  if v_id !~ '^de_[A-Za-z0-9]{10,40}$' then raise exception 'dados inválidos' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('jb-desp-lanc:' || v_id));
  select i.item into v_ex from seg.desp_item(v_id) i;
  if v_ex is not null then
    if (v_ex->>'motoristaId') is distinct from (m->>'id') then raise exception 'dados inválidos' using errcode = '22023'; end if;
    return seg.desp_resumo(v_ex) || jsonb_build_object('repetida', true);
  end if;
  v_cfg := seg.desp_config();
  v_agora := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  r := seg.desp_validar(m, p, v_cfg, null) || jsonb_build_object(
    'id', v_id, 'tipo', 'desp', 'motoristaId', m->>'id', 'st', 'aguardando', 'origemLanc', 'motorista',
    'criadoEm', v_agora, 'criadoPor', seg.meu_uid_app(), 'alteradoEm', v_agora, 'alteradoPor', seg.meu_uid_app(),
    'hist', jsonb_build_array(jsonb_build_object('em', v_agora, 'por', seg.meu_uid_app(), 'acao', 'registrou pelo celular')));
  perform seg.desp_gravar_item(v_id, r);
  select i.item into r from seg.desp_item(v_id) i;
  perform seg.tocar_sessao();
  return seg.desp_resumo(r) || jsonb_build_object('repetida', false);
end $function$;

CREATE OR REPLACE FUNCTION public.jb_mot_corrigir(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m jsonb; v_cfg jsonb; v_id text := coalesce(p->>'id', ''); v_at jsonb; v_novo jsonb; v_ant jsonb := '{}'::jsonb; k text; v_agora text;
begin
  m := seg.desp_eu_motorista();
  if v_id !~ '^de_[A-Za-z0-9]{10,40}$' then raise exception 'dados inválidos' using errcode = '22023'; end if;
  select i.item into v_at from seg.desp_item(v_id) i;
  if v_at is null or (v_at->>'motoristaId') is distinct from (m->>'id') then raise exception 'Lançamento não encontrado.' using errcode = '22023'; end if;
  if coalesce(v_at->>'st', '') not in ('aguardando', 'correcao') then
    raise exception 'Este lançamento já foi conferido pelo escritório. Use "Pedir correção".' using errcode = '42501';
  end if;
  v_cfg := seg.desp_config();
  v_novo := seg.desp_validar(m, coalesce(p->'campos', '{}'::jsonb), v_cfg, v_at);
  if (v_novo->>'tipoDesp') = (v_at->>'tipoDesp') then
    v_novo := v_novo || jsonb_build_object('destino', v_at->'destino', 'categoria', v_at->'categoria');
  end if;
  for k in select jsonb_object_keys(v_novo) union select unnest(array['viagemId','veiculoId','justificativa','local','descricao','obs','forma','origem','litros','km','foto']) loop
    if (v_at->k) is distinct from (v_novo->k) then v_ant := v_ant || jsonb_build_object(k, coalesce(v_at->k, 'null'::jsonb)); end if;
  end loop;
  if v_ant = '{}'::jsonb then return seg.desp_resumo(v_at) || jsonb_build_object('semMudanca', true); end if;
  v_agora := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_novo := (v_at - array['viagemId','veiculoId','justificativa','local','descricao','obs','forma','origem','litros','km','foto','avulsa'])
    || v_novo || jsonb_build_object('st', 'aguardando', 'alteradoEm', v_agora, 'alteradoPor', seg.meu_uid_app(),
       'hist', coalesce(v_at->'hist', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('em', v_agora, 'por', seg.meu_uid_app(),
         'acao', 'corrigiu pelo celular', 'antes', v_ant, 'motivo', nullif(left(btrim(coalesce(p->>'motivo', '')), 300), ''))));
  perform seg.desp_gravar_item(v_id, v_novo);
  select i.item into v_novo from seg.desp_item(v_id) i;
  perform seg.tocar_sessao();
  return seg.desp_resumo(v_novo);
end $function$;

CREATE OR REPLACE FUNCTION public.jb_mot_lista(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m jsonb; v_dias int; v_de date; v_desp jsonb; v_viag jsonb;
begin
  m := seg.desp_eu_motorista();
  v_dias := least(greatest(coalesce(case when jsonb_typeof(p->'dias') = 'number' then (p->>'dias')::int end, 60), 1), 400);
  v_de := seg.desp_agora()::date - v_dias;
  select coalesce(jsonb_agg(seg.desp_resumo(e.value) order by e.value->>'data' desc, e.value->>'hora' desc, e.value->>'criadoEm' desc), '[]'::jsonb)
    into v_desp
    from public.docs d, jsonb_each(d.dados->'items') e
   where d.colecao = 'despEnt' and jsonb_typeof(e.value) = 'object' and e.value->>'tipo' = 'desp'
     and (e.value->>'motoristaId') = (m->>'id') and (e.value->>'data') >= v_de::text and coalesce(e.value->>'st', '') <> 'cancelado';
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.key, 'numero', e.value->'numero', 'data', e.value->>'data',
           'hora', e.value->>'hora', 'st', e.value->>'st', 'destino', e.value->>'destino', 'cliente', e.value->>'cliente',
           'veiculoId', e.value->>'veiculoId', 'kmIni', e.value->'kmIni', 'kmFim', e.value->'kmFim', 'fimEm', e.value->>'fimEm',
           'carga', e.value->'carga', 'adiantamento', e.value->'adiant'->'valor'))
           order by e.value->>'data' desc, e.value->>'hora' desc), '[]'::jsonb)
    into v_viag
    from public.docs d, jsonb_each(d.dados->'items') e
   where d.colecao = 'despEnt' and jsonb_typeof(e.value) = 'object' and e.value->>'tipo' = 'viagem'
     and (e.value->>'motoristaId') = (m->>'id') and coalesce(e.value->>'st', '') <> 'cancelada'
     and ((e.value->>'data') >= v_de::text or coalesce(e.value->>'st', '') in ('planejada', 'andamento'));
  perform seg.tocar_sessao();
  return jsonb_build_object('despesas', v_desp, 'viagens', v_viag, 'desde', v_de);
end $function$;

drop function if exists public.jb_desp_ao_financeiro(jsonb);
drop function if exists seg.desp_ao_financeiro_mot(text);
drop function if exists seg.desp_ao_financeiro(text, boolean);
drop function if exists seg.desp_fin_gravar(text, jsonb);
drop function if exists seg.desp_pag_auto(jsonb, text);
drop function if exists seg.desp_mot_corrige(jsonb);
