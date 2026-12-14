# V247 · Corrigir o valor de produto que só tem valor de referência (11/12/2026)

Pedido do Jeferson: não conseguia "colocar o preço na fita" cadastrada no Almoxarifado (Fita PET para arquear paletes).

## Causa

O produto tinha custo de referência de R$ 150 por rolo (pesquisa de preço na internet, 06/12), sem nenhuma compra
lançada com preço. Como tinha um valor, o sistema não o considerava "sem valor" e a ficha não mostrava o botão
"Pôr valor" (que só existe para produto sem valor). Com 100 rolos, o estoque mostrava R$ 15.000,00 sem avisar que
era estimativa. O único caminho era Editar cadastro › aba 2 · Reposição › "Custo de referência", difícil de achar.

## O que mudou

- Regra nova `valorSoRefI(item)`: o valor do produto é só o de referência (sem compra com preço e sem custo do Combustível).
  A regra de "sem valor" (`semValorI`) não mudou.
- Ficha do produto (Estoque / Produtos, Cozinha, Limpeza): nesse caso aparece o botão **Corrigir valor** e o custo médio e o
  valor em estoque ganham o aviso "(referência)".
- Janela do valor: abre com o valor de hoje já preenchido e a frase "Hoje vale R$ X por unidade (valor de referência…), não é
  preço de compra. Ponha o preço certo." Título "Corrigir o valor · produto".
- Ao salvar, o preço novo vira o custo de referência (como no "Pôr valor"), completa saídas antigas que ficaram sem valor, e a
  fonte antiga ("Pesquisa de preço na internet…") passa a "Valor informado no estoque em dd/mm/aaaa".
- Campo do valor na janela passou a usar a cor normal do texto (aparecia cinza, parecendo vazio).
- Produto com compra lançada com preço continua sem o botão: o valor dele vem da compra (corrige-se na própria compra).
- Nenhum registro do banco foi alterado.

## Teste

`node scripts/construir.mjs && node scripts/testar-almox-fita-valor-v247.mjs` (no navegador, banco simulado, só dados de exemplo)
e o bloco `almox-fita-valor` no `scripts/verificar.mjs`.

## Para desfazer

`git revert` do commit da V247 e publicar de novo.
