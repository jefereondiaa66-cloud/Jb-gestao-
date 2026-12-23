-- Reverte V315: jb_compartilhados volta a entregar só as vendas e os orçamentos da própria pessoa.
-- A lista em seg.config fica guardada (não é apagada) e deixa de valer.
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.jb_compartilhados()'::regprocedure);
  if position('venda_visivel' in d) > 0 then
    d := replace(d, 'seg.venda_visivel(''vendas'', e.value)', 'seg.venda_minha(''vendas'', e.value)');
    d := replace(d, 'seg.venda_visivel(''orcamentos'', r.dados)', 'seg.venda_minha(''orcamentos'', r.dados)');
    execute d;
  end if;
end $mig$;
drop function if exists seg.venda_visivel(text, jsonb);
