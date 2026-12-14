-- =====================================================================================================
-- V190 · Despesas de Entrega: carga da viagem (tijolos e paletes) — 06/12/2026
-- Pedido do Jeferson: ao sair para entregar, o motorista informa o destino, quantos tijolos e quantos paletes
-- leva; ao encerrar, informa quantos paletes voltaram; o sistema confere sozinho (levou - voltaram = ficaram
-- com o cliente) e avisa o escritório.
--
-- A carga fica dentro da própria viagem (despEnt › viagem › carga: {semCarga, tijolos, paletes, paletesVolta}).
-- Nenhuma tabela nova, nenhum dado existente muda. SUBSTITUI jb_mot_viagem, jb_mot_eu e jb_mot_lista (só
-- acrescentam o campo "carga" e as conferências) e ACRESCENTA seg.desp_carga.
-- Regra de configuração: regras.exigirCarga (padrão: sim). Desligada, o motorista pode sair sem informar.
-- Reversão: 20261206212000_desp_entrega_carga.down.sql (devolve as três funções como estavam; viagens que já
-- têm "carga" continuam guardadas, só deixam de ser pedidas).
-- Antes de aplicar: select seg.fazer_copia();
-- =====================================================================================================

-- confere e monta a carga da viagem: tijolos (unidades) e paletes que estão indo; "sem carga" libera os dois
create or replace function seg.desp_carga(p_novo jsonb, p_atual jsonb, p_exigir boolean) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare t numeric; pa numeric;
begin
  if p_novo is null or jsonb_typeof(p_novo) <> 'object' then
    if p_atual is not null and jsonb_typeof(p_atual) = 'object' then return p_atual; end if;   -- o escritório já preencheu
    if p_exigir then
      raise exception 'Informe quantos tijolos e quantos paletes você está levando (ou marque "viagem sem carga").' using errcode = '22023';
    end if;
    return null;
  end if;
  if coalesce(p_novo->>'semCarga', '') = 'true' then return jsonb_build_object('semCarga', true, 'tijolos', 0, 'paletes', 0); end if;
  begin t := (p_novo->>'tijolos')::numeric; exception when others then t := null; end;
  begin pa := (p_novo->>'paletes')::numeric; exception when others then pa := null; end;
  if t is null or t <> trunc(t) or t < 1 or t > 2000000 then
    raise exception 'Informe quantos tijolos você está levando.' using errcode = '22023';
  end if;
  if pa is null or pa <> trunc(pa) or pa < 0 or pa > 9999 then
    raise exception 'Informe quantos paletes você está levando (zero se for carga solta).' using errcode = '22023';
  end if;
  return jsonb_build_object('semCarga', false, 'tijolos', t::bigint, 'paletes', pa::int);
end $$;

create or replace function public.jb_mot_eu() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m jsonb; v_cfg jsonb; v_veics jsonb; v_viagens jsonb; v_tema jsonb;
begin
  m := seg.desp_eu_motorista();
  v_cfg := seg.desp_config();
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', l.id, 'nome', l.dados->>'nome', 'placa', l.dados->>'identificacao',
           'modelo', l.dados->>'marcaModelo', 'tipo', l.dados->>'tipo')) order by l.dados->>'nome'), '[]'::jsonb)
    into v_veics
    from public.docs l
   where l.colecao = 'locais' and jsonb_typeof(m->'veiculos') = 'array' and (m->'veiculos') ? l.id
     and coalesce(l.dados->>'situacao', '') <> 'Inativo';
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.key, 'numero', e.value->'numero', 'data', e.value->>'data',
           'hora', e.value->>'hora', 'st', e.value->>'st', 'destino', e.value->>'destino', 'cliente', e.value->>'cliente',
           'veiculoId', e.value->>'veiculoId', 'kmIni', e.value->'kmIni', 'carga', e.value->'carga', 'adiantamento', e.value->'adiant'->'valor'))
           order by e.value->>'data' desc, e.value->>'hora' desc), '[]'::jsonb)
    into v_viagens
    from public.docs d, jsonb_each(d.dados->'items') e
   where d.colecao = 'despEnt' and jsonb_typeof(e.value) = 'object' and e.value->>'tipo' = 'viagem'
     and (e.value->>'motoristaId') = (m->>'id') and coalesce(e.value->>'st', '') in ('planejada', 'andamento');
  select jsonb_build_object('p', d.dados->'tema'->>'p', 'm', d.dados->'tema'->>'m') into v_tema
    from public.docs d where d.colecao = 'config' and d.id = 'aparencia';
  perform seg.tocar_sessao();
  return jsonb_build_object(
    'motorista', jsonb_strip_nulls(jsonb_build_object('id', m->>'id', 'nome', m->>'nome', 'apelido', m->>'apelido')),
    'veiculos', v_veics, 'viagens', v_viagens, 'tema', v_tema,
    'regras', jsonb_build_object(
      'exigirViagem', seg.desp_regra(v_cfg, 'exigirViagem', false),
      'avulsaJustificativa', seg.desp_regra(v_cfg, 'avulsaJustificativa', true),
      'motoristaAbreViagem', seg.desp_regra(v_cfg, 'motoristaAbreViagem', true),
      'ajustarData', seg.desp_regra(v_cfg, 'ajustarData', true),
      'fotoObrigatoria', seg.desp_regra(v_cfg, 'fotoObrigatoria', false),
      'pedirKm', seg.desp_regra(v_cfg, 'pedirKm', true),
      'exigirCarga', seg.desp_regra(v_cfg, 'exigirCarga', true),
      'diasAtras', least(greatest(coalesce(case when jsonb_typeof(v_cfg->'regras'->'diasAtras') = 'number' then (v_cfg->'regras'->>'diasAtras')::int end, 7), 0), 60)),
    'hoje', seg.desp_agora()::date, 'hora', to_char(seg.desp_agora(), 'HH24:MI'));
