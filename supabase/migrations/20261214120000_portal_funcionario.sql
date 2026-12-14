-- =====================================================================================================
-- V263 · Área do funcionário no celular (desenho p. 264: "Ponto, holerite, férias e pedidos. Só os dados dele.")
-- 14/12/2026 · aprovado pelo Jeferson ("Você tem meu aval para fazer.")
--
-- Só ACRESCENTA: nenhuma função, regra, tabela ou dado que já existe é trocado, apagado ou convertido.
--  1. Coleção nova "dpPortal" (módulo dp, não agrupada), com dois tipos de documento:
--       acesso  {tipo:'acesso', funcionarioId, userId, situacao, usuario}   id = 'ac_' || funcionarioId
--               liga o login de um funcionário ao cadastro dele. Só o administrador liga, troca ou tira.
--       pedido  {tipo:'pedido', pedido:'vale'|'atestado'|'mensagem'|'ciencia_ferias', funcionarioId, st, ...}
--               criado só pelas funções do celular; o DP responde (situação, resposta) e nada é apagado.
--  2. seg.eh_func_portal(): login ligado a um funcionário (acesso ativo) que NÃO é administrador e NÃO tem
--     nenhuma permissão no sistema (seg.permissoes). Um login de escritório que também é funcionário continua
--     com o sistema inteiro, como sempre (a regra nova não vale para ele).
--  3. Para esse login: não lê nenhum documento pelo acesso direto (política restritiva nova em public.docs),
--     não grava nada direto (gatilho novo docs_ab_func_portal_nao_grava) e só abre os arquivos que ele mesmo
--     enviou (política restritiva nova nos anexos). Tudo o que ele vê e grava passa pelas funções jb_func_*,
--     que conferem a sessão e o funcionário no servidor e só devolvem os dados dele.
--  4. As funções só LEEM as coleções do DP (funcionarios, diario, pontoMarcacoes, horasExtras, producao,
--     folhas, ferias, config/empresa) e só GRAVAM na coleção nova dpPortal. A folha não é recalculada: o
--     holerite vem dos itens gravados no fechamento (folha fechada ou paga, com detalhe por pessoa).
--
-- Reversão: 20261214120000_portal_funcionario.down.sql (tira políticas, gatilhos e funções novas e a linha de
-- seg.colecoes). Os documentos gravados em dpPortal ficam guardados.
-- Antes de aplicar: select seg.fazer_copia();
-- =====================================================================================================

-- 1. coleção nova ----------------------------------------------------------------------------------------
insert into seg.colecoes (raiz, modulo, agrupada, tipo, auditar) values ('dpPortal', 'dp', false, 'dados', true)
on conflict (raiz) do nothing;

-- 2. quem é o funcionário deste login --------------------------------------------------------------------
-- documento de acesso ativo ligado a este login (o mais antigo, se por engano houver dois)
create or replace function seg.func_acesso() returns jsonb
language sql stable security definer set search_path = '' as $$
  select d.dados || jsonb_build_object('_doc', d.id) from public.docs d
   where d.colecao = 'dpPortal' and d.dados->>'tipo' = 'acesso'
     and d.dados->>'userId' = (select auth.uid())::text
     and coalesce(d.dados->>'situacao', 'Ativo') = 'Ativo'
   order by d.criado_em, d.id limit 1
$$;

-- login só do celular do funcionário: ligado a um funcionário, sem administrador e sem permissão no sistema
create or replace function seg.eh_func_portal() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and exists (select 1 from public.docs d
                  where d.colecao = 'dpPortal' and d.dados->>'tipo' = 'acesso'
                    and d.dados->>'userId' = (select auth.uid())::text
                    and coalesce(d.dados->>'situacao', 'Ativo') = 'Ativo')
     and not exists (select 1 from seg.perfis p where p.user_id = (select auth.uid()) and p.admin)
     and not exists (select 1 from seg.permissoes x where x.user_id = (select auth.uid()) and (x.ler or x.criar or x.editar or x.excluir))
$$;

-- para a nuvem levar o funcionário direto para a página dele
create or replace function public.jb_func_sou() returns boolean
language sql stable security definer set search_path = '' as $$
  select seg.liberado() and seg.eh_func_portal()
$$;

