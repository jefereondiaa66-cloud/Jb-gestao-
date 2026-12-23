-- =====================================================================
-- JB CORE · 10 · dois aparelhos criando o mesmo bloco ao mesmo tempo (23/12/2026, V308)
--
-- O QUE CORRIGE
-- Os lançamentos do mês ficam em documentos "em blocos" (um mapa "items" com vários lançamentos). Quando o
-- bloco ainda não existe, o programa cria gravando o documento inteiro. Se dois aparelhos criavam o mesmo
-- bloco no mesmo instante, a segunda gravação trocava o documento inteiro e o lançamento do primeiro aparelho
-- sumia sem aviso (o teste de dois aparelhos scripts/testar-almox-regressao-v263.mjs mostrou isso).
--
-- O QUE MUDA (só nas coleções em blocos de seg.colecoes e na trilha ccAuditoria; só neste caso)
--   · jbcore.aplicar (Claude): "gravar" com versao_base = 0 sobre um bloco que já existe junta os lançamentos
--     em vez de trocar o documento. Sem versao_base, vale a mesma regra da nuvem (abaixo). Com a versão que o
--     aparelho conhecia (versao_base diferente de 0), o documento continua sendo trocado, como sempre.
--   · public.jb_gravar (nuvem): gravação do bloco inteiro que não traz NENHUM dos lançamentos que já estão no
--     banco junta em vez de trocar. A permissão passa a ser conferida sobre o resultado (criar os novos).
--   · Em todos os outros casos (quem gravou conhecia o bloco; documentos que não são em blocos; atualizar;
--     apagar; importar uma cópia de segurança por cima) nada muda.
--
-- Funções novas (só leitura, sem tabela nova): seg.em_blocos(colecao) e seg.juntar_criacao(antes, novo, as_cegas).
-- Não toca em dados. Só "create or replace" (nenhum comando de apagar).
--
-- REVERSÃO: 20261223150000_jbcore_10_criacao_ao_mesmo_tempo.down.sql
--   · Jeito rápido, que dá para aplicar pelo celular: trocar seg.em_blocos por uma função que responde "falso"
--     (desliga a regra nas duas funções de uma vez; o comando está no arquivo de reversão).
--   · Completa: devolve jbcore.aplicar e public.jb_gravar como estavam; as duas funções novas ficam, sem uso.
-- =====================================================================

create or replace function seg.em_blocos(p_colecao text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from seg.colecoes c
    where c.raiz = split_part(p_colecao, '/', 1) and (c.agrupada or c.raiz = 'ccAuditoria')
  )
$$;
revoke all on function seg.em_blocos(text) from public, anon, authenticated;

create or replace function seg.juntar_criacao(p_antes jsonb, p_novo jsonb, p_as_cegas boolean)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare campo text; a jsonb; b jsonb; r jsonb := p_novo; v_juntou boolean := false;
begin
  if p_antes is null or p_novo is null or jsonb_typeof(p_antes) <> 'object' or jsonb_typeof(p_novo) <> 'object' then
    return p_novo;
  end if;
  foreach campo in array array['items', 'itens'] loop
    a := p_antes->campo; b := p_novo->campo;
    continue when a is null or b is null or jsonb_typeof(a) <> 'object' or jsonb_typeof(b) <> 'object';
    -- nada se perderia: todo lançamento vivo de antes também está no documento novo
    continue when not exists (select 1 from jsonb_each(a) e where e.value <> 'null'::jsonb and not (b ? e.key));
    -- quem gravou conhecia o bloco (trouxe pelo menos um lançamento dele): vale o que veio, como sempre
    continue when not coalesce(p_as_cegas, false) and exists (select 1 from jsonb_object_keys(b) k where a ? k);
    r := jsonb_set(r, array[campo], a || b);
    v_juntou := true;
  end loop;
  if v_juntou then r := (p_antes - 'items' - 'itens') || r; end if;
  return r;
end $$;
revoke all on function seg.juntar_criacao(jsonb, jsonb, boolean) from public, anon, authenticated;

