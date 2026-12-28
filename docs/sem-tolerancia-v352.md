# V352 · Controle de jornada sem tolerância (28/12/2026)

Pedido do dono: o horário é 07:00, 11:00, 13:00 e 17:24, sem tolerância.

- Bateu 07:01, aparece "Atraso de 1 min na entrada". Vale para o painel, a semana, o espelho, os relatórios, os avisos, a Gestão do ponto e o Diário.
- O dia só conta como cumprido com as 8h24 completas. Os motivos aparecem um a um: entrada, saída para o almoço, volta do almoço e fim do dia.
- Desconto no salário: continua o limite da CLT, art. 58, § 1º (até 5 min por batida e 10 no dia não podem ser descontados). Passou, conta tudo, sempre com aprovação do DP.
- Tempo a mais: nada mudou (a conferência do DP segue a regra de antes).
- Gestão do ponto e Diário: a regra nova vale nos dias com horário do Controle de jornada (desde 16/12/2026). Meses antigos ficam como estavam, e a folha deles não muda.
- Nenhum dado foi alterado: é só a conta.

Teste: `node scripts/testar-jornada.mjs` e `node scripts/testar-ponto-v326.mjs`. Voltar atrás: reverter o commit.