-- 3. fora do acesso direto: não lê documentos, não grava, e só abre os próprios arquivos ------------------
create policy docs_func_portal_nao_le on public.docs as restrictive for select to authenticated
  using (not (select seg.eh_func_portal()));

create policy jb_anexos_func_portal on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'anexos' or not (select seg.eh_func_portal()) or owner_id = (select auth.uid())::text);

create or replace function seg.func_portal_nao_grava() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('jb.func_rpc', true), '') <> 'on' and seg.eh_func_portal() then
    raise exception 'Este login é da área do funcionário: use a página do funcionário no celular.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- "ab" no nome: dispara logo depois do gatilho do motorista e antes dos outros (a mensagem certa aparece primeiro)
create trigger docs_ab_func_portal_nao_grava before insert or update or delete on public.docs
  for each row execute function seg.func_portal_nao_grava();

-- 4. proteção da coleção nova: só o administrador liga o login; pedido só nasce pelo celular; nada é apagado --
create or replace function seg.func_portal_proteger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_sis boolean := auth.uid() is null or coalesce(current_setting('jb.func_rpc', true), '') = 'on';
  v_adm boolean := exists (select 1 from seg.perfis p where p.user_id = auth.uid() and p.admin and p.ativo);
  v_resp text[] := array['st', 'resposta', 'respondidoEm', 'respondidoPor', 'valeId', 'hist', 'alteradoEm', 'alteradoPor'];
  v_tipo text; v_uid text; v_fid text;
begin
  if tg_op = 'DELETE' then
    if not v_sis then raise exception 'Acessos e pedidos da área do funcionário não são apagados.' using errcode = '42501'; end if;
    return old;
  end if;
  v_tipo := coalesce(new.dados->>'tipo', '');
  if v_tipo = 'acesso' or (tg_op = 'UPDATE' and coalesce(old.dados->>'tipo', '') = 'acesso') then
    if not (v_sis or v_adm) then
      raise exception 'Só o administrador liga, troca ou tira o login do funcionário.' using errcode = '42501';
    end if;
    if v_tipo <> 'acesso' then raise exception 'dados inválidos' using errcode = '22023'; end if;
    v_fid := coalesce(new.dados->>'funcionarioId', '');
    if new.id <> ('ac_' || v_fid) or not exists (select 1 from public.docs f where f.colecao = 'funcionarios' and f.id = v_fid) then
      raise exception 'Funcionário não encontrado para este login.' using errcode = '22023';
    end if;
    v_uid := nullif(new.dados->>'userId', '');
    if v_uid is not null then
      if seg.uuid_ou_nulo(v_uid) is null or not exists (select 1 from seg.perfis p where p.user_id = seg.uuid_ou_nulo(v_uid)) then
        raise exception 'Login não encontrado.' using errcode = '22023';
      end if;
      if exists (select 1 from public.docs d where d.colecao = 'dpPortal' and d.id <> new.id and d.dados->>'tipo' = 'acesso'
                   and d.dados->>'userId' = v_uid) then
        raise exception 'Este login já está ligado a outro funcionário.' using errcode = '22023';
      end if;
    end if;
    return new;
  end if;
  if v_tipo = 'pedido' or (tg_op = 'UPDATE' and coalesce(old.dados->>'tipo', '') = 'pedido') then
    if v_sis then return new; end if;
    if tg_op = 'INSERT' then
      raise exception 'Os pedidos são feitos pelo próprio funcionário, na página dele.' using errcode = '42501';
    end if;
    -- o DP só responde: situação, resposta e histórico; o que o funcionário pediu fica como veio
    if (old.dados - v_resp) is distinct from (new.dados - v_resp) then
      raise exception 'O pedido do funcionário não é alterado: responda com a situação e a resposta.' using errcode = '42501';
    end if;
    if coalesce(new.dados->>'st', '') not in ('aberto', 'aprovado', 'recusado', 'atendido', 'registrado') then
      raise exception 'Situação inválida.' using errcode = '22023';
    end if;
    return new;
  end if;
  if not (v_sis or v_adm) then raise exception 'dados inválidos' using errcode = '22023'; end if;
  return new;
end $$;

create trigger docs_func_portal_proteger_iu before insert or update on public.docs for each row
  when (split_part(new.colecao, '/', 1) = 'dpPortal') execute function seg.func_portal_proteger();
