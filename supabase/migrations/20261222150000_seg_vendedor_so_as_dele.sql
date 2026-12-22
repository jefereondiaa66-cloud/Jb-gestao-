-- =====================================================================
-- V281 · Vendedor vê só as vendas dele (22/12/2026, pedido do dono)
--
-- Quem: quem tem o perfil "Vendedor" e os vendedores citados pelo dono (seg.config 'vendedores_so_proprias'),
-- mesmo que o acesso seja criado com outro perfil. Administrador do sistema nunca entra na regra.
-- O que faz (nenhum dado existente é alterado):
--  1. seg.vendedor_restrito(): a pessoa desta sessão só vê o que é dela?
--  2. seg.venda_minha(): a venda (ou o orçamento) é dela? Pelo código do acesso ou pelo nome do vendedor,
--     para valerem também as vendas lançadas antes de ela ter acesso ("Luis" e "Luiz" são o mesmo).
--  3. As coleções vendas e orcamentos saem da leitura direta (e do tempo real) dessas pessoas e chegam por
--     jb_compartilhados() só com as delas.
--  4. seg.verificar_escrita(): elas só criam e alteram venda no próprio nome.
--  5. jb_venda_numero(): último número usado (vendas, orçamentos, carregamentos e recibos), sem mostrar as
--     vendas; e gatilho que nunca deixa duas vendas novas com o mesmo número.
-- Antes de aplicar: select seg.fazer_copia();
-- Reverter: rodar 20261222150000_seg_vendedor_so_as_dele.down.sql
-- =====================================================================

insert into seg.config (chave, valor, descricao) values
  ('vendedores_so_proprias', '["lennon","luiz","osvaldo"]'::jsonb, 'Primeiro nome dos vendedores que veem só as próprias vendas, qualquer que seja o perfil do acesso')
on conflict (chave) do nothing;

-- primeiro nome, sem acento; "Luis" = "Luiz"; "Vendedor Fulano" = "Fulano"
create or replace function seg.nome_vendedor(p text)
 returns text language sql immutable set search_path to ''
as $function$
  select case when n = 'luis' then 'luiz' else n end from (
    select split_part(regexp_replace(translate(lower(btrim(coalesce(p, ''))), 'áàâãéêíóôõúç', 'aaaaeeiooouc'), '^vendedora?\s+', ''), ' ', 1) as n) x
$function$;

create or replace function seg.vendedor_restrito()
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from seg.perfis p
     where p.user_id = auth.uid() and not p.admin
       and (exists (select 1 from public.docs d where d.colecao = 'acesso' and d.id = p.uid_app and d.dados->>'papel' = 'vendedor')
            or exists (select 1 from seg.config c where c.chave = 'vendedores_so_proprias' and c.valor ? seg.nome_vendedor(p.nome))))
$function$;

create or replace function seg.venda_minha(p_raiz text, p_item jsonb)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select coalesce((
    select case
        when p_item is null or jsonb_typeof(p_item) <> 'object' then false
        when x.cod = p.uid_app then true
        -- o código é de outro acesso: não é dela, mesmo com nome igual
        when exists (select 1 from seg.perfis o where o.uid_app = x.cod) then false
        else x.nome <> '' and x.nome = seg.nome_vendedor(p.nome) end
      from seg.perfis p,
           lateral (select case when p_raiz = 'orcamentos' then coalesce(p_item->>'responsavel', p_item->>'criadoPor')
                                else coalesce(p_item->>'vendedor', p_item->>'criadoPor') end as cod,
                           seg.nome_vendedor(case when p_raiz = 'orcamentos' then p_item->>'responsavelNome' else p_item->>'vendedorNome' end) as nome) x
     where p.user_id = auth.uid()), false)
$function$;

-- último número já usado (só o número)
create or replace function public.jb_venda_numero(p_tipo text)
 returns bigint language plpgsql stable security definer set search_path to ''
as $function$
declare n bigint;
begin
  if not seg.liberado() or not (seg.pode('vendas', 'criar') or seg.pode('vendas', 'editar') or seg.pode('paletes', 'criar')) then return 0; end if;
  if p_tipo = 'orcamentos' then
    select max((d.dados->>'numero')::bigint) into n from public.docs d
     where d.colecao = 'orcamentos' and coalesce(d.dados->>'numero', '') ~ '^[0-9]{1,15}$';
  elsif p_tipo = 'vendas' then
    select max((e.value->>'numero')::bigint) into n from public.docs d, jsonb_each(d.dados->'items') e
     where d.colecao = 'vendas' and jsonb_typeof(d.dados->'items') = 'object' and jsonb_typeof(e.value) = 'object'
       and coalesce(e.value->>'numero', '') ~ '^[0-9]{1,15}$';
  elsif p_tipo in ('cargas', 'recibos') then
    select max(y.num::bigint) into n from public.docs d, jsonb_each(d.dados->'items') e,
      lateral (select z->>(case p_tipo when 'cargas' then 'numero' else 'recibo' end) as num
                 from jsonb_array_elements(case when jsonb_typeof(e.value->(case p_tipo when 'cargas' then 'cargas' else 'pagamentos' end)) = 'array'
                                                then e.value->(case p_tipo when 'cargas' then 'cargas' else 'pagamentos' end) else '[]'::jsonb end) z) y
     where d.colecao = 'vendas' and jsonb_typeof(d.dados->'items') = 'object' and coalesce(y.num, '') ~ '^[0-9]{1,15}$';
  end if;
  return coalesce(n, 0);
end $function$;

