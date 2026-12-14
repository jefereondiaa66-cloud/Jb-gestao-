# V216 · Foto do produto no cadastro e na entrada pela nota (08/12/2026)

Pedido: no cadastro de item novo da Entrada de compra e na entrada feita pela foto da nota, o produto
só entra no estoque depois de fotografado.

## O que mudou

- **Cadastrar item novo (Entrada de compra)** passa a ter o campo **Tirar foto do produto** (câmera do
  celular). No almoxarifado o item não grava sem a foto; em Cozinha e Limpeza a foto é opcional.
- **Entrada pela foto da nota (Lançamento por foto):** cada linha lida mostra o botão de foto do produto.
  Para confirmar, todo produto do almoxarifado precisa ter foto (o item que já tem foto no cadastro vale).
  A foto é enviada antes de qualquer registro ser criado: se falhar, nada fica lançado pela metade.
- O botão "novo item" de dentro da entrada abre o cadastro na própria página (sem trocar de tela) e a
  linha em branco já recebe o item criado.

## Não mudou

Ver estoque / Estoque-Produtos, Cozinha, Limpeza, Saldo em tabela, Itens e Grupos de materiais.

## Conferência dos indicadores

`scripts/testar-almox-indicadores.mjs` recalcula de forma independente saldo, custo médio (com frete
rateado), valor em estoque, os indicadores do Início do Almoxarifado, as parcelas do boleto (soma = total),
e confere que entrada sem compra não entra em "Compras de hoje". Roda na conferência automática.
