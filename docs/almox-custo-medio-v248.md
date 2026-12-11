# V248 · Almoxarifado: custo médio sempre recalculado a cada compra (11/12/2026)

Pedido do Jeferson: olhar o estoque do Almoxarifado e a entrada, e "após a nova compra, sempre pelo custo médio".

## Como era (V247 e antes)

O custo médio de um item era a média de **todas** as compras com preço já feitas (valor ÷ quantidade, frete rateado), sem olhar:
- o que já saiu do estoque (compra antiga, já consumida, continuava pesando);
- o estoque que veio da contagem, sem compra (só com custo de referência). Na primeira compra com preço, a referência sumia e as
  unidades que já estavam lá passavam a valer o preço da compra.

Exemplo real (11/12/2026): Cola cimento, 2 un a R$ 75 de referência + compra de 4 un a R$ 170 → o sistema punha as 6 a R$ 170 (R$ 1.020,00).

## Como é agora

Custo médio ponderado **móvel**, item por item, na ordem das datas (no mesmo dia, pela hora do lançamento):

`novo custo = (saldo × custo atual + valor da compra) ÷ (saldo + quantidade comprada)`

- O valor da compra leva o frete rateado pelo valor de cada linha (igual a antes).
- Saída, devolução, ajuste, EPI, perda, empréstimo perdido e transferência não mudam o custo; só mudam o saldo.
- Sem compra com preço: vale o custo de referência do cadastro, e é ele que entra na média com a primeira compra.
- Estoque sem valor nenhum (custo 0) não dilui a compra: a compra vale para todo o saldo.
- Saldo zerado: a compra nova vale o preço novo.
- Entrada sem preço entra no saldo e fica valendo o custo do momento até alguém pôr o preço (V146 continua igual).
- Mesmo exemplo: 6 un a R$ 138,33 (R$ 830,00).

## O que NÃO mudou

- Nenhum registro do banco foi alterado. É só o cálculo (`calcAlm`, em `app/jb-gestao.html`).
- Requisição já gravada guarda o custo da hora; requisição nova grava o custo médio atual.
- Regras de "sem valor" (`semValorI`) e "só referência" (`valorSoRefI`, V247) continuam as mesmas (usam `eqc` e `ref`).
- A média antiga continua disponível em `estI(id).cmAcum`, só para conferência.

## Efeito nos dados reais de 11/12/2026 (conferido só por leitura)

- 399 itens, 257 com saldo; valor total R$ 64.723,64 → R$ 64.520,93 (menos R$ 202,71).
- Só 3 itens mudam hoje: Cola cimento (R$ 170,00 → R$ 138,33), Correia em V B-158 (R$ 70,00 → R$ 68,92) e Limpa contatos (R$ 23,71 → R$ 23,88).
- 145 itens (R$ 47.641,15) só têm custo de referência: entram na média na primeira compra.

## Teste

`node scripts/verificar.mjs almox-custo-medio` (9 cenários com dados fictícios, rodando o `calcAlm` real) e a bateria completa.

## Para desfazer

`git revert` do commit da V248 e publicar de novo.
