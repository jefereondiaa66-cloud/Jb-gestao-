-- Reverte a V281 (vendedor vê só as vendas dele). Nenhum dado é apagado.
do $mig$
declare d text; i int; f int;
begin
  d := pg_get_functiondef('seg.raizes_legiveis()'::regprocedure);
  execute replace(d, 'and not (c.raiz in (''vendas'', ''orcamentos'') and seg.vendedor_restrito()) and c.raiz', 'and c.raiz');
  d := pg_get_functiondef('public.jb_compartilhados()'::regprocedure);
  i := position('  -- V281: vendedor vê' in d); f := position('  return jsonb_build_object(''parciais'', to_jsonb(v_parciais), ''docs'', v_docs);' in d);
  if i > 0 and f > i then execute left(d, i - 1) || substr(d, f); end if;
  d := pg_get_functiondef('seg.verificar_escrita(text,text,jsonb,jsonb)'::regprocedure);
  i := position('  -- V281: vendedor só cria' in d); f := position('  if c.agrupada then' in d);
  if i > 0 and f > i then execute left(d, i - 1) || substr(d, f); end if;
end $mig$;
drop trigger if exists docs_venda_numero on public.docs;
drop function if exists public.jb_venda_numero(text);
drop function if exists seg.venda_numerar();
drop function if exists seg.vendedor_restrito();
drop function if exists seg.venda_minha(text, jsonb);
drop function if exists seg.nome_vendedor(text);
delete from seg.config where chave = 'vendedores_so_proprias';
