# V200 · Excluir o que foi lançado no Estoque do Combustível (07/12/2026)

Pedido do Jeferson: ele fez lançamentos de teste no Setor de Combustível para ver se iam direto para o estoque
(foram) e não conseguiu apagá-los. Queria uma opção fácil de excluir o que foi lançado, com a data e a hora do
lançamento, e uma pergunta "tem certeza?" antes de apagar.

## O que mudou (Setor de Combustível › Estoque)

- **Aba "Entradas de produtos"**: cada entrada mostra "Lançada em 07/12/2026 às 15:02 · por Fulano" e ganhou o botão
  **Excluir** (ao lado de Completar/Editar).
- **Aba "Movimentações"**: cada linha mostra "Lançado em dd/mm/aaaa às hh:mm · por Fulano" e as linhas de entrada,
  ajuste, perda, transferência e abastecimento têm o botão **Excluir**. Clicar nele não abre o lançamento.
- **A pergunta** ("Tem certeza que deseja excluir?", botões "Cancelar" e "Sim, excluir") diz o que será apagado,
  quando e por quem foi lançado e como fica o saldo ("O saldo de Diesel S10 passa de 720 para 420 L").
- **Entrada que já foi usada não é apagada**: se o saldo ficasse negativo (parte da entrada já saiu), o sistema avisa
  e pede para excluir antes o que saiu depois (mesma regra do Almoxarifado).
- A hora vem de quando o lançamento foi gravado (`criadoEm`), no horário do aparelho. Se a data do lançamento for outra
  (lançado depois), a pergunta avisa.

## O que não mudou

- Nenhum dado novo e nenhuma migração. É a mesma exclusão de sempre (`apagar` + `preExcluirV51`): as mesmas permissões
  (no Combustível, só gerente ou administrador), as mesmas travas (acerto de lenha fechado, conta a pagar ligada ao
  abastecimento sai junto) e o histórico de alterações guarda quem excluiu e quando.
- Entrada que veio do Almoxarifado (ajuste "j:") continua sendo tratada pelo Almoxarifado: aqui não tem Excluir.
- Compras (nota de compra) continuam sendo excluídas na própria tela da compra.

## Onde está

- `app/jb-gestao.html`: bloco `V200` logo antes de `telaEstoqueCmbV` (funções `quandoLancouV200`, `efeitoEstoqueV200`,
  `excluirLancCombV200`, exportadas em `window.JB_EXCLUIR_V200`) e a própria tela `telaEstoqueCmbV` (as duas listas).
- Teste: `node scripts/construir.mjs && node scripts/testar-excluir-combustivel.mjs` (browser, banco simulado, só dados
  fictícios) e `node scripts/verificar.mjs`, grupo `excluir-combustivel`.

## Como desfazer

Reverter o commit desta versão (GitHub › Actions › "Reverter publicação"). Não há migração nem dado novo.
