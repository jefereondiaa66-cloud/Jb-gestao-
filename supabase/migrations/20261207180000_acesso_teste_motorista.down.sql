-- Reversão de 20261207180000_acesso_teste_motorista.sql: tira as três funções e a tabela dos links de teste.
-- ATENÇÃO: apaga os links de teste e a contagem de uso (nenhum outro dado do sistema).
-- O histórico de segurança (seg.eventos) é mantido. A senha dos motoristas nunca foi tocada por esta migração.
drop function if exists public.jb_srv_teste_revogar(uuid, uuid);
drop function if exists public.jb_srv_teste_usar(text, text);
drop function if exists public.jb_srv_teste_criar(uuid, int, uuid);
drop table if exists seg.acesso_teste;
