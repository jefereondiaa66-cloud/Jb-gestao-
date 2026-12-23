-- =====================================================================
-- V315 · Acesso que vê as vendas de vendedores escolhidos (23/12/2026, pedido do dono)
--
-- Para quem já vê só as próprias vendas (regra V281): o dono pode escolher, por acesso, de quais vendedores
-- essa pessoa também VÊ as vendas e os orçamentos. Gravar continua só no próprio nome (seg.verificar_escrita
-- segue usando seg.venda_minha). Nenhum dado existente é alterado.
--  1. seg.config 'vendas_visiveis_por_acesso': {"<código do acesso>": ["luiz", "osvaldo", ...]} (primeiro nome,
--     como seg.nome_vendedor). Os códigos ficam só no banco, nunca neste repositório.
--  2. seg.venda_visivel(): a venda é dela, ou o vendedor (vendedorNome / responsavelNome) está na lista dela.
--  3. jb_compartilhados() passa a entregar as vendas e os orçamentos por seg.venda_visivel().
-- Antes de aplicar: select seg.fazer_copia();
-- Reverter: rodar 20261223183000_seg_vendas_de_outros_vendedores.down.sql
-- =====================================================================

insert into seg.config (chave, valor, descricao) values
  ('vendas_visiveis_por_acesso', '{}'::jsonb, 'Por código de acesso: primeiro nome dos vendedores cujas vendas essa pessoa também vê (só leitura), além das próprias')
on conflict (chave) do nothing;

create or replace function seg.venda_visivel(p_raiz text, p_item jsonb)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select seg.venda_minha(p_raiz, p_item) or coalesce((
    select jsonb_typeof(p_item) = 'object'
       and coalesce(c.valor->p.uid_app, '[]'::jsonb) ? seg.nome_vendedor(case when p_raiz = 'orcamentos' then p_item->>'responsavelNome' else p_item->>'vendedorNome' end)
      from seg.perfis p, seg.config c
     where p.user_id = auth.uid() and c.chave = 'vendas_visiveis_por_acesso'), false)
$function$;

revoke all on function seg.venda_visivel(text, jsonb) from public, anon;

do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.jb_compartilhados()'::regprocedure);
  if position('venda_visivel' in d) = 0 then
    if position('seg.venda_minha(''vendas'', e.value)' in d) = 0 or position('seg.venda_minha(''orcamentos'', r.dados)' in d) = 0 then
      raise exception 'jb_compartilhados mudou';
    end if;
    d := replace(d, 'seg.venda_minha(''vendas'', e.value)', 'seg.venda_visivel(''vendas'', e.value)');
    d := replace(d, 'seg.venda_minha(''orcamentos'', r.dados)', 'seg.venda_visivel(''orcamentos'', r.dados)');
    execute d;
  end if;
end $mig$;
