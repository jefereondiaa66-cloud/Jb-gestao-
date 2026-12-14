-- Reversão de 20261206211000_recuperacao_senha_email.sql: tira as funções e as duas tabelas da recuperação de senha.
-- ATENÇÃO: apaga os e-mails de recuperação cadastrados e os pedidos de link (nenhum outro dado do sistema).
-- O histórico de segurança (seg.eventos) é mantido.
drop function if exists public.jb_srv_rec_devolver(bigint);
drop function if exists public.jb_srv_rec_concluida(uuid, text);
drop function if exists public.jb_srv_rec_usar(text, text);
drop function if exists public.jb_srv_rec_pedir(text, text, text, int);
drop function if exists public.jb_srv_rec_email_mascara(uuid);
drop function if exists public.jb_srv_rec_email_retirar(uuid, uuid, text);
drop function if exists public.jb_srv_rec_email_definir(uuid, text, uuid, text);
drop table if exists seg.recuperacao_senha;
drop table if exists seg.recuperacao_email;
