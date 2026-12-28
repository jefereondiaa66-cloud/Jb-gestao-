-- Reversão da V347 (histórico do Controller Virtual). Apaga SÓ o que a migração criou: nenhuma tabela, dado ou função
-- que já existia depende destes objetos. As conversas guardadas são perdidas; faça uma cópia antes se quiser mantê-las.
drop function if exists public.jb_ctlia(text, jsonb);
drop schema if exists ctlia cascade;
