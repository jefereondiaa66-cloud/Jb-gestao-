# V343 · Todos os lançamentos no mesmo padrão (26/12/2026)

Pedido do Jeferson, com foto das Movimentações do Combustível: "coloque uma tipografia padrão e todos os lançamentos ficam
padrão, porque tem um nome na frente, o outro está mais pro lado".

## A causa
Cada lançamento é uma grade separada, e a coluna do valor tinha a largura do valor daquela linha. Um valor comprido empurrava os
outros campos para a esquerda e um traço deixava tudo ir para a direita (até 164 px; 23 das 43 telas com lista em cartões).

## O que mudou (só aparência, no bloco `lista-cartoes`, vale para todos os setores)
- **Valor**: a coluna tem a largura do maior valor da lista e é medida de novo se um valor mudar de tamanho.
- **Detalhes**: a largura vem do que a coluna tem na lista toda; o nome do campo e o valor em dinheiro não se partem.
- **Altura**: os nomes dos campos ficam na mesma linha; a situação começa sempre no mesmo ponto (comprida, quebra em duas linhas).
- **Linhas sem os botões** guardam o mesmo espaço das que têm.
- **Nomes digitados TODOS EM MAIÚSCULA** aparecem com iniciais maiúsculas (regra `nomeProprio`, da V228), também no quadro
  "Lançamentos do setor" e nas linhas novas do Combustível (`JB_XL`). Siglas, estados, placas e códigos ficam. O que está gravado, os comprovantes e os relatórios não mudam.

- **Tela de notebook**: se faltar pouco espaço, a lista usa menos folga entre as colunas (`lc-justo`) antes de ir para o desenho compacto.

## Desempenho
As larguras são calculadas antes de mexer na tabela e gravadas uma vez só (`--lc-cols`); a montagem da lista leva o mesmo tempo de antes.

## O que não mudou
O celular, o desenho compacto e o modelo em forma de conta do Setor da Lenha (V338/V339) seguem com o mesmo desenho.

## Teste
`node scripts/construir.mjs && node scripts/testar-lista-colunas-v343.mjs`. Para reverter: voltar o commit da V343.