create trigger docs_func_portal_proteger_d before delete on public.docs for each row
  when (split_part(old.colecao, '/', 1) = 'dpPortal') execute function seg.func_portal_proteger();

-- 5. utilidades ------------------------------------------------------------------------------------------
-- o funcionário deste login (cadastro existente, não desligado); usado por todas as funções do celular
create or replace function seg.func_eu() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a jsonb; f jsonb;
begin
  if not seg.liberado() then raise exception 'sessão encerrada ou inválida' using errcode = '28000'; end if;
  a := seg.func_acesso();
  if a is null then raise exception 'Este login não está ligado a um funcionário.' using errcode = '42501'; end if;
  select d.dados into f from public.docs d where d.colecao = 'funcionarios' and d.id = a->>'funcionarioId';
  if f is null then raise exception 'Seu cadastro não foi encontrado. Procure o DP.' using errcode = '42501'; end if;
  if coalesce(f->>'situacao', '') = 'Desligado' then
    raise exception 'Seu cadastro não está mais ativo. Procure o DP.' using errcode = '42501';
  end if;
  return f || jsonb_build_object('id', a->>'funcionarioId');
end $$;

create or replace function seg.func_mes(p jsonb) returns text
language sql stable set search_path = '' as $$
  select case when coalesce(p->>'mes', '') ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then p->>'mes'
              else to_char(seg.desp_agora(), 'YYYY-MM') end
$$;

