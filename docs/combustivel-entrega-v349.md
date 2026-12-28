# V349: combustível da entrega, um lançamento só nas duas telas (28/12/2026)

Pedido do Jefferson: "tem duas coisas para a mesma função" (Despesa com combustível e Despesas de entrega); lançou em uma, tem que ir para a outra.

## O que muda para quem usa

- **Despesas de entrega** mostra tudo da entrega: combustível, manutenção, descarrego, diárias. **Despesa com combustível** mostra só o combustível, mais o
  que não é entrega (terceiros, administrativo, dono, lenha).
- O botão de lançar das duas abre a mesma janela, curta (9 campos), já com empresa, dinheiro, pago e Caixa. "Mais detalhes" abre preço por litro, km, quem
  pagou, conta e observações. Motorista não é obrigatório no combustível: basta o motorista, o caminhão ou o posto.
- **Já foi pago?** Pago na hora nasce pago no Financeiro. A aprovação faz a mesma pergunta.
- **Terceiros** (carro do dono, prestador): escolhido na janela, vai só para a Despesa com combustível.
- Corrigir ou cancelar vale nas duas e no Financeiro. Se foi pago na hora, o pagamento acompanha (no cancelamento fica estornado). Pagamento já identificado
  no banco continua travado: acerta pelo Financeiro.
- Nas duas listas, imprimir e compartilhar funcionam direto na linha.

## Abordagens consideradas

1. **Um registro, duas telas (escolhida).** O novo é gravado em `despEnt` e gera o compromisso `ft_<id>` de sempre. As telas leem os dois lados.
2. Copiar de uma para a outra: o valor entraria duas vezes no Financeiro e uma correção deixaria a cópia errada.
3. Juntar em uma tela só: quem lança só combustível perderia a tela rápida.

## Como funciona (sem migração, nada antigo é gravado de novo)

- `EXT()` (Despesas de entrega): linhas só de leitura com os compromissos da categoria *Combustível para entrega* sem `despEntId` (`fin`) e os abastecimentos
  da bomba para veículo de entrega (`bomba`, mesmo critério da V254). `TUDO()` = lançamentos + `EXT()`: painel, lista, totais, relatório e exportação.
- `combSemTitulo()` (Despesa com combustível): o combustível de `despEnt` ainda sem compromisso (aguardando conferência, adiantamento). O que tem compromisso
  aparece por ele. Assim cada um aparece uma vez.
- Viagens, conferência, pendências e **Controladoria** continuam só com os lançamentos de `despEnt`: nenhum valor entra de novo na DRE.
- Campos novos em `despEnt`: `pagoNaHora` e `contaId`. Valor, data ou categoria mudados no Financeiro atualizam a despesa; o compromisso dela não é excluído sozinho.
- Quem não confere combustível lança e fica aguardando conferência. O formato curto do Financeiro (V254) ficou para quem só tem acesso ao Financeiro.

Teste: `node scripts/testar-combustivel-entrega-v349.mjs`. Desfazer: reverter o commit (os lançamentos ficam; os novos continuam em Despesas de entrega e no Financeiro).
