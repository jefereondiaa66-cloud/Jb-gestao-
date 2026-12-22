-- Reverte 20261222200000_ponto_app.sql (o aplicativo JB Ponto para de funcionar; nenhuma marcação é apagada)
drop function if exists public.jb_pt_ligar(jsonb), public.jb_pt_dados(text, text), public.jb_pt_marcar(text, jsonb, int), public.jb_pt_diario(text, text), public.jb_pt_evento(text, jsonb, int),
  public.jb_pt_senha(text, text), public.jb_pt_sair(text), public.jb_srv_pt_foto(text), public.jb_pt_painel(), public.jb_pt_desligar(uuid), public.jb_pt_autorizar(uuid, boolean);
drop function if exists seg.pt_gere(), seg.pt_acrescentar(text, text, text, jsonb, uuid), seg.pt_entrar(text), seg.pt_cfg(), seg.pt_prestador(text), seg.pt_hash(text);
drop table if exists seg.pt_aparelhos, seg.pt_usuarios;