create or replace function seg.func_num(v jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number' then (v#>>'{}')::numeric
              when jsonb_typeof(v) = 'string' and (v#>>'{}') ~ '^-?[0-9]+([.][0-9]+)?$' then (v#>>'{}')::numeric end
$$;

-- 6. funções do celular ----------------------------------------------------------------------------------
-- quem ele é (nome, matrícula, cargo, setor, jornada), a empresa e as cores do sistema
create or replace function public.jb_func_eu() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare f jsonb; v_emp jsonb; v_tema jsonb;
begin
  f := seg.func_eu();
  select jsonb_strip_nulls(jsonb_build_object('nome', coalesce(nullif(d.dados->>'fantasia', ''), d.dados->>'razao'), 'razao', d.dados->>'razao', 'cnpj', d.dados->>'cnpj'))
    into v_emp from public.docs d where d.colecao = 'config' and d.id = 'empresa';
  select jsonb_build_object('p', d.dados->'tema'->>'p', 'm', d.dados->'tema'->>'m') into v_tema
    from public.docs d where d.colecao = 'config' and d.id = 'aparencia';
  perform seg.tocar_sessao();
  return jsonb_build_object(
    'funcionario', jsonb_strip_nulls(jsonb_build_object('id', f->>'id', 'nome', f->>'nome', 'matricula', nullif(f->>'matricula', ''),
      'cargo', nullif(f->>'cargo', ''), 'setor', nullif(f->>'setor', ''), 'admissao', nullif(f->>'admissao', ''), 'situacao', f->>'situacao',
      'entrada', nullif(f->>'entrada', ''), 'saida', nullif(f->>'saida', ''), 'intervalo', nullif(f->>'intervalo', ''))),
    'empresa', coalesce(v_emp, '{}'::jsonb), 'tema', v_tema,
    'hoje', seg.desp_agora()::date, 'hora', to_char(seg.desp_agora(), 'HH24:MI'));
end $$;

-- o ponto dele: marcações de hoje e do mês, faltas, horas extras e produção do mês (só o que está lançado)
create or replace function public.jb_func_ponto(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare f jsonb; v_fid text; v_mes text; v_ini text; v_fim text; v_hoje text := seg.desp_agora()::date::text;
  v_marc jsonb; v_dias jsonb; v_hj jsonb; v_he jsonb; v_prod jsonb; v_faltas jsonb;
begin
  f := seg.func_eu(); v_fid := f->>'id';
  v_mes := seg.func_mes(p); v_ini := v_mes || '-01'; v_fim := v_mes || '-31';
  -- marcações do relógio de ponto (ponto facial)
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('data', e.value->>'data', 'hora', e.value->>'hora', 'k', e.value->>'k',
           'origem', e.value->>'origem')) order by e.value->>'data', e.value->>'hora'), '[]'::jsonb)
    into v_marc
    from public.docs d, jsonb_each(d.dados->'items') e
   where d.colecao = 'pontoMarcacoes' and jsonb_typeof(d.dados->'items') = 'object' and jsonb_typeof(e.value) = 'object'
     and e.value->>'funcionarioId' = v_fid and coalesce(e.value->>'fase', '') <> 'teste'
     and (e.value->>'data') between v_ini and v_fim;
  -- dias lançados pelo DP (diário)
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('data', e.value->>'data', 'tipo', e.value->>'tipo',
           'entrada', nullif(e.value->>'entrada', ''), 'saidaIntervalo', nullif(e.value->>'saidaIntervalo', ''),
           'retornoIntervalo', nullif(e.value->>'retornoIntervalo', ''), 'saida', nullif(e.value->>'saida', ''))) order by e.value->>'data'), '[]'::jsonb)
    into v_dias
    from public.docs d, jsonb_each(d.dados->'items') e
   where d.colecao = 'diario' and jsonb_typeof(d.dados->'items') = 'object' and jsonb_typeof(e.value) = 'object'
     and e.value->>'funcionarioId' = v_fid and (e.value->>'data') between v_ini and v_fim;
  select jsonb_build_object(
      'justificadas', count(*) filter (where x->>'tipo' = 'Falta justificada'),
      'naoJustificadas', count(*) filter (where x->>'tipo' = 'Falta não justificada'))
    into v_faltas from jsonb_array_elements(v_dias) x;
  -- hoje (sempre o dia de hoje, mesmo olhando outro mês)
  select jsonb_build_object(
      'marcacoes', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('hora', e.value->>'hora', 'k', e.value->>'k')) order by e.value->>'hora')
         from public.docs d, jsonb_each(d.dados->'items') e
        where d.colecao = 'pontoMarcacoes' and jsonb_typeof(d.dados->'items') = 'object' and jsonb_typeof(e.value) = 'object'
          and e.value->>'funcionarioId' = v_fid and coalesce(e.value->>'fase', '') <> 'teste' and e.value->>'data' = v_hoje), '[]'::jsonb),
      'diario', (select jsonb_strip_nulls(jsonb_build_object('tipo', e.value->>'tipo', 'entrada', nullif(e.value->>'entrada', ''),
           'saidaIntervalo', nullif(e.value->>'saidaIntervalo', ''), 'retornoIntervalo', nullif(e.value->>'retornoIntervalo', ''), 'saida', nullif(e.value->>'saida', '')))
         from public.docs d, jsonb_each(d.dados->'items') e
        where d.colecao = 'diario' and jsonb_typeof(d.dados->'items') = 'object' and jsonb_typeof(e.value) = 'object'
          and e.value->>'funcionarioId' = v_fid and e.value->>'data' = v_hoje
        order by e.value->>'alteradoEm' desc nulls last limit 1))
    into v_hj;
  -- horas extras lançadas (aprovadas e aguardando aprovação)
  select jsonb_build_object(
      'aprovadas', coalesce(sum(seg.func_num(e.value->'horas')) filter (where e.value->>'situacao' in ('Aprovado', 'Processado na folha', 'Pago')), 0),
      'pendentes', coalesce(sum(seg.func_num(e.value->'horas')) filter (where e.value->>'situacao' = 'Pendente'), 0),
      'lancamentos', count(*) filter (where e.value->>'situacao' <> 'Rejeitado'))
    into v_he
    from public.docs d, jsonb_each(d.dados->'items') e
   where d.colecao = 'horasExtras' and jsonb_typeof(d.dados->'items') = 'object' and jsonb_typeof(e.value) = 'object'
     and e.value->>'funcionarioId' = v_fid and (e.value->>'data') between v_ini and v_fim;
  -- produção lançada no mês, por unidade
  select coalesce(jsonb_agg(jsonb_build_object('unidade', u, 'quantidade', q) order by u), '[]'::jsonb) into v_prod
    from (select coalesce(nullif(e.value->>'unidade', ''), 'unidade') u, sum(coalesce(seg.func_num(e.value->'quantidade'), 0)) q
            from public.docs d, jsonb_each(d.dados->'items') e
           where d.colecao = 'producao' and jsonb_typeof(d.dados->'items') = 'object' and jsonb_typeof(e.value) = 'object'
             and e.value->>'funcionarioId' = v_fid and (e.value->>'data') between v_ini and v_fim
           group by 1) s;
  perform seg.tocar_sessao();
  return jsonb_build_object('mes', v_mes, 'hoje', v_hoje, 'agora', to_char(seg.desp_agora(), 'HH24:MI'),
    'jornada', jsonb_strip_nulls(jsonb_build_object('entrada', nullif(f->>'entrada', ''), 'saida', nullif(f->>'saida', ''), 'intervalo', nullif(f->>'intervalo', ''))),
    'hojeDia', v_hj, 'marcacoes', v_marc, 'dias', v_dias, 'faltas', v_faltas, 'horasExtras', v_he, 'producao', v_prod);
