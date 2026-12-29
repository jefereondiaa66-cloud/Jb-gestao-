-- =====================================================================================================
-- V354 · Despesas de Entrega sem aprovação: lançou, está lançado
-- 28/12/2026 · pedido do Jefferson: tirar o "Aprovar". O que o escritório lança já foi pago; o motorista
-- lança pelo celular e diz como foi pago.
--
-- O que muda:
--   · o motorista informa a forma e de onde saiu o dinheiro (obrigatório); o lançamento já entra valendo e o
--     compromisso do Financeiro nasce junto: pago (dinheiro, PIX ou cartão da empresa), a pagar (faturado ou
--     reembolso) ou no adiantamento da viagem (não vira conta);
--   · quem não tem o Financeiro (o responsável do combustível) lança, corrige e cancela o próprio lançamento e o
--     compromisso acompanha, por public.jb_desp_ao_financeiro;
--   · pagamento feito ou conferido com o banco pelo Financeiro continua travado;
--   · o motorista corrige o próprio lançamento por 24 horas; depois, pede ao escritório;
--   · total menor que R$ 1 por litro é recusado (preço do litro digitado no lugar do total).
--
-- Só ACRESCENTA funções e SUBSTITUI seis que já existem. Nenhum dado é apagado, convertido ou regravado.
-- Reversão: 20261229010000_desp_sem_aprovacao.down.sql.
-- Antes de aplicar: select seg.fazer_copia();
-- =====================================================================================================

