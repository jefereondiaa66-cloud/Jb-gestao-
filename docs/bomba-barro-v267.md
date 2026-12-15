# V267 · Totalizador da bomba conta o abastecimento da retroescavadeira

Pedido do dono (15/12/2026): a retroescavadeira abastece na mesma bomba de diesel da fábrica, mas o totalizador do programa
só somava os abastecimentos lançados no Setor de Combustível. O que era lançado no Setor do Barro ficava de fora, e o contador
do programa andava atrás do contador da bomba.

## O que mudou

O totalizador de cada combustível (leitura de partida + abastecimentos depois dela) passa a somar também as saídas de
**abastecimento** do Setor do Barro (`DATA.barroDsl`, tipo `saida`, origem `abastecimento`) do mesmo combustível, feitas depois da
leitura de partida.

- Fica de fora: saída anulada, saída de extração (não passa pela bomba), entrada de diesel, outro combustível (S500 não soma no
  S10) e lançamento anterior à leitura de partida.
- É só leitura: nada é copiado nem gravado. Os litros continuam só no Barro e o estoque central do diesel não muda
  (a saída do Barro já abate do saldo único).
- Se o totalizador for digitado num abastecimento da fábrica, o contador continua pulando para o número digitado, como antes.
- Na tela **Conferência das bombas**, cada saída do Barro aparece como "Barro: <máquina>" e abre o abastecimento do Barro.
- No cadastro do produto e no painel do Combustível, o texto do total avisa quantos litros vieram do Barro.

## Reverter

Basta voltar o commit da V267. Nenhum dado foi criado ou alterado, então não há nada a desfazer no banco.

## Teste

`node scripts/testar-bomba-barro-v267.mjs` (no navegador, dados fictícios) e a verificação `bomba-barro` do `verificar.mjs`.
