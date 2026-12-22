# Extrato do fornecedor de lenha com o controle da planilha (V276, 21/12/2026)

Pedido do Jeferson: o item 2 do extrato do fornecedor fica igual ao controle que o setor já usa na planilha.

- Item 1 (entregas e quanto foi pago, de que forma) termina com o “Saldo final (falta pagar)”, embaixo dos ajustes (V277).
- Item 2 passa a ser “Todas as entregas e pagamentos, um a um”: Data, M³, Entrega, Descrição, Pagamento e Saldo
  depois de cada linha, em ordem de data (no mesmo dia, a entrega vem antes do pagamento).
- Usa a conta corrente do Financeiro (`CPL_LENHA.conta(fid).extrato`); o saldo da última linha é o “Falta pagar”
  (menos crédito, se houver). Entram também os pagamentos com combustível antigos, que a lista anterior não mostrava.
- Vale para todos os fornecedores: ver, PDF, imprimir e compartilhar. No celular cada lançamento cabe inteiro na tela.
- Só leitura: nenhum dado é gravado ou alterado. Para reverter, basta desfazer o commit.
- Teste: `node scripts/testar-lenha-saldo-forn.mjs`.