end $$;

-- holerites: só das folhas já fechadas (ou pagas) com detalhe por pessoa; os valores são os gravados no fechamento
create or replace function public.jb_func_holerites() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare f jsonb; v jsonb;
begin
  f := seg.func_eu();
  select coalesce(jsonb_agg(h order by h->>'competencia' desc), '[]'::jsonb) into v from (
    select jsonb_strip_nulls(jsonb_build_object(
        'competencia', coalesce(nullif(d.dados->>'competencia', ''), d.id), 'situacao', d.dados->>'situacao',
        'fechadoEm', nullif(d.dados->>'fechadoEm', ''), 'pagoEm', nullif(d.dados->>'pagoEm', ''), 'legal', d.dados->'legal',
        'matricula', nullif(i->>'matricula', ''), 'cargo', nullif(i->>'cargo', ''), 'setor', nullif(i->>'setor', ''), 'forma', nullif(i->>'forma', ''),
        'diasTrab', i->'diasTrab', 'faltas', i->'faltas', 'qtdProd', i->'qtdProd',
        'fixo', i->'fixo', 'diarias', i->'diarias', 'producao', i->'producao', 'extras', i->'extras', 'noturno', i->'noturno',
        'insalubridade', i->'insalubridade', 'salFamilia', i->'salFamilia',
        'descFaltas', i->'descFaltas', 'descAtrasos', i->'descAtrasos', 'descVales', i->'descVales', 'descRefeicao', i->'descRefeicao',
        'jaPago', i->'jaPago', 'inss', i->'inss', 'irrf', i->'irrf', 'fgts', i->'fgts', 'baseInss', i->'baseInss',
        'bruto', i->'bruto', 'descontos', i->'descontos', 'liquido', i->'total')) h
      from public.docs d, jsonb_array_elements(case when jsonb_typeof(d.dados->'itens') = 'array' then d.dados->'itens' else '[]'::jsonb end) i
     where d.colecao = 'folhas' and coalesce(d.dados->>'situacao', 'Aberta') <> 'Aberta'
       and coalesce(d.dados->>'lancamentoPorTotal', 'false') <> 'true'
       and i->>'funcionarioId' = f->>'id'
     order by d.id desc limit 24) s;
  perform seg.tocar_sessao();
  return jsonb_build_object('holerites', v);
end $$;

