-- Reverte 20261206230000_motorista_acesso_simples (volta ao estado anterior; o defeito do 405 volta junto).
drop function if exists public.jb_desp_senha_definitiva(uuid);
alter function public.jb_mot_eu() stable;
alter function public.jb_mot_lista(jsonb) stable;