create or replace function jbcore.aplicar(p_lote jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid text := p_lote->>'uid_app';
  v_origem text := coalesce(nullif(p_lote->>'origem', ''), 'claude');
  v_user uuid;
  op jsonb; ja jbcore.operacoes%rowtype;
  v_id text; v_tipo text; v_col text; v_doc text; v_base bigint;
  v_antes jsonb; v_ver_antes bigint; v_novo jsonb; v_ver bigint; v_conf boolean;
  v_res text; v_err text; v_code text;
  r jsonb := '[]'::jsonb;
begin
  if v_origem !~ '^[a-z0-9_-]{1,40}$' then raise exception 'origem inválida' using errcode = '22023'; end if;
  v_user := jbcore.usuario_da_ponte(v_uid);
  if v_user is null then
    raise exception 'ponte recusada: % não é administrador ativo', coalesce(v_uid, '(vazio)') using errcode = '42501';
  end if;
  if jsonb_typeof(p_lote->'ops') is distinct from 'array' then raise exception 'lote inválido' using errcode = '22023'; end if;
  if jsonb_array_length(p_lote->'ops') > 200 then raise exception 'lote grande demais (máximo 200 operações)' using errcode = '54000'; end if;

  -- a auditoria do banco registra a alteração em nome deste usuário
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_user::text, true);

  for op in select value from jsonb_array_elements(p_lote->'ops') loop
    v_id := op->>'op_id';
    if v_id is null or v_id !~ '^[A-Za-z0-9_.:-]{8,100}$' then
      r := r || jsonb_build_array(jsonb_build_object('op_id', v_id, 'resultado', 'erro', 'codigo', '22023', 'erro', 'op_id inválido'));
      continue;
    end if;
    select * into ja from jbcore.operacoes where op_id = v_id;
    if found then
      r := r || jsonb_build_array(jsonb_build_object('op_id', v_id, 'resultado', ja.resultado, 'repetida', true,
        'versao', ja.versao_depois, 'conflito', ja.conflito, 'erro', ja.erro, 'codigo', nullif(split_part(coalesce(ja.erro, ''), ':', 1), '')));
      continue;
    end if;

    v_tipo := op->>'tipo'; v_col := op->>'colecao'; v_doc := op->>'id';
    v_base := case when jsonb_typeof(op->'versao_base') = 'number' then (op->>'versao_base')::bigint end;
    v_conf := false; v_ver := null; v_ver_antes := null; v_antes := null; v_err := null; v_code := null;
    begin
      if v_tipo is null or v_tipo not in ('gravar', 'atualizar', 'apagar') then
        raise exception 'tipo de operação inválido' using errcode = '22023';
      end if;
      perform seg.validar_caminho(v_col, v_doc);
      select d.dados, d.versao into v_antes, v_ver_antes from public.docs d where d.colecao = v_col and d.id = v_doc for update;
      v_conf := v_base is not null and coalesce(v_ver_antes, 0) <> v_base;

      if v_tipo = 'gravar' then
        v_novo := op->'dados';
        if v_novo is null or jsonb_typeof(v_novo) <> 'object' then raise exception 'dados inválidos' using errcode = '22023'; end if;
        if octet_length(v_novo::text) > 1048576 then raise exception 'documento grande demais' using errcode = '54000'; end if;
        if v_ver_antes is null then
          insert into public.docs (colecao, id, dados, criado_por, atualizado_por)
          values (v_col, v_doc, v_novo, v_user, v_user) returning versao into v_ver;
        else
          -- jbcore 10: documento em blocos gravado INTEIRO por quem não conhecia o que já estava no banco (versao_base = 0:
          -- criou o bloco sem saber que outro aparelho tinha acabado de criar). Os lançamentos do banco continuam e os
          -- novos entram junto; antes, o documento inteiro era trocado e o lançamento do outro aparelho sumia.
          -- Sem versao_base vale a regra da nuvem (só junta se não veio nenhum lançamento dos que já estão no banco).
          -- Quem mandou a versão que conhecia (versao_base diferente de 0) continua trocando o documento, como sempre.
          if (v_base is null or v_base = 0) and seg.em_blocos(v_col) then
            v_novo := seg.juntar_criacao(v_antes, v_novo, coalesce(v_base = 0, false));
            if octet_length(v_novo::text) > 1048576 then raise exception 'documento grande demais' using errcode = '54000'; end if;
          end if;
          update public.docs set dados = v_novo, versao = versao + 1, atualizado_em = now(), atualizado_por = v_user
          where colecao = v_col and id = v_doc returning versao into v_ver;
        end if;
        v_res := 'aplicada';
      elsif v_tipo = 'atualizar' then
        if v_ver_antes is null then raise exception 'documento inexistente' using errcode = 'P0002'; end if;
        if op->'campos' is null or jsonb_typeof(op->'campos') <> 'object' then raise exception 'campos inválidos' using errcode = '22023'; end if;
        v_novo := seg.mesclar(v_antes, op->'campos');
        if octet_length(v_novo::text) > 1048576 then raise exception 'documento grande demais' using errcode = '54000'; end if;
        update public.docs set dados = v_novo, versao = versao + 1, atualizado_em = now(), atualizado_por = v_user
        where colecao = v_col and id = v_doc returning versao into v_ver;
        v_res := 'aplicada';
      else
        if v_ver_antes is null then
          v_res := 'sem_efeito';
        else
          delete from public.docs where colecao = v_col and id = v_doc;
          v_res := 'aplicada';
        end if;
      end if;
    exception when others then
      v_res := 'erro'; v_code := sqlstate; v_err := sqlstate || ': ' || sqlerrm;
    end;

    -- erros passageiros (corrida, trava, tempo esgotado) não ficam guardados:
    -- o reenvio com o mesmo op_id tenta de novo
    if v_res <> 'erro' or v_code not in ('23505', '40001', '40P01', '55P03', '57014') then
      insert into jbcore.operacoes (op_id, origem, uid_app, tipo, colecao, doc_id, resultado, conflito, versao_base, versao_antes, versao_depois, erro)
      values (v_id, v_origem, v_uid, coalesce(v_tipo, '?'), coalesce(v_col, '?'), coalesce(v_doc, '?'), v_res, v_conf, v_base, v_ver_antes, v_ver, v_err)
      on conflict (op_id) do nothing;
    end if;
    r := r || jsonb_build_array(jsonb_build_object('op_id', v_id, 'resultado', v_res, 'versao', v_ver, 'conflito', v_conf, 'erro', v_err, 'codigo', v_code));
  end loop;

  insert into jbcore.estado (chave, valor, atualizado_em)
  values ('ponte:' || v_origem, jsonb_build_object('ultimo_envio', now(), 'uid_app', v_uid), now())
  on conflict (chave) do update set valor = jbcore.estado.valor || excluded.valor, atualizado_em = now();

  return jsonb_build_object('ok', true, 'resultados', r, 'cursor', (select coalesce(max(seq), 0) from jbcore.mudancas));