-- férias: as atuais e as próximas (com volta, pagamento até 2 dias antes, aviso e ciência) e as últimas concluídas
create or replace function public.jb_func_ferias() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare f jsonb; v_hoje date := seg.desp_agora()::date; v_prox jsonb; v_ant jsonb;
begin
  f := seg.func_eu();
  select coalesce(jsonb_agg(x order by x->>'inicio'), '[]'::jsonb) into v_prox from (
    select jsonb_strip_nulls(jsonb_build_object('id', d.id, 'inicio', d.dados->>'inicio', 'fim', d.dados->>'fim', 'dias', d.dados->'dias',
        'situacao', d.dados->>'situacao', 'aquisitivoInicio', d.dados->>'aquisitivoInicio', 'aquisitivoFim', d.dados->>'aquisitivoFim',
        'volta', case when seg.data_ou_nulo(d.dados->>'fim') is not null then (seg.data_ou_nulo(d.dados->>'fim') + 1)::text end,
        'pagarAte', case when seg.data_ou_nulo(d.dados->>'inicio') is not null then (seg.data_ou_nulo(d.dados->>'inicio') - 2)::text end,
        'avisoEm', nullif(d.dados->>'avisoEm', ''),
        'ciencia', (select jsonb_build_object('em', c.dados->>'criadoEm', 'id', c.id) from public.docs c
                     where c.colecao = 'dpPortal' and c.dados->>'tipo' = 'pedido' and c.dados->>'pedido' = 'ciencia_ferias'
                       and c.dados->>'feriasId' = d.id and c.dados->>'funcionarioId' = f->>'id' order by c.criado_em limit 1))) x
      from public.docs d
     where d.colecao = 'ferias' and d.dados->>'funcionarioId' = f->>'id'
       and coalesce(d.dados->>'situacao', '') in ('Programada', 'Em gozo')
       and coalesce(seg.data_ou_nulo(d.dados->>'fim'), seg.data_ou_nulo(d.dados->>'inicio'), v_hoje) >= v_hoje - 1) s;
  select coalesce(jsonb_agg(x order by x->>'inicio' desc), '[]'::jsonb) into v_ant from (
    select jsonb_strip_nulls(jsonb_build_object('id', d.id, 'inicio', d.dados->>'inicio', 'fim', d.dados->>'fim', 'dias', d.dados->'dias',
        'situacao', d.dados->>'situacao')) x
      from public.docs d
     where d.colecao = 'ferias' and d.dados->>'funcionarioId' = f->>'id' and coalesce(d.dados->>'situacao', '') = 'Concluída'
     order by d.dados->>'inicio' desc limit 5) s;
  perform seg.tocar_sessao();
  return jsonb_build_object('proximas', v_prox, 'anteriores', v_ant, 'hoje', v_hoje);
end $$;

-- os pedidos dele (os últimos 100) e a situação de cada um
create or replace function seg.func_resumo_pedido(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', p->>'id', 'pedido', p->>'pedido', 'st', p->>'st', 'criadoEm', p->>'criadoEm',
    'valor', p->'valor', 'motivo', p->>'motivo', 'texto', p->>'texto', 'assunto', p->>'assunto', 'de', p->>'de', 'ate', p->>'ate',
    'foto', p->'foto', 'feriasId', p->>'feriasId', 'resposta', p->>'resposta', 'respondidoEm', p->>'respondidoEm'))
$$;

create or replace function public.jb_func_pedidos() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare f jsonb; v jsonb;
begin
  f := seg.func_eu();
  select coalesce(jsonb_agg(seg.func_resumo_pedido(x) order by x->>'criadoEm' desc), '[]'::jsonb) into v from (
    select d.dados x from public.docs d
     where d.colecao = 'dpPortal' and d.dados->>'tipo' = 'pedido' and d.dados->>'funcionarioId' = f->>'id'
     order by d.criado_em desc limit 100) s;
  perform seg.tocar_sessao();
  return jsonb_build_object('pedidos', v);
end $$;

-- fazer um pedido: vale, atestado (foto já enviada), mensagem ao DP ou ciência do aviso de férias.
-- O mesmo código enviado duas vezes não duplica. Até 20 pedidos por dia.
create or replace function public.jb_func_pedir(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare f jsonb; v_id text := coalesce(p->>'id', ''); v_tipo text := coalesce(p->>'pedido', ''); v_ex jsonb; v_r jsonb;
  v_agora text := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); v_hoje date := seg.desp_agora()::date;
  v_valor numeric; v_de date; v_ate date; v_foto jsonb; v_txt text; v_fer jsonb; v_n int;
