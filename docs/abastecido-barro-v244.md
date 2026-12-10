# Abastecido em: Veículo da extração do barro (V244)

Pedido do Jeferson (09/12/2026): no Setor de Combustível, ao lançar um abastecimento,
a opção **Abastecido em** ganha **"Veículo da extração do barro"** — e vale para os
dois diesels, o S500 e o S10.

## O que mudou

- Nova constante `VEIC_BARRO = 'Veículo da extração do barro'` (também em `window.VEIC_BARRO`),
  logo depois de `VEIC_EMP`.
- A opção entra na lista do campo **Abastecido em** (formulário e filtro da lista), entre
  "Máquina da fábrica" e "Veículo da empresa".
- Com ela escolhida, o campo **Máquina/veículo** mostra só os locais com
  `setorTrabalho === 'Barro'` (as máquinas da extração: caçambas e retroescavadeira).
- "Máquina da fábrica" passa a **excluir** essas máquinas do Barro, para não haver
  lançamento ambíguo — cada máquina aparece numa opção só.
- Ao trocar o "Abastecido em", a máquina escolhida é limpa quando não combina com a
  nova opção (regra antiga estendida ao Barro).
- O texto de ajuda do campo explica: vale para os dois diesels (S500 e S10) e o
  abastecimento entra sozinho no custo da extração do dia (regra de 29/11: o diesel das
  máquinas do barro continua na linha "Combustível" da DRE; o custo da extração puxa os
  abastecimentos por máquina + data automaticamente — nada disso mudou).

## O que NÃO mudou

- Nenhum mapeamento de custo: a DRE e o custo da extração continuam como estavam.
- Nenhum dado existente foi alterado; lançamentos antigos continuam válidos.

## Verificações

`scripts/verificar.mjs`, grupo `[abastecido-barro]`: constante, ordem das opções,
filtro das máquinas do Barro, exclusão na "Máquina da fábrica", regra de limpeza e
texto de ajuda.
