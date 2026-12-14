# Estoque central de diesel S500 (V245)

Pedido do Jeferson (09/12/2026): a mesma integração do Diesel S10 (V235) para o
**Diesel S500** — um único estoque centralizado, compartilhado entre o Setor de
Extração de Barro e a Fábrica (Setor de Combustível). Toda entrada atualiza os dois
módulos, toda saída reduz o mesmo saldo, cada setor mantém o histórico e o consumo
individuais, e os dois sempre mostram exatamente o mesmo saldo disponível.

## Auditoria antes de implementar (banco real, 09/12/2026)

- **Fábrica — item "Diesel S500"**: entrada inicial de 1.008 L (22/10) + 5 compras de
  1.000 L (notas 407, 2, 425, 476 e 497) + ajustes (585 + 224 + 70) − consumos de
  5.739 L = **1.148 L**. Fecha lançamento por lançamento; sem duplicidade e sem
  lançamento no setor errado.
- **Barro**: só havia registros de S10 (compra 5.000, entrada 5.000, saída 250), todos
  já com `combustivel: 'Diesel S10'`. **Nenhum registro de S500.**
- **Conclusão**: nenhuma divergência a corrigir e nenhuma migração de dados necessária.
  O saldo único do S500 nasce sendo o saldo da Fábrica (1.148 L). Registro antigo sem o
  campo `combustivel` é tratado como S10 (`combDe`), preservando todo o histórico.

## Arquitetura: o mesmo motor, parametrizado pelo combustível

Em vez de duplicar o motor da V235, ele passou a rodar **por contexto de combustível**:

- `DSL_LISTA = ['Diesel S10', 'Diesel S500']` e `DSL_CTX` (contexto ativo; padrão S10).
- `comComb(c, fn)` / `comCombA(c, fn)` executam qualquer função no contexto de um
  combustível e restauram o anterior — todas as regras da V235 valem para os dois:
  guarda de entrada repetida, autorização de saldo negativo, conferência física,
  conciliação, linhas "b:" nas movimentações e relatórios da Fábrica.
- `combDe(x)` lê o combustível de um registro (campo ausente = S10); `dsl()` e
  `comprasDsl()` filtram pelo contexto; memos (`MEMO_DC`, `MEMO_D`, `MEMO_CT`)
  passam a ser por combustível.
- `JB_DIESEL.noEstoque()` devolve os DOIS combustíveis: o gancho de `saldos()` aplica o
  histórico do Barro de cada um sobre o item certo da Fábrica.
- Gravações do Barro (`entrada`, `ajuste`, `estorno`, `saida`, `compra`) carimbam
  `combustivel: DSL_CTX`.
- Saída sincronizada da extração: S10 usa `'sx-'+id`, S500 usa `'sx5-'+id` — uma por
  combustível, sem colisão.

## Telas

- **Chips S10 | S500** nas telas do diesel (estoque central, receber diesel, abastecer
  máquina, nova compra): um toque troca o combustível em qualquer tela.
- Títulos, indicadores, faixas e comprovantes dizem o combustível
  ("Estoque central · Diesel S500", "Consumido pelo Barro", etc.); a faixa do início
  mostra uma banda por combustível.
- **Extração do barro**: cada linha de máquina com "do tanque do barro" ganhou um
  seletor de combustível (S10 padrão, S500 opcional); o preço e a baixa do tanque saem
  do combustível da linha.
- O aviso de saldo e a autorização de saldo negativo da extração avaliam os dois
  combustíveis e mostram o pior caso, dizendo qual é.

## Correção encontrada pelos testes

`projDsl1` somava as linhas do tanque **sem filtrar o combustível**, então uma linha
S10 era avaliada também contra o saldo S500 (vazio) e bloqueava a extração com uma
falta fantasma. Corrigido: a projeção filtra `combLinha(m) === DSL_CTX`, igual a
`litrosTanque`.

## Testes

- `scripts/testar-diesel-central.mjs`: nova seção **6b (S500)** — recebimento no Barro
  aparece no item da Fábrica; abastecimento da Fábrica desconta do mesmo saldo;
  abastecimento de máquina do Barro marca o combustível; os dois setores mostram o
  MESMO saldo (1.200 L no cenário); e o S10 não se move com lançamentos de S500.
  Horas fixas do cenário trocadas para `00:0x` (o teste quebrava conforme a hora do
  dia). **59 aprovados, 0 falharam.**
- `scripts/testar-diesel-barro.mjs`: 184 aprovados, 0 falharam (inclui o seletor de
  combustível por linha e o `#rbComb` como seleção S10/S500).
- `scripts/verificar.mjs`: 165 de 165 (âncoras antigas atualizadas para os novos
  títulos por combustível).
- `scripts/testar-navegador.mjs` e `scripts/testar-navegacao.mjs`: tudo certo.