begin
  f := seg.func_eu();
  if v_id !~ '^pd_[A-Za-z0-9]{10,40}$' then raise exception 'dados inválidos' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('jb-func-pedido:' || (f->>'id')));
  select d.dados into v_ex from public.docs d where d.colecao = 'dpPortal' and d.id = v_id;
  if v_ex is not null then
    if (v_ex->>'funcionarioId') is distinct from (f->>'id') then raise exception 'dados inválidos' using errcode = '22023'; end if;
    return seg.func_resumo_pedido(v_ex) || jsonb_build_object('repetido', true);
  end if;
  select count(*) into v_n from public.docs d
   where d.colecao = 'dpPortal' and d.dados->>'tipo' = 'pedido' and d.dados->>'funcionarioId' = f->>'id' and d.criado_em > now() - interval '1 day';
  if v_n >= 20 then raise exception 'Muitos pedidos hoje. Fale direto com o DP.' using errcode = '22023'; end if;

  v_r := jsonb_build_object('id', v_id, 'tipo', 'pedido', 'pedido', v_tipo, 'funcionarioId', f->>'id', 'funcionarioNome', f->>'nome',
    'userId', auth.uid()::text, 'st', 'aberto', 'criadoEm', v_agora, 'criadoPor', seg.meu_uid_app(),
    'hist', jsonb_build_array(jsonb_build_object('em', v_agora, 'acao', 'enviou pelo celular')));

  if v_tipo = 'vale' then
    begin v_valor := round((p->>'valor')::numeric, 2); exception when others then v_valor := null; end;
    if v_valor is null or v_valor <= 0 then raise exception 'Informe o valor do vale (maior que zero).' using errcode = '22023'; end if;
    if v_valor > 5000 then raise exception 'Valor alto demais para um vale. Fale com o DP.' using errcode = '22023'; end if;
    v_txt := left(btrim(coalesce(p->>'motivo', '')), 300);
    v_r := v_r || jsonb_strip_nulls(jsonb_build_object('valor', v_valor, 'motivo', nullif(v_txt, '')));
  elsif v_tipo = 'atestado' then
    begin v_de := (p->>'de')::date; exception when others then v_de := null; end;
    begin v_ate := coalesce((p->>'ate')::date, v_de); exception when others then v_ate := null; end;
    if v_de is null or v_ate is null then raise exception 'Informe o dia (ou os dias) do atestado.' using errcode = '22023'; end if;
    if v_ate < v_de then raise exception 'O último dia não pode ser antes do primeiro.' using errcode = '22023'; end if;
    if v_de < v_hoje - 60 or v_de > v_hoje + 30 then raise exception 'Confira a data do atestado.' using errcode = '22023'; end if;
    if v_ate - v_de > 120 then raise exception 'Confira os dias do atestado.' using errcode = '22023'; end if;
    v_foto := p->'foto';
    if jsonb_typeof(v_foto) <> 'object' or coalesce(v_foto->>'id', '') !~ '^[0-9a-f]{32}$' then
      raise exception 'Tire a foto do atestado.' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'anexos' and o.name = v_foto->>'id' and o.owner_id = auth.uid()::text) then
      raise exception 'A foto do atestado não chegou ao servidor. Tente enviar de novo.' using errcode = '22023';
    end if;
    v_foto := jsonb_build_object('id', v_foto->>'id', 'nome', left(coalesce(nullif(v_foto->>'nome', ''), 'atestado.jpg'), 80),
      'tipo', left(coalesce(nullif(v_foto->>'tipo', ''), 'image/jpeg'), 60),
      'tam', case when jsonb_typeof(v_foto->'tam') = 'number' then (v_foto->>'tam')::bigint else 0 end);
    v_txt := left(btrim(coalesce(p->>'texto', '')), 300);
    v_r := v_r || jsonb_strip_nulls(jsonb_build_object('de', v_de::text, 'ate', v_ate::text, 'dias', v_ate - v_de + 1, 'foto', v_foto, 'texto', nullif(v_txt, '')));
  elsif v_tipo = 'mensagem' then
    v_txt := left(btrim(coalesce(p->>'texto', '')), 1000);
    if length(v_txt) < 3 then raise exception 'Escreva a mensagem para o DP.' using errcode = '22023'; end if;
    v_r := v_r || jsonb_strip_nulls(jsonb_build_object('texto', v_txt, 'assunto', nullif(left(btrim(coalesce(p->>'assunto', '')), 80), '')));
  elsif v_tipo = 'ciencia_ferias' then
    select d.dados || jsonb_build_object('id', d.id) into v_fer from public.docs d
     where d.colecao = 'ferias' and d.id = coalesce(p->>'feriasId', '') and d.dados->>'funcionarioId' = f->>'id'
       and coalesce(d.dados->>'situacao', '') in ('Programada', 'Em gozo');
    if v_fer is null then raise exception 'Férias não encontradas para você.' using errcode = '22023'; end if;
    select d.dados into v_ex from public.docs d
     where d.colecao = 'dpPortal' and d.dados->>'tipo' = 'pedido' and d.dados->>'pedido' = 'ciencia_ferias'
       and d.dados->>'feriasId' = v_fer->>'id' and d.dados->>'funcionarioId' = f->>'id' limit 1;
    if v_ex is not null then return seg.func_resumo_pedido(v_ex) || jsonb_build_object('repetido', true); end if;
    v_r := v_r || jsonb_build_object('st', 'registrado', 'feriasId', v_fer->>'id', 'feriasInicio', v_fer->>'inicio', 'feriasFim', v_fer->>'fim',
      'texto', 'Declaro que recebi o aviso das minhas férias de ' || to_char(seg.data_ou_nulo(v_fer->>'inicio'), 'DD/MM/YYYY') ||
               ' a ' || to_char(seg.data_ou_nulo(v_fer->>'fim'), 'DD/MM/YYYY') || '.',
      'cienciaEm', v_agora, 'cienciaHora', to_char(seg.desp_agora(), 'DD/MM/YYYY HH24:MI'));
  else
    raise exception 'Escolha o tipo do pedido.' using errcode = '22023';
  end if;

  perform set_config('jb.func_rpc', 'on', true);
  insert into public.docs (colecao, id, dados, criado_por, atualizado_por) values ('dpPortal', v_id, v_r, auth.uid(), auth.uid());
  perform set_config('jb.func_rpc', '', true);
  perform seg.tocar_sessao();
  return seg.func_resumo_pedido(v_r) || jsonb_build_object('repetido', false);
