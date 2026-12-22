-- Reversão do Controle de jornada (V280). Os registros continuam em public.docs; só deixam de ser entregues às telas.
delete from seg.colecoes where raiz in ('jorCfg', 'jorAjustes', 'jorDescontos', 'jorFech');
