# V283 · Produção no padrão da planilha diária (22/12/2026)

Módulos do setor na ordem da planilha: Relatório diário, Maromba, Secador, Enforna, Queima, Desenforna, Tijolos prontos e Embarcado.

- **Embarcado** (`#/pembarque`): lançamento por caminhão ou motorista, em milheiros. É gravado em `prodFab` como `tipo: 'pronto'`,
  `mov: 'Saída'`, `embarque: true`; por isso baixa o pátio e aparece nas Movimentações, Consultas e relatórios sem conta nova.
  Não mexe em Vendas nem no Financeiro. Saldo insuficiente avisa, mas não trava.
- **Contagem de paletes** (`#/ppatio`, dentro de Tijolos prontos): `tipo: 'patio'`. Só conferência, não altera saldo.
- **Relatório diário** (`#/pdiario`): a planilha montada pelos lançamentos; imprime, PDF, Excel e compartilha. Dias da meta: sábado
  vale meio, domingo e feriado não contam (dezembro/2026: 24 dias, 16,5 até o dia 21, como na planilha).
- **Metas** novas em Configurações: enforna e embarque no mês.
- Sem migração no banco. Testes: `scripts/testar-producao-v283.mjs` e `verificar.mjs`. Reverter: desfazer o commit; os embarques
  gravados continuam contando como saída do tijolo pronto.
