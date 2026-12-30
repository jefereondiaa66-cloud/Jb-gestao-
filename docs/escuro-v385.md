# V385 · Modo escuro legível (30/12/2026)

O dono mandou a foto da tela "Novo abastecimento" num computador do Setor de Combustível: a janela saía com o meio branco, os campos pretos e os
nomes apagados ("fica com muita luz").

## Causa
O adaptador do tema (V68) troca as cores escritas direto no estilo (`color:#18181b`), mas não mexe em cor guardada numa variável própria
(`--v18-ink:#18181b`). A janela do lançamento (V218) e o comprovante guardam as cores assim, então no escuro uma parte mudava e a outra não.
Acontecia em qualquer modo escuro e em cores próprias com quadro escuro, nas 91 janelas de lançamento.

## O que mudou
Bloco `v385-escuro`, só cor, só na tela e só com `data-jbtema-modo=escuro`:
- **Janela do lançamento:** fundo, quadros, campos, nomes, avisos, partes, botões e abas saem de `--branco` (o quadro) e `--tinta` (a letra).
- **Em volta da janela:** a cor de fundo que a pessoa escolheu continua, só que apagada.
- **Comprovante:** letras e linhas claras em cima do papel escuro. O que sai impresso ou em PDF não muda.
- **Abas do topo**, menu dos pneus, busca da frota, contadores das Movimentações, requisição da semana, planilha de produção diária e links da
  Controladoria.
- **Ícone branco em botão colorido:** o adaptador deixava cinza; agora continua branco (`mapear`, propriedade `stroke`).

No modo claro nada muda. A escolha de cores de cada pessoa também não.

## Cor nova numa janela
Use as variáveis do tema. Se precisar de variável própria com cor fixa, ponha o par escuro no bloco; o `verificar.mjs` (grupo `escuro`) barra a
publicação quando falta um par de `--v18-*` ou `--cpv-*`.

## Teste
`node scripts/construir.mjs && node scripts/testar-escuro-v385.mjs`. Para voltar atrás, basta retirar o bloco `v385-escuro`.