end $$;

create or replace function public.jb_mot_lista(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
end $$;

create or replace function public.jb_mot_viagem(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m jsonb; v_cfg jsonb; v_acao text := coalesce(p->>'acao', ''); v_id text := coalesce(p->>'id', ''); v_at jsonb; v_r jsonb;
  v_veic text := nullif(p->>'veiculoId', ''); v_km numeric; v_agora text; v_hoje text := seg.desp_agora()::date::text;
  v_hora text := to_char(seg.desp_agora(), 'HH24:MI'); v_aberta jsonb; v_carga jsonb; v_volta numeric;
begin
  m := seg.desp_eu_motorista();
  v_cfg := seg.desp_config();
  if v_id !~ '^vg_[A-Za-z0-9]{10,40}$' then raise exception 'dados inválidos' using errcode = '22023'; end if;
  begin v_km := round(coalesce(p->>'km', p->>'kmIni', p->>'kmFim')::numeric, 0); exception when others then v_km := null; end;
  if v_km is not null and (v_km < 0 or v_km > 9999999) then raise exception 'Confira o km do painel.' using errcode = '22023'; end if;
  v_agora := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  perform pg_advisory_xact_lock(hashtext('jb-desp-viagem:' || (m->>'id')));
  select i.item into v_at from seg.desp_item(v_id) i;

  if v_acao = 'iniciar' then
    if v_at is not null and (v_at->>'motoristaId') is distinct from (m->>'id') then raise exception 'dados inválidos' using errcode = '22023'; end if;
    if v_at is not null and coalesce(v_at->>'st', '') = 'andamento' then return v_at; end if;   -- toque repetido
    if v_at is null and not seg.desp_regra(v_cfg, 'motoristaAbreViagem', true) then
      raise exception 'A viagem é aberta pelo escritório. Peça para abrirem a sua viagem.' using errcode = '42501';
    end if;
    select e.value into v_aberta from public.docs d, jsonb_each(d.dados->'items') e
     where d.colecao = 'despEnt' and jsonb_typeof(e.value) = 'object' and e.value->>'tipo' = 'viagem'
       and (e.value->>'motoristaId') = (m->>'id') and e.value->>'st' = 'andamento' and e.key <> v_id limit 1;
    if v_aberta is not null then
      raise exception 'Você já tem uma viagem em andamento (nº %). Encerre antes de começar outra.', coalesce(v_aberta->>'numero', '—') using errcode = '22023';
    end if;
    if v_veic is null then v_veic := nullif(coalesce(v_at->>'veiculoId', ''), ''); end if;
    if v_veic is null and jsonb_typeof(m->'veiculos') = 'array' and jsonb_array_length(m->'veiculos') = 1 then v_veic := m->'veiculos'->>0; end if;
    if v_veic is not null and not (jsonb_typeof(m->'veiculos') = 'array' and (m->'veiculos') ? v_veic) and (v_at->>'veiculoId') is distinct from v_veic then
      raise exception 'Este caminhão não está liberado para você.' using errcode = '42501';
    end if;
    if v_at is null then
      if length(btrim(coalesce(p->>'destino', ''))) < 2 then raise exception 'Informe o destino da viagem.' using errcode = '22023'; end if;
      v_r := jsonb_strip_nulls(jsonb_build_object('id', v_id, 'tipo', 'viagem', 'data', v_hoje, 'hora', v_hora, 'st', 'andamento',
        'motoristaId', m->>'id', 'veiculoId', v_veic, 'destino', left(btrim(p->>'destino'), 120),
        'cliente', nullif(left(btrim(coalesce(p->>'cliente', '')), 120), ''), 'kmIni', v_km, 'origemLanc', 'motorista',
        'inicioEm', v_agora, 'criadoEm', v_agora, 'criadoPor', seg.meu_uid_app(), 'alteradoEm', v_agora, 'alteradoPor', seg.meu_uid_app(),
        'hist', jsonb_build_array(jsonb_build_object('em', v_agora, 'por', seg.meu_uid_app(), 'acao', 'iniciou pelo celular'))));
    else
      if coalesce(v_at->>'st', '') <> 'planejada' then raise exception 'Esta viagem não está aguardando início.' using errcode = '22023'; end if;
      v_r := v_at || jsonb_strip_nulls(jsonb_build_object('st', 'andamento', 'veiculoId', v_veic, 'kmIni', coalesce(v_km, (v_at->>'kmIni')::numeric),
        'inicioEm', v_agora, 'alteradoEm', v_agora, 'alteradoPor', seg.meu_uid_app(),
        'hist', coalesce(v_at->'hist', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('em', v_agora, 'por', seg.meu_uid_app(), 'acao', 'iniciou pelo celular'))));
    end if;
    -- carga: tijolos e paletes que estão indo (obrigatório, a não ser "viagem sem carga")
    v_carga := seg.desp_carga(p->'carga', v_r->'carga', seg.desp_regra(v_cfg, 'exigirCarga', true));
    if v_carga is not null then v_r := v_r || jsonb_build_object('carga', v_carga); end if;
  elsif v_acao = 'encerrar' then
    if v_at is null or (v_at->>'motoristaId') is distinct from (m->>'id') then raise exception 'Viagem não encontrada.' using errcode = '22023'; end if;
    if coalesce(v_at->>'st', '') = 'concluida' then return v_at; end if;   -- toque repetido
    if coalesce(v_at->>'st', '') <> 'andamento' then raise exception 'Esta viagem não está em andamento.' using errcode = '22023'; end if;
    if v_km is not null and jsonb_typeof(v_at->'kmIni') = 'number' and v_km < (v_at->>'kmIni')::numeric then
      raise exception 'O km final é menor que o km da saída (%). Confira o painel.', v_at->>'kmIni' using errcode = '22023';
    end if;
    -- paletes que voltaram no caminhão: obrigatório quando a viagem saiu com carga (pode ser zero)
    v_carga := v_at->'carga';
    if jsonb_typeof(v_carga) = 'object' and coalesce(v_carga->>'semCarga', '') <> 'true' then
      begin v_volta := (p->>'paletesVolta')::numeric; exception when others then v_volta := null; end;
      if v_volta is null and seg.desp_regra(v_cfg, 'exigirCarga', true) then
        raise exception 'Informe quantos paletes voltaram no caminhão (pode ser zero).' using errcode = '22023';
      end if;
      if v_volta is not null then
        if v_volta <> trunc(v_volta) or v_volta < 0 or v_volta > 9999 then raise exception 'Confira quantos paletes voltaram.' using errcode = '22023'; end if;
        v_carga := v_carga || jsonb_build_object('paletesVolta', v_volta::int, 'voltaEm', v_agora);
      end if;
    end if;
    v_r := v_at || jsonb_strip_nulls(jsonb_build_object('st', 'concluida', 'kmFim', v_km, 'fimEm', v_agora, 'alteradoEm', v_agora,
      'alteradoPor', seg.meu_uid_app(),
      'hist', coalesce(v_at->'hist', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('em', v_agora, 'por', seg.meu_uid_app(), 'acao', 'encerrou pelo celular'))));
    if jsonb_typeof(v_carga) = 'object' then v_r := v_r || jsonb_build_object('carga', v_carga); end if;
  else
    raise exception 'dados inválidos' using errcode = '22023';
  end if;
  perform seg.desp_gravar_item(v_id, v_r);
  select i.item into v_r from seg.desp_item(v_id) i;
  perform seg.tocar_sessao();
  return jsonb_strip_nulls(jsonb_build_object('id', v_id, 'numero', v_r->'numero', 'data', v_r->>'data', 'hora', v_r->>'hora', 'st', v_r->>'st',
    'destino', v_r->>'destino', 'cliente', v_r->>'cliente', 'veiculoId', v_r->>'veiculoId', 'kmIni', v_r->'kmIni', 'kmFim', v_r->'kmFim', 'carga', v_r->'carga'));
end $$;
