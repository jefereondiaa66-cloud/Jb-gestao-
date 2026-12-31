-- Reversão de 20261230230000_seg_particular.sql. Os registros da coleção "part" e as permissões continuam no banco (só o administrador lê).
do $$
declare v text := pg_get_functiondef('public.jb_admin_auditoria(integer,bigint,text,text)'::regprocedure);
begin
  execute replace(v, E'\n        and (v_admin or split_part(colecao, ''/'', 1) <> ''part'' or seg.pode(''particular'', ''ler''))', E'\n        and (v_admin or split_part(colecao, ''/'', 1) <> ''part'')');
end $$;
drop policy if exists jb_anexos_particular on storage.objects;
create policy jb_anexos_particular on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'anexos' or (select seg.eh_admin()) or not seg.anexo_particular(name));
update seg.permissoes set ler = false, criar = false, editar = false, excluir = false where modulo = 'particular';
