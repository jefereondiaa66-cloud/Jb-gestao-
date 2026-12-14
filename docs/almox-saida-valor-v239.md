# V239 · Valor da requisição de saída do Almoxarifado (09/12/2026)

Pedido do Jeferson: na requisição de saída o valor aparecia ao lançar (ex.: aditivo, R$ 15 × 4 = R$ 60), mas
depois de salva só aparecia a quantidade.

## Causa

A requisição guarda, em cada linha, o custo do produto no momento da saída (`custoUnit` e `custoTotal`).
O aditivo saiu em 03/12, quando ainda não tinha preço: a linha foi gravada com custo 0. O preço de referência
(R$ 15) entrou depois por fora da tela "Pôr o valor", que é a rotina que completa as saídas antigas sem valor.
Resultado: o formulário novo mostrava R$ 15 × 4, mas a requisição gravada continuava em R$ 0,00.

## O que mudou

- Regra única `custoLinhaSaida(l)` (também em `window.JB_CUSTO_SAIDA`):
  - custo gravado maior que zero: vale o gravado (não muda nada do que já tinha valor);
  - sem custo gravado (0 ou vazio): vale o custo médio de hoje do produto (compra com preço ou custo de referência);
  - a parte que saiu do estoque do Combustível (`qtdSetor`) não entra nessa regra;
  - produto sem nenhum preço continua "sem valor".
- Usada em todas as leituras: lista de requisições, detalhe, requisição para assinar, requisição semanal,
  Movimentações, histórico de lançamentos, relatório de consumo, Controladoria (custos do mês) e peças da máquina.
- No detalhe, quando o valor vem do custo de hoje, aparece "pelo custo atual do produto".
- Editar e salvar uma requisição antiga com custo 0 grava o custo de hoje (antes copiava o 0).
- Nenhum registro do banco foi alterado.

## Teste

`node scripts/construir.mjs && node scripts/testar-almox-saida-valor.mjs` (no navegador, banco simulado) e o
bloco "Valor da requisição de saída (V239)" no `scripts/verificar.mjs`.

## Como desfazer

Reverter o commit desta versão (`git revert <commit>`) e publicar de novo. Como nada foi gravado no banco,
não há dado para voltar.
