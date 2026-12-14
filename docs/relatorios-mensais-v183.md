# V183 · Relatórios com o total de cada mês, em todos os setores (02/12/2026)

**Pedido do Jeferson:** no relatório de produção, a maromba só aparecia dia a dia. Ele quer um relatório
mensal com o total de cada mês, discriminado, e o mesmo nos outros setores.

## O que entrou

| Setor | Onde | Relatório novo |
|---|---|---|
| Produção | Relatório de produção (e na lista "Relatórios da produção" do Início) | **Produção da maromba por mês**: dias com produção, grades, bruta, perdas, líquida (tijolos e milheiros), horas efetivas, parado (falhas), tijolos/hora, média por dia e o pendente de confirmação |
| Produção | Relatório de produção | **Resumo da produção por mês**: maromba (líquido), enfornado, fornadas, desenfornado, produzido em milheiros, 1ª e 2ª qualidade, aproveitamento e lenha nos fornos; quadro "Perdas e pendências de cada mês" (maromba, secagem, desenforna, total e lançamentos pendentes) |
| Combustível | Relatórios do setor | **Consumo por mês e veículo ou máquina**: litros, lançamentos, custo estimado e custo médio por litro; quadros "Total de cada mês" e "Por mês e combustível" |
| Lenha | Relatórios do setor | **Consumo por mês e forno ou local**: quantidade (na unidade de cada lançamento), lançamentos e custo; quadros "Total de cada mês" e "Por mês e tipo de lenha" |
| Vendas | Relatórios do setor | **Vendas por mês (total de cada mês)**: vendas, bruto, descontos, fretes, devoluções, líquido, faturado, milheiros e tijolos, sempre um mês por linha |
| Almoxarifado / Cozinha | Relatórios do almoxarifado (primeiro da lista) | **Consumo e compras por mês**: requisições, devoluções, consumo pelo custo médio, entradas, total comprado, pago, em aberto e EPIs; quadro "Consumo de cada setor por mês" |
| Paletes | Relatórios de paletes (primeiro da lista) | **Movimentações por mês**: saídas para clientes, devolvidos (e quantos quebrados), quebras, descartes, cobrados e valor cobrado, comprados e consertados com o custo |
| Barro | Relatórios do barro (com a extração ligada) | **Extração por mês**: lançamentos, carradas, toneladas, frete, combustível, mão de obra, máquinas, outros, custo total e custo/t |
| Controle por grade | Relatórios do controle por grade | aba **Por mês**: grades na Enforna e na Desenforna, total de grades, empreitas do forno, total devido e total pago |
| Refeições (Cozinha) | Relatórios das refeições | aba **Por mês**: dias, pessoas, café, almoço e janta, e o valor a descontar; botão **Este ano** no período |

- Cada relatório tem a linha **Total** do período e sai igual em Visualizar, Imprimir, PDF, Excel e CSV.
- Relatório "por mês" aberto com período de um mês ou menos (Hoje, Ontem, Últimos 7 dias, **Este mês**)
  passa a mostrar **Este ano**. "Mês anterior" e "Escolher o mês" continuam: são o total daquele mês.
  Também abrem com o ano: "Consumo e compras por mês" (Lenha e Combustível), "9. Desempenho comercial
  mensal" e "Resultado e margem por mês" (Vendas), "Contas a pagar por mês" (Financeiro) e os mensais do Barro.
- Meses do relatório: do primeiro ao último mês com lançamento dentro do período; um mês do meio sem
  lançamento aparece zerado. Mês que o período pega só em parte vem avisado no nome, como o mês em andamento:
  "dezembro de 2026 (até 02/12)".
- No computador o nome do mês fica numa linha só; no celular a tabela vira cartões, um por mês.

## As contas são as de sempre (só leitura)
- Produção por mês = soma dos dias do relatório "Produção da maromba por dia" (`calcMar`, só confirmados).
- Resumo da produção por mês = `indicMes`, a mesma conta do "Comparativo: mês × mês anterior" e da tela
  Produção por mês. `indicMes(m)` sem período continua igual; com o período do relatório, só o pedaço do mês
  que está nele.
- Lenha e Combustível = os mesmos lançamentos e o mesmo custo estimado de "Abastecimentos" / "Consumo".
- Vendas por mês = "1. Vendas por período" sempre agrupado por mês (`relPeriodo(U,true)`).
- Almoxarifado = o mesmo consumo de "Consumo por setor" (requisições − devoluções pelo custo médio; a
  devolução entra no mês em que foi feita) e as mesmas compras de "Compras por fornecedor".
- Paletes = as regras do saldo (devolução = voltaram bons + quebrados; cobrança de venda cancelada não conta).
- Barro = `custoDe` de cada mês, os mesmos custos do relatório "dia a dia".
- Controle por grade = lançamentos não cancelados e pagamentos não estornados, com os filtros de setor e
  trabalhador da tela.
- Nada é gravado: os relatórios novos só leem.

## Código
- `app/jb-gestao.html`: `mesesDoPeriodoV` e `rotMesV` (junto de `periodoTxtV`), `relConsumoMesLocalV` e as
  entradas novas em `RELS_V`; `relPeriodo(U,porMes)`; marca `porMes` e o período do ano em `telaRelatorios`
  (e nos atalhos do Início da Produção); `indicMes(m,U)` e os dois relatórios em `RELS_P`; `REL_A` e
  `dadosRelAlm` (o consumo guarda a data `dt`); `REL_P` e `dadosRelPal`; `RELS` e `dadosRel` do Barro;
  `RELS`, `COLS_R`, `linhasRel` e `totaisRel` do Controle por grade; `dadosRel`, `colsRel` e a tela das
  Refeições; `<style id="relatorios-mensais-v183-css">`.
- Teste: `scripts/testar-relatorios-mensais.mjs` (conferência automática no GitHub) e a conferência
  `[relatorios-mensais]` do `verificar.mjs`.
