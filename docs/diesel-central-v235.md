# V235 · Estoque central de diesel S10: Barro e Fábrica num estoque só (09/12/2026)

Pedido do Jeferson: o abastecimento do Barro (Setor do Barro) e o da Fábrica (Setor de Combustível) passam a ser
pontos de movimentação de UM estoque de diesel S10. Cada setor continua lançando e vendo o seu histórico.

## Auditoria antes da mudança (09/12/2026, só leitura no banco)

- Fábrica (item "Diesel S10" do Combustível): 778 L = saldo inicial 846 L (13/10) + 5 compras de 1.000 L + ajuste de
  +687 L (16/11, planilha) − 44 abastecimentos (5.755 L). A conta fecha lançamento por lançamento.
- Barro (tanque do barro, V210): 4.750 L = recebimento de 5.000 L (08/12, compra nº 1) − 250 L (09/12, retroescavadeira).
- A compra de 5.000 L está lançada uma vez só (no Barro); não está nas compras da Fábrica.
- Nenhum lançamento repetido, nenhum lançamento do Barro também na Fábrica; os abastecimentos da Fábrica sem máquina
  são "combustível para terceiros" com nome (nenhum sem identificação).
- Origem da divergência entre as telas: até a V234 o tanque do barro era um estoque SEPARADO por desenho (V210), não
  lançamento perdido. Por isso cada tela mostrava o seu número.
- Saldo inicial único: 778 + 4.750 = 5.528 L (a soma vale porque nenhum litro aparece nos dois lados). Falta a
  conferência física: o ajuste com a medição é feito pela tela "Conferência física" (abaixo), sem apagar nada.

## Como funciona

- O estoque central é o próprio item "Diesel S10" do Setor de Combustível. O histórico do diesel do Barro (recebimento,
  ajuste, estorno, consumo da extração, abastecimento de máquina) entra no saldo desse item; as entradas e saídas da
  Fábrica entram na conta do Barro. Nada é copiado de um setor para o outro.
- O saldo nunca é gravado: é a soma dos dois históricos. Todas as telas leem a mesma soma (Receber diesel, Abastecer
  máquina, Extração, Central do Barro, Início, Estoque, Abastecimentos e formulário do Combustível, tela central).
- Toda saída diz o setor. O lançamento da Fábrica guarda o saldo central antes e depois.
- Saldo negativo: no Barro, só administrador ou gerente, com motivo (conferido dia a dia no estoque central); na
  Fábrica, a regra de sempre (V112) sobre o mesmo saldo.
- Entrada repetida: comprar diesel S10 no Combustível com a mesma quantidade de um recebimento do Barro (±1 dia), ou
  o contrário, pergunta antes de gravar.
- Dois toques no botão não duplicam (regras de sempre). Gravação em conflito na ponte do Claude agora relê o documento
  do banco (ponte 4), para o lançamento feito ao mesmo tempo em outro aparelho aparecer na hora.
- Estorno e anulação continuam como antes (o registro fica, marcado); a conferência física vira um ajuste do item, com
  o antes, o depois e como foi medido.

## Telas

- Combustível › "Estoque central de diesel" (`#/dieselCentral`) e Barro › "Estoque central de diesel" (`#/barroDiesel`):
  indicadores (estoque compartilhado, última entrada, total de entradas, consumo do Barro, consumo da Fábrica, saldo do
  mês), consumo por setor em 6 meses, conciliação (de onde veio o saldo), tabela mês a mês, histórico dos dois setores
  com o saldo após cada lançamento, exportar e conferência física.
- Receber diesel (Barro): os mesmos indicadores e "Saldo central após" no histórico do Barro.
- Abastecer máquina (Barro) e Abastecimentos (Combustível): faixa com o saldo central e o consumo de cada setor no mês.
- Movimentações e relatórios do Combustível incluem as linhas do Barro (código `b:`), só leitura.

## Onde está

`app/jb-gestao.html`: blocos "V235" (motor depois de `faltaDsl`/`resumoDsl` no bloco V210; tela depois das rotas do
Barro; `saldos()`; `movsSetor()`; `movimentosV()`; Movimentações V151; ponte `jbcore-ponte-4`). `window.JB_DIESEL`.
Teste: `node scripts/construir.mjs && node scripts/testar-diesel-central.mjs` (os 6 testes do pedido e mais).

## Como desfazer

Sem migração e sem dado novo: reverter o commit (GitHub › Actions › "Reverter publicação"). Sem o item "Diesel S10"
no Combustível, o tanque do barro volta a ser separado, como na V210.