-- ---------- 1. o pagamento do compromisso pode ser mexido? ----------
-- '' = sem pagamento; <id> = só o pagamento que nasceu com o lançamento; nulo = travado (pago ou conferido com o banco pelo Financeiro)
create or replace function seg.desp_pag_auto(p_tit jsonb, p_id text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_n int; v_p jsonb;
begin
  if exists (select 1 from public.docs d, jsonb_each(case when jsonb_typeof(d.dados->'items') = 'object' then d.dados->'items' else '{}'::jsonb end) e
              where d.colecao = 'fin' and jsonb_typeof(e.value->'conc'->'vinculos') = 'array'
                and exists (select 1 from jsonb_array_elements(e.value->'conc'->'vinculos') x where x->>'ref' = 't:' || p_id)) then
    return null;
  end if;
  select count(*), (jsonb_agg(x))->0 into v_n, v_p
    from jsonb_array_elements(case when jsonb_typeof(p_tit->'pagamentos') = 'array' then p_tit->'pagamentos' else '[]'::jsonb end) x
   where coalesce(jsonb_typeof(x->'estornado'), 'null') = 'null' or x->'estornado' = 'false'::jsonb;
  if v_n = 0 then return ''; end if;
  if v_n = 1 and coalesce(v_p->>'quitacao', '') = 'true' and coalesce(v_p->>'obs', '') = 'Pago à vista no lançamento'
     and abs(coalesce((v_p->>'valor')::numeric, 0) - coalesce((p_tit->>'valor')::numeric, 0)) < 0.005 then
    return coalesce(nullif(v_p->>'id', ''), 'pg');
  end if;
  return null;
end $$;

-- ---------- 2. grava um item no Financeiro (mesma divisão por mês e parte do programa) ----------
create or replace function seg.desp_fin_gravar(p_id text, p_item jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_chave text := seg.desp_chave(p_item->>'data', p_id); v_ant text;
begin
  perform set_config('jb.desp_rpc', 'on', true);
  select d.id into v_ant from public.docs d where d.colecao = 'fin' and jsonb_typeof(d.dados->'items'->p_id) = 'object' limit 1;
  insert into public.docs (colecao, id, dados, criado_por, atualizado_por)
  values ('fin', v_chave, jsonb_build_object('chave', v_chave, 'items', jsonb_build_object(p_id, p_item)), auth.uid(), auth.uid())
  on conflict (colecao, id) do update
    set dados = jsonb_set(public.docs.dados, '{items}', coalesce(public.docs.dados->'items', '{}'::jsonb) || jsonb_build_object(p_id, p_item)),
        versao = public.docs.versao + 1, atualizado_em = now(), atualizado_por = auth.uid();
  if v_ant is not null and v_ant <> v_chave then
    update public.docs set dados = jsonb_set(dados, array['items', p_id], 'null'::jsonb), versao = versao + 1, atualizado_em = now(), atualizado_por = auth.uid()
     where colecao = 'fin' and id = v_ant;
  end if;
  perform set_config('jb.desp_rpc', '', true);
end $$;

-- ---------- 3. a despesa e o compromisso dela andam juntos (criar, corrigir e cancelar) ----------
-- O mesmo compromisso que o programa monta (enviarFin): código fixo ft_<lançamento>, então repetir não duplica.
-- p_so_conferir = true só responde se dá para mexer. Devolve {ok, motivo}: 'categoria', 'origem' ou 'pago' (travado no Financeiro).
create or replace function seg.desp_ao_financeiro(p_id text, p_so_conferir boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d jsonb; t jsonb; n jsonb; m jsonb; vg jsonb; vc jsonb; v_cfgf jsonb; v_fid text; v_auto text; v_agora text; v_por text; v_cat text; v_dest text;
  v_tipo text; v_rot text; v_nome text; v_benef text; v_desc text; v_obs text; v_forma text; v_pago boolean; v_comb boolean; v_num bigint; v_pags jsonb; v_q numeric; v_acao text;
begin
  perform pg_advisory_xact_lock(hashtext('jb-desp-fin:' || p_id));
  select i.item into d from seg.desp_item(p_id) i;
  if d is null or coalesce(d->>'tipo', '') <> 'desp' then raise exception 'Lançamento não encontrado.' using errcode = '22023'; end if;
  v_fid := coalesce(nullif(d->'fin'->>'id', ''), 'ft_' || p_id);
  select x.dados->'items'->v_fid into t from public.docs x where x.colecao = 'fin' and jsonb_typeof(x.dados->'items'->v_fid) = 'object' limit 1;
  if t is not null and coalesce(jsonb_typeof(t->'cancelado'), 'null') = 'null' then
    v_auto := seg.desp_pag_auto(t, v_fid);
    if v_auto is null then
      if not p_so_conferir and d->>'st' = 'aprovado' and (t->>'valor')::numeric = (d->>'valor')::numeric and t->>'data' = d->>'data' then
        return jsonb_build_object('ok', true, 'ja', true, 'numero', t->'numero');
      end if;
      return jsonb_build_object('ok', false, 'motivo', 'pago', 'numero', t->'numero');
    end if;
  end if;
  if p_so_conferir then return jsonb_build_object('ok', true); end if;

  v_agora := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_por := coalesce(seg.meu_uid_app(), d->>'alteradoPor', d->>'criadoPor', '');

  -- cancelada aqui (ou passou para o adiantamento da viagem): o compromisso é cancelado e o pagamento dela, estornado
  if d->>'st' = 'cancelado' or (d->>'st' = 'aprovado' and d->>'origem' = 'adiantamento') then
    if t is null or coalesce(jsonb_typeof(t->'cancelado'), 'null') <> 'null' then return jsonb_build_object('ok', true, 'pulou', true); end if;
    v_acao := case when d->>'st' = 'cancelado' then 'Despesa de entrega nº ' || coalesce(d->>'numero', '') || ' cancelada: ' || coalesce(d->'cancel'->>'motivo', '')
                   else 'Despesa de entrega nº ' || coalesce(d->>'numero', '') || ' passou para o adiantamento da viagem' end;
    select coalesce(jsonb_agg(case when v_auto <> '' and coalesce(nullif(x->>'id', ''), 'pg') = v_auto
                                   then x || jsonb_build_object('estornado', jsonb_build_object('em', v_agora, 'por', v_por, 'motivo', v_acao)) else x end order by o), '[]'::jsonb)
      into v_pags from jsonb_array_elements(case when jsonb_typeof(t->'pagamentos') = 'array' then t->'pagamentos' else '[]'::jsonb end) with ordinality y(x, o);
    perform seg.desp_fin_gravar(v_fid, t || jsonb_build_object('cancelado', jsonb_build_object('motivo', v_acao, 'em', v_agora, 'por', v_por), 'pagamentos', v_pags, 'alteradoEm', v_agora, 'alteradoPor', v_por));
    return jsonb_build_object('ok', true, 'cancelou', true, 'numero', t->'numero');
  end if;
  if coalesce(d->>'st', '') <> 'aprovado' then return jsonb_build_object('ok', true, 'pulou', true); end if;
  if coalesce(d->>'origem', '') = '' then return jsonb_build_object('ok', false, 'motivo', 'origem'); end if;

  v_tipo := coalesce(d->>'tipoDesp', '');
  v_cat := coalesce(nullif(d->>'categoria', ''), seg.desp_mapa(v_tipo, seg.desp_config())->>'categoria', '');
  v_dest := coalesce(nullif(d->>'destino', ''), seg.desp_mapa(v_tipo, seg.desp_config())->>'destino', 'gerais');
  select x.dados->'items'->'fcfg' into v_cfgf from public.docs x where x.colecao = 'fin' and jsonb_typeof(x.dados->'items'->'fcfg') = 'object' limit 1;
  if v_cat = '' or (v_cat <> 'Combustível para entrega' and jsonb_typeof(v_cfgf->'categorias') = 'array' and jsonb_array_length(v_cfgf->'categorias') > 0 and not (v_cfgf->'categorias') ? v_cat) then
    return jsonb_build_object('ok', false, 'motivo', 'categoria', 'cat', v_cat);
  end if;

  if coalesce(d->>'motoristaId', '') <> '' then select x.dados into m from public.docs x where x.colecao = 'despEntCad' and x.id = d->>'motoristaId'; end if;
  if coalesce(d->>'viagemId', '') <> '' then select i.item into vg from seg.desp_item(d->>'viagemId') i; end if;
  if coalesce(d->>'veiculoId', '') <> '' then select x.dados into vc from public.docs x where x.colecao = 'locais' and x.id = d->>'veiculoId'; end if;
  v_nome := coalesce(nullif(m->>'nome', ''), ''); v_comb := v_tipo in ('combustivel', 'arla');
  v_rot := case v_tipo when 'combustivel' then 'Combustível' when 'arla' then 'Arla 32' when 'descarrego' then 'Descarrego' when 'diaria' then 'Diária do motorista' when 'alimentacao' then 'Alimentação'
    when 'pedagio' then 'Pedágio' when 'hospedagem' then 'Hospedagem' when 'manutencao' then 'Manutenção / borracharia' when 'oleo' then 'Troca de óleo' when 'outros' then 'Outros' else coalesce(nullif(v_tipo, ''), 'Despesa') end;
  v_q := case when v_tipo = 'diaria' and jsonb_typeof(d->'qtdDiarias') = 'number' then (d->>'qtdDiarias')::numeric end;
  v_benef := case when d->>'origem' = 'motorista' or v_tipo = 'diaria' then coalesce(nullif(v_nome, ''), 'Motorista')
                  when v_tipo = 'descarrego' and coalesce(d->>'descarregou', '') <> '' then d->>'descarregou'
                  else coalesce(nullif(d->>'local', ''), case when v_comb then 'Posto (abastecimento da entrega)' else v_rot end) end;
  v_desc := 'Despesa de entrega nº ' || coalesce(d->>'numero', '—') || ' · ' || v_rot
    || case when v_q > 0 then ' (' || case when v_q = 0.5 then 'meia diária' else replace(trim_scale(v_q)::text, '.', ',') || case when v_q = 1 then ' diária' else ' diárias' end end || ')' else '' end
    || case when v_tipo = 'diaria' and v_nome <> '' then ' · ' || v_nome else '' end
    || case when coalesce(d->>'local', '') <> '' then ' · ' || (d->>'local') else '' end
    || case when vg is not null then ' · viagem nº ' || coalesce(vg->>'numero', '—') else '' end
    || case when vc is not null and coalesce(nullif(vc->>'identificacao', ''), vc->>'nome', '') <> '' then ' · ' || coalesce(nullif(vc->>'identificacao', ''), vc->>'nome') else '' end;
  v_forma := case when d->>'origem' = 'motorista' then 'PIX' when d->>'forma' = 'Faturado' then 'Boleto' when d->>'forma' = 'Cartão' then 'Cartão de crédito' when d->>'forma' in ('Dinheiro', 'PIX') then d->>'forma' else 'PIX' end;
  v_obs := concat_ws(' · ', case when d->>'origem' = 'motorista' then 'Reembolso ao motorista ' || v_nome
      else 'Pago pela empresa (' || case when d->>'forma' = 'Faturado' then 'Faturado / conta da empresa' else coalesce(nullif(d->>'forma', ''), 'Não informado') end || ')' end,
    nullif(d->>'descricao', ''), 'Lançado nas Despesas de Entrega (Setor de Combustível) por ' || case when d->>'origemLanc' = 'motorista' then 'motorista pelo celular' else 'escritório' end || '.');
  v_pago := coalesce(d->>'pagoNaHora', '') = 'true' and d->>'origem' = 'empresa';

  -- os pagamentos estornados ficam; o que nasceu com o lançamento acompanha o valor, a data e a forma
  select coalesce(jsonb_agg(x order by o), '[]'::jsonb) into v_pags
    from jsonb_array_elements(case when jsonb_typeof(t->'pagamentos') = 'array' then t->'pagamentos' else '[]'::jsonb end) with ordinality y(x, o)
   where coalesce(jsonb_typeof(x->'estornado'), 'null') <> 'null' and x->'estornado' <> 'false'::jsonb;
  if v_pago then
    v_pags := v_pags || jsonb_build_array(jsonb_build_object('id', case when coalesce(v_auto, '') not in ('', 'pg') then v_auto else v_fid || '-pg' || case when jsonb_array_length(v_pags) > 0 then (jsonb_array_length(v_pags) + 1)::text else '' end end,
      'data', d->>'data', 'valor', d->'valor', 'forma', v_forma, 'contaId', coalesce(nullif(d->>'contaId', ''), '__caixa'), 'quitacao', true, 'motivoDif', '', 'obsDif', '', 'por', v_por, 'em', v_agora, 'obs', 'Pago à vista no lançamento'));
  end if;

  n := jsonb_build_object('id', v_fid, 'tipo', 'titulo', 'data', d->>'data', 'descricao', v_desc, 'categoria', v_cat, 'setorOrigem', 'Setor de Combustível',
    'moduloFin', case when v_dest = 'entregas' then 'comb' else 'gerais' end, 'valor', d->'valor', 'formaPrevista', v_forma, 'motorista', v_nome, 'pagamentos', v_pags,
    'despEntId', p_id, 'despEntNum', coalesce(d->'numero', '""'::jsonb), 'despEntViagemId', coalesce(d->>'viagemId', ''), 'despEntMotoristaId', coalesce(d->>'motoristaId', ''), 'despEntVeiculoId', coalesce(d->>'veiculoId', ''),
    'despEntOrigem', d->>'origem', 'despEntTipo', v_tipo, 'alteradoEm', v_agora, 'alteradoPor', v_por,
    'condicao', case when v_pago then 'À vista' else 'A prazo' end,
    'vencimento', case when v_pago then d->>'data' else coalesce(nullif(d->>'venc', ''), t->>'vencimento', seg.desp_agora()::date::text) end);
  if v_pago then n := n || jsonb_build_object('contaId', coalesce(nullif(d->>'contaId', ''), '__caixa')); end if;
  if jsonb_typeof(d->'foto') = 'object' and coalesce(d->'foto'->>'id', '') <> '' then n := n || jsonb_build_object('anexo', d->'foto', 'docOrigemTipo', 'Recibo'); end if;

  if t is null then
    n := jsonb_build_object('docOrigemTipo', 'Sem documento', 'docOrigemNum', '', 'dataPrevista', '') || n || jsonb_build_object('obs', v_obs, 'criadoEm', v_agora, 'criadoPor', v_por, 'beneficiarioNome', v_benef,
      'responsavelNome', coalesce((select e.value->>'nome' from public.docs x, jsonb_each(case when jsonb_typeof(x.dados->'items') = 'object' then x.dados->'items' else '{}'::jsonb end) e
         where x.colecao = 'fin' and jsonb_typeof(e.value) = 'object' and e.value->>'tipo' = 'responsavel' and e.value->>'aba' = 'Óleo e combustível' and e.value->>'principal' = 'Sim' and coalesce(e.value->>'situacao', 'Ativo') = 'Ativo' limit 1), ''));
    if coalesce(d->>'fornecedorId', '') <> '' then
      n := n || jsonb_build_object('beneficiarioTipo', 'Fornecedor cadastrado', 'fornecedorId', d->>'fornecedorId',
        'beneficiarioNome', coalesce((select coalesce(nullif(x.dados->>'nome', ''), x.dados->>'razao') from public.docs x where x.colecao = 'fornecedores' and x.id = d->>'fornecedorId'), v_benef));
    else n := n || jsonb_build_object('beneficiarioTipo', 'Outro', 'beneficiario', v_benef); end if;
    perform pg_advisory_xact_lock(hashtext('jb-fin-numero'));
    select coalesce(max((e.value->>'numero')::bigint), 0) + 1 into v_num
      from public.docs x, jsonb_each(case when jsonb_typeof(x.dados->'items') = 'object' then x.dados->'items' else '{}'::jsonb end) e
     where x.colecao = 'fin' and jsonb_typeof(e.value) = 'object' and e.value->>'tipo' = 'titulo' and coalesce(e.value->>'numero', '') ~ '^[0-9]{1,15}$';
    n := n || jsonb_build_object('numero', v_num); v_acao := 'enviou ao Financeiro';
  else
    -- quem recebe só muda se ninguém trocou no Financeiro
    if coalesce(t->>'fornecedorId', '') = '' and coalesce(d->'fin'->>'benef', '') <> '' and t->>'beneficiario' = d->'fin'->>'benef' then n := n || jsonb_build_object('beneficiario', v_benef, 'beneficiarioNome', v_benef); end if;
    n := (t - 'cancelado') || n; v_num := case when coalesce(n->>'numero', '') ~ '^[0-9]{1,15}$' then (n->>'numero')::bigint end; v_acao := 'atualizou o compromisso do Financeiro';
  end if;
  perform seg.desp_fin_gravar(v_fid, n);
  d := (d - 'finErro') || jsonb_build_object('fin', jsonb_build_object('id', v_fid, 'data', d->>'data', 'em', v_agora, 'por', v_por, 'numero', v_num, 'benef', coalesce(n->>'beneficiario', '')),
    'alteradoEm', v_agora, 'alteradoPor', v_por,
    'hist', coalesce(d->'hist', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('em', v_agora, 'por', v_por, 'acao', v_acao, 'motivo', 'Compromisso nº ' || coalesce(v_num::text, '—') || ' · ' || v_cat || case when v_pago then ' · já pago' else ' · a pagar' end)));
  perform seg.desp_gravar_item(p_id, d);
  return jsonb_build_object('ok', true, 'criou', t is null, 'numero', v_num, 'pago', v_pago);
end $$;

-- o lançamento do motorista nunca se perde: se o Financeiro não aceitar, fica o aviso no lançamento para o escritório enviar
create or replace function seg.desp_ao_financeiro_mot(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare d jsonb; v_msg text;
begin
  perform seg.desp_ao_financeiro(p_id, false);
exception when others then
  v_msg := sqlerrm;
  select i.item into d from seg.desp_item(p_id) i;
  if d is not null then perform seg.desp_gravar_item(p_id, d || jsonb_build_object('finErro', jsonb_build_object('em', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'msg', left(v_msg, 300)))); end if;
end $$;

-- o motorista corrige o próprio lançamento por 24 horas (enquanto a viagem não teve acerto); depois, pede ao escritório
create or replace function seg.desp_mot_corrige(p jsonb) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_trip jsonb;
begin
  if coalesce(p->>'st', '') in ('aguardando', 'correcao') then return true; end if;
  if coalesce(p->>'st', '') <> 'aprovado' or coalesce(p->>'origemLanc', '') <> 'motorista' or coalesce(p->>'criadoEm', '') !~ '^\d{4}-\d\d-\d\dT' then return false; end if;
  if (p->>'criadoEm')::timestamptz < now() - interval '24 hours' then return false; end if;
  if coalesce(p->>'viagemId', '') <> '' then
    select i.item into v_trip from seg.desp_item(p->>'viagemId') i;
    if jsonb_typeof(v_trip->'acerto') = 'object' then return false; end if;
  end if;
  return true;
end $$;

-- ---------- 4. o escritório que não tem o Financeiro (ex.: responsável do combustível) ----------
create or replace function public.jb_desp_ao_financeiro(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id text := coalesce(p->>'id', '');
begin
  if not seg.liberado() then raise exception 'sessão encerrada ou inválida' using errcode = '28000'; end if;
  if seg.eh_motorista() or not seg.pode('compras', 'criar') then raise exception 'sem permissão para lançar despesas de entrega' using errcode = '42501'; end if;
  if v_id !~ '^de_[A-Za-z0-9_-]{5,60}$' then raise exception 'dados inválidos' using errcode = '22023'; end if;
  perform seg.tocar_sessao();
  return seg.desp_ao_financeiro(v_id, coalesce(p->>'conferir', '') = 'true');
end $$;

revoke all on function seg.desp_pag_auto(jsonb, text), seg.desp_fin_gravar(text, jsonb), seg.desp_ao_financeiro(text, boolean), seg.desp_ao_financeiro_mot(text), seg.desp_mot_corrige(jsonb) from public, anon, authenticated;
revoke all on function public.jb_desp_ao_financeiro(jsonb) from public, anon;
grant execute on function public.jb_desp_ao_financeiro(jsonb) to authenticated;

-- ---------- 5. as funções que mudam ----------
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
  -- V353: sem conferência depois, quem lança diz como foi pago; "faturado" é sempre conta da empresa
  if v_forma = 'Faturado' then v_orig := 'empresa'; end if;
  if v_forma = '' or v_orig = '' then raise exception 'Diga como a despesa foi paga e de onde saiu o dinheiro.' using errcode = '22023'; end if;
  begin v_lit := round((p->>'litros')::numeric, 3); exception when others then v_lit := null; end;
  if v_lit is not null and (v_lit <= 0 or v_lit > 3000) then raise exception 'Confira os litros.' using errcode = '22023'; end if;
  begin v_km := round((p->>'km')::numeric, 0); exception when others then v_km := null; end;
  if v_km is not null and (v_km < 0 or v_km > 9999999) then raise exception 'Confira o km do painel.' using errcode = '22023'; end if;
  if v_tipo not in ('combustivel', 'arla') then v_lit := null; end if;
  -- V353: o preço do litro digitado no lugar do total (ex.: 228,9 litros por R$ 6,99)
  if v_lit is not null and v_valor / v_lit < 1 then
    raise exception 'O valor total não combina com os litros. Digite o total que foi pago, não o preço do litro.' using errcode = '22023';
  end if;

  v_mapa := seg.desp_mapa(v_tipo, p_cfg);
  return jsonb_strip_nulls(jsonb_build_object(
    'tipoDesp', v_tipo, 'valor', v_valor, 'data', v_data::text, 'hora', v_hora,
    'veiculoId', v_veic, 'viagemId', v_viag, 'avulsa', v_viag is null, 'justificativa', nullif(v_just, ''),
    'local', nullif(left(btrim(coalesce(p->>'local', '')), 120), ''),
    'descricao', nullif(left(btrim(coalesce(p->>'descricao', '')), 300), ''),
    'obs', nullif(left(btrim(coalesce(p->>'obs', '')), 500), ''),
    'forma', nullif(v_forma, ''), 'origem', nullif(v_orig, ''),
    'pagoNaHora', case when v_orig = 'empresa' and v_forma <> 'Faturado' then true end, 'contaId', case when v_orig = 'empresa' and v_forma <> 'Faturado' then '__caixa' end,
    'litros', v_lit, 'km', v_km, 'foto', v_foto,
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
    v_canc := coalesce(v_fin is not null and (jsonb_typeof(v_fin->'cancelado') = 'object' or v_fin->'cancelado' = 'true'::jsonb), false);   -- V353: sem o campo, dava nulo e o pago aparecia como a pagar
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
    'motivo', case when coalesce(p->>'st', '') = 'cancelado' then p->'cancel'->>'motivo' when v_dec->>'acao' in ('rejeitou', 'pediu correção') then v_dec->>'motivo' end,
    'podeCorrigir', seg.desp_mot_corrige(p), 'pagoNaHora', p->'pagoNaHora',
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
    'id', v_id, 'tipo', 'desp', 'motoristaId', m->>'id', 'st', 'aprovado', 'origemLanc', 'motorista',
    'criadoEm', v_agora, 'criadoPor', seg.meu_uid_app(), 'alteradoEm', v_agora, 'alteradoPor', seg.meu_uid_app(),
    'hist', jsonb_build_array(jsonb_build_object('em', v_agora, 'por', seg.meu_uid_app(), 'acao', 'registrou pelo celular')));
  perform seg.desp_gravar_item(v_id, r);
  perform seg.desp_ao_financeiro_mot(v_id);   -- V353: já segue para o Financeiro, como o motorista disse que pagou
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
  if not seg.desp_mot_corrige(v_at) then
    raise exception 'O prazo para corrigir pelo celular já passou. Use "Pedir correção".' using errcode = '42501';
  end if;
  if not coalesce((seg.desp_ao_financeiro(v_id, true)->>'ok')::boolean, false) then
    raise exception 'O pagamento deste lançamento já foi feito ou conferido no Financeiro. Use "Pedir correção".' using errcode = '42501';
  end if;
  v_cfg := seg.desp_config();
  v_novo := seg.desp_validar(m, coalesce(p->'campos', '{}'::jsonb), v_cfg, v_at);
  if (v_novo->>'tipoDesp') = (v_at->>'tipoDesp') then
    v_novo := v_novo || jsonb_build_object('destino', v_at->'destino', 'categoria', v_at->'categoria');
  end if;
  for k in select jsonb_object_keys(v_novo) union select unnest(array['viagemId','veiculoId','justificativa','local','descricao','obs','forma','origem','litros','km','foto','pagoNaHora','contaId']) loop
    if (v_at->k) is distinct from (v_novo->k) then v_ant := v_ant || jsonb_build_object(k, coalesce(v_at->k, 'null'::jsonb)); end if;
  end loop;
  if v_ant = '{}'::jsonb then return seg.desp_resumo(v_at) || jsonb_build_object('semMudanca', true); end if;
  v_agora := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_novo := (v_at - array['viagemId','veiculoId','justificativa','local','descricao','obs','forma','origem','litros','km','foto','avulsa','pagoNaHora','contaId'])
    || v_novo || jsonb_build_object('st', 'aprovado', 'alteradoEm', v_agora, 'alteradoPor', seg.meu_uid_app(),
       'hist', coalesce(v_at->'hist', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('em', v_agora, 'por', seg.meu_uid_app(),
         'acao', 'corrigiu pelo celular', 'antes', v_ant, 'motivo', nullif(left(btrim(coalesce(p->>'motivo', '')), 300), ''))));
  perform seg.desp_gravar_item(v_id, v_novo);
  perform seg.desp_ao_financeiro_mot(v_id);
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
     and (e.value->>'motoristaId') = (m->>'id') and (e.value->>'data') >= v_de::text;   -- V353: o cancelado pelo escritório aparece, com o motivo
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
