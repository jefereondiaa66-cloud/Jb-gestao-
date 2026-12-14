-- Reversão de 20261214120000_portal_funcionario.sql (V263 · Área do funcionário no celular)
-- Tira as duas políticas restritivas, os três gatilhos e as funções novas, e a coleção dpPortal de seg.colecoes.
-- Nenhuma função ou regra que já existia foi trocada pela migração, então não há nada para "voltar como era".
-- Os documentos gravados em dpPortal (acessos e pedidos) NÃO são apagados: ficam no banco, só deixam de ser usados.
-- Antes de rodar: select seg.fazer_copia();

drop policy if exists docs_func_portal_nao_le on public.docs;
drop policy if exists jb_anexos_func_portal on storage.objects;
drop trigger if exists docs_ab_func_portal_nao_grava on public.docs;
drop trigger if exists docs_func_portal_proteger_iu on public.docs;
drop trigger if exists docs_func_portal_proteger_d on public.docs;

drop function if exists public.jb_func_sou();
drop function if exists public.jb_func_eu();
drop function if exists public.jb_func_ponto(jsonb);
drop function if exists public.jb_func_holerites();
drop function if exists public.jb_func_ferias();
drop function if exists public.jb_func_pedidos();
drop function if exists public.jb_func_pedir(jsonb);
drop function if exists public.jb_func_logins();
drop function if exists public.jb_func_senha_definitiva(uuid);
drop function if exists seg.func_portal_nao_grava();
drop function if exists seg.func_portal_proteger();
drop function if exists seg.func_resumo_pedido(jsonb);
drop function if exists seg.func_num(jsonb);
drop function if exists seg.func_mes(jsonb);
drop function if exists seg.func_eu();
drop function if exists seg.eh_func_portal();
drop function if exists seg.func_acesso();
delete from seg.colecoes where raiz = 'dpPortal';