-- venda nova com número já usado recebe o próximo (mesma ideia de seg.fin_numerar)
create or replace function seg.venda_numerar()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare a jsonb; b jsonb; k text; n bigint; v_usados bigint[]; v_max bigint;
begin
  b := new.dados->'items';
  if b is null or jsonb_typeof(b) <> 'object' then return new; end if;
  a := case when tg_op = 'UPDATE' then old.dados->'items' end;
  if a is null or jsonb_typeof(a) <> 'object' then a := '{}'::jsonb; end if;
  if not exists (select 1 from jsonb_each(b) e where jsonb_typeof(e.value) = 'object'
                   and coalesce(e.value->>'numero', '') ~ '^[0-9]{1,15}$' and jsonb_typeof(a->e.key) is distinct from 'object') then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('jb-venda-numero'));
  for k in select e.key from jsonb_each(b) e where jsonb_typeof(e.value) = 'object'
             and coalesce(e.value->>'numero', '') ~ '^[0-9]{1,15}$' and jsonb_typeof(a->e.key) is distinct from 'object' order by e.key loop
    n := (b->k->>'numero')::bigint;
    select array_agg(x.num) into v_usados from (
      select (e.value->>'numero')::bigint as num from public.docs d, jsonb_each(d.dados->'items') e
       where d.colecao = 'vendas' and d.id <> new.id and jsonb_typeof(d.dados->'items') = 'object'
         and jsonb_typeof(e.value) = 'object' and coalesce(e.value->>'numero', '') ~ '^[0-9]{1,15}$'
      union all
      select (e.value->>'numero')::bigint from jsonb_each(b) e
       where e.key <> k and jsonb_typeof(e.value) = 'object' and coalesce(e.value->>'numero', '') ~ '^[0-9]{1,15}$') x;
    if n = any(coalesce(v_usados, '{}'::bigint[])) then
      select max(u) into v_max from unnest(v_usados) u;
      b := jsonb_set(b, array[k, 'numero'], to_jsonb(v_max + 1));
    end if;
  end loop;
  new.dados := jsonb_set(new.dados, '{items}', b);
  return new;
end $function$;

create or replace trigger docs_venda_numero before insert or update on public.docs
  for each row when (new.colecao = 'vendas') execute function seg.venda_numerar();

-- acrescenta a regra às três funções que já existem, sem reescrever o resto (para se o trecho esperado mudou)
do $mig$
declare d text;
begin
  -- leitura direta e tempo real
  d := pg_get_functiondef('seg.raizes_legiveis()'::regprocedure);
  if position('vendedor_restrito' in d) = 0 then
    if position('and c.raiz <> ''data''' in d) = 0 then raise exception 'raizes_legiveis mudou'; end if;
    execute replace(d, 'and c.raiz <> ''data''', 'and not (c.raiz in (''vendas'', ''orcamentos'') and seg.vendedor_restrito()) and c.raiz <> ''data''');
  end if;
  -- entrega só as dela
  d := pg_get_functiondef('public.jb_compartilhados()'::regprocedure);
  if position('vendedor_restrito' in d) = 0 then
    if position('  return jsonb_build_object(''parciais'', to_jsonb(v_parciais), ''docs'', v_docs);' in d) = 0 then raise exception 'jb_compartilhados mudou'; end if;
    execute replace(d, '  return jsonb_build_object(''parciais'', to_jsonb(v_parciais), ''docs'', v_docs);', $novo$  -- V281: vendedor vê só as vendas e os orçamentos dele
  if seg.vendedor_restrito() then
    v_parciais := v_parciais || array['vendas', 'orcamentos'];
    if 'vendas' = any(v_mods) then
      for r in select d.colecao, d.id, d.dados from public.docs d where d.colecao = 'vendas' and jsonb_typeof(d.dados->'items') = 'object' order by d.id loop
        select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_itens
          from jsonb_each(r.dados->'items') e where seg.venda_minha('vendas', e.value);
        if v_itens <> '{}'::jsonb then
          v_docs := v_docs || jsonb_build_array(jsonb_build_object('colecao', r.colecao, 'id', r.id,
            'dados', (r.dados - 'items') || jsonb_build_object('items', v_itens)));
        end if;
      end loop;
      for r in select d.colecao, d.id, d.dados from public.docs d where d.colecao = 'orcamentos' order by d.id loop
        if seg.venda_minha('orcamentos', r.dados) then
          v_docs := v_docs || jsonb_build_array(jsonb_build_object('colecao', r.colecao, 'id', r.id, 'dados', r.dados));
        end if;
      end loop;
    end if;
    return jsonb_build_object('parciais', to_jsonb(v_parciais), 'docs', v_docs, 'soMinhasVendas', true);
  end if;

  return jsonb_build_object('parciais', to_jsonb(v_parciais), 'docs', v_docs);$novo$);
  end if;
  -- gravação
  d := pg_get_functiondef('seg.verificar_escrita(text,text,jsonb,jsonb)'::regprocedure);
  if position('vendedor_restrito' in d) = 0 then
    if position('  if c.agrupada then' in d) = 0 then raise exception 'verificar_escrita mudou'; end if;
    execute replace(d, '  if c.agrupada then', $novo$  -- V281: vendedor só cria e altera venda ou orçamento no próprio nome (antes e depois)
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

  if c.agrupada then$novo$);
  end if;
end $mig$;

revoke all on function seg.vendedor_restrito() from public, anon;
revoke all on function seg.venda_minha(text, jsonb) from public, anon;
revoke all on function seg.venda_numerar() from public, anon;
revoke all on function public.jb_venda_numero(text) from public, anon;
grant execute on function public.jb_venda_numero(text) to authenticated;