end $$;
revoke all on function jbcore.aplicar(jsonb) from public, anon, authenticated;

create or replace function public.jb_gravar(p_colecao text, p_id text, p_dados jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_antes jsonb; v_versao bigint; v_tentativa int := 0; v_dados jsonb;
begin
  perform seg.validar_caminho(p_colecao, p_id);
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then
    raise exception 'dados inválidos' using errcode = '22023';
  end if;
  if octet_length(p_dados::text) > 1048576 then
    raise exception 'documento grande demais' using errcode = '54000';
  end if;
  loop
    v_tentativa := v_tentativa + 1;
    select d.dados into v_antes from public.docs d where d.colecao = p_colecao and d.id = p_id for update;
    if found then
      v_dados := p_dados;
      -- jbcore 10: documento em blocos gravado INTEIRO sem nenhum dos lançamentos que já estão no banco (quem gravou criou
      -- o bloco sem saber que outro aparelho tinha acabado de criar). Os lançamentos do banco continuam e os novos entram
      -- junto; a permissão é conferida sobre o resultado (criar os novos), não sobre apagar os do outro.
      if seg.em_blocos(p_colecao) then
        v_dados := seg.juntar_criacao(v_antes, p_dados, false);
        if octet_length(v_dados::text) > 1048576 then raise exception 'documento grande demais' using errcode = '54000'; end if;
      end if;
      perform seg.verificar_escrita(p_colecao, p_id, v_antes, v_dados);
      update public.docs set dados = v_dados, versao = versao + 1, atualizado_em = now(), atualizado_por = auth.uid()
        where colecao = p_colecao and id = p_id returning versao into v_versao;
      exit;
    end if;
    perform seg.verificar_escrita(p_colecao, p_id, null, p_dados);
    begin
      insert into public.docs(colecao, id, dados, criado_por, atualizado_por)
        values (p_colecao, p_id, p_dados, auth.uid(), auth.uid()) returning versao into v_versao;
      exit;
    exception when unique_violation then
      if v_tentativa >= 3 then raise; end if;
    end;
  end loop;
  perform seg.tocar_sessao();
  return v_versao;
end $$;
