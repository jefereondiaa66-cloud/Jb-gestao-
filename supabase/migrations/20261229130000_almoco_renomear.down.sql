-- Reversão de 20261229130000_almoco_renomear.sql: tira a função que edita o nome pela Cozinha.
-- Os nomes já corrigidos continuam como estão (o nome antigo fica em seg.auditoria e no histórico do cadastro).
-- Antes, publique uma versão do programa sem o lápis (anterior à V356).
drop function if exists public.jb_almoco_renomear(jsonb);
