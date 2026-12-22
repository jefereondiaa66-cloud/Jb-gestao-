-- Controle de jornada (V280, 22/12/2026)
-- O que faz: registra quatro coleções novas em seg.colecoes (só acrescenta; não altera nenhum dado existente)
--   jorCfg        horário de trabalho, início do controle, quem fica de fora e feriados locais  (módulo dp)
--   jorAjustes    justificativas, abonos, compensações e marcações esquecidas, por mês          (módulo dp)
--   jorDescontos  decisão do DP sobre cada desconto (tem valor em reais), por mês               (módulo folha)
--   jorFech       fechamento da jornada de cada mês                                             (módulo folha)
-- Antes de aplicar: select seg.fazer_copia();  (cópia nº 154, de 21/12/2026)
-- Reverter: rodar 20261222100000_seg_jornada.down.sql (os registros já gravados ficam em public.docs)
insert into seg.colecoes (raiz, modulo, agrupada, tipo, auditar) values
  ('jorCfg', 'dp', false, 'dados', true),
  ('jorAjustes', 'dp', true, 'dados', true),
  ('jorDescontos', 'folha', true, 'dados', true),
  ('jorFech', 'folha', false, 'dados', true)
on conflict do nothing;
