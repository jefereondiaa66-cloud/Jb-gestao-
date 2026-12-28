# V350 · Perda de combustível num toque (28/12/2026)

Pedido do dono: "só um botão discretamente: perdeu o diesel, combustível tal, como perdeu, pronto."

- **Botão "Lançar perda"** no início do Setor de Combustível, sem fundo, logo abaixo dos lançamentos. Com perda no mês, mostra o valor ao lado.
- **Janela curta:** o que perdeu (S10, S500, gasolina, ou óleo, graxa e Arla), quanto, dia (vem hoje) e como perdeu (Vazou, Derramou, Furto ou sumiço, Contaminou, Outro). Escrever o que aconteceu
  é opcional, menos em "Outro".
- **É o mesmo lançamento que já existia** (`estoqueMov`, tipo Perda, antes só em Estoque › Mais lançamentos): mesmas permissões, conferência de saldo, histórico, comprovante e Excluir. A Central de
  lançamentos, o menu e Estoque › Mais lançamentos › Perda abrem a mesma janela.
- **Valor perdido** = litros × custo do litro do momento (o mesmo do abastecimento), gravado em `custoUnit` e `custoTotal`.
- **Onde aparece:** Movimentações, Relatório diário ("Perdeu" e "Perdas no mês"), Resumo do dia, Relatórios › Saídas e Controladoria.
- **Controladoria (V351, decisão do dono em 28/12/2026):** é despesa do mês, em Despesas administrativas › Perda de combustível. Baixa o lucro e não entra no custo de produção nem no custo do
  milheiro. A tela Perdas (e o PDF dela) lista dia, produto, quantidade, motivo e valor, e diz se entrou na DRE. Mês fechado ou com Despesas administrativas digitada à mão não muda: a tela avisa.

Não entra no Financeiro (o combustível já foi pago na compra) nem no custo do abastecimento. Perda antiga, sem valor gravado, continua sem valor. Não há migração.
Desfazer: reverter o commit. Teste: `node scripts/testar-perda-combustivel-v350.mjs`.