end $$;

-- 7. administrador: logins ligados a funcionários e senha que vale direto ----------------------------------
create or replace function public.jb_func_logins() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not seg.eh_admin() then raise exception 'Somente administradores podem fazer isso.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('funcionarioId', d.dados->>'funcionarioId', 'userId', p.user_id, 'usuario', p.usuario,
      'ativo', p.ativo, 'bloqueado', p.bloqueado, 'trocarSenha', p.trocar_senha, 'ultimoAcesso', p.ultimo_acesso_em,
      'permissoes', (select count(*) from seg.permissoes x where x.user_id = p.user_id and (x.ler or x.criar or x.editar or x.excluir)),
      'admin', p.admin, 'situacao', coalesce(d.dados->>'situacao', 'Ativo')) order by p.usuario)
    from public.docs d join seg.perfis p on p.user_id::text = d.dados->>'userId'
   where d.colecao = 'dpPortal' and d.dados->>'tipo' = 'acesso'), '[]'::jsonb);
end $$;

create or replace function public.jb_func_senha_definitiva(p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_usuario text;
begin
  if not seg.eh_admin() then raise exception 'Somente administradores podem fazer isso.' using errcode = '42501'; end if;
  if not exists (select 1 from public.docs d where d.colecao = 'dpPortal' and d.dados->>'tipo' = 'acesso' and d.dados->>'userId' = p_user::text) then
    raise exception 'Este login não é de funcionário.' using errcode = '42501'; end if;
  select p.usuario into v_usuario from seg.perfis p where p.user_id = p_user and not p.admin
     and not exists (select 1 from seg.permissoes x where x.user_id = p.user_id and (x.ler or x.criar or x.editar or x.excluir));
  if v_usuario is null then raise exception 'Só vale para login de funcionário sem permissões no sistema.' using errcode = '42501'; end if;
  update seg.perfis set trocar_senha = false where user_id = p_user;
  return jsonb_build_object('ok', true, 'usuario', v_usuario);
end $$;

-- 8. só quem entrou chama (o mesmo padrão das outras funções do sistema) ------------------------------------
revoke execute on function public.jb_func_sou(), public.jb_func_eu(), public.jb_func_ponto(jsonb), public.jb_func_holerites(),
  public.jb_func_ferias(), public.jb_func_pedidos(), public.jb_func_pedir(jsonb), public.jb_func_logins(),
  public.jb_func_senha_definitiva(uuid) from public, anon;
grant execute on function public.jb_func_sou(), public.jb_func_eu(), public.jb_func_ponto(jsonb), public.jb_func_holerites(),
  public.jb_func_ferias(), public.jb_func_pedidos(), public.jb_func_pedir(jsonb), public.jb_func_logins(),
  public.jb_func_senha_definitiva(uuid) to authenticated, service_role;
