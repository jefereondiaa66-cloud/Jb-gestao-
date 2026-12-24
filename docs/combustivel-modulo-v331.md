# V331: o Setor de Combustível inteiro com a mesma facilidade de consulta

Pedido do dono (24/12/2026): levar para todo o módulo de Combustível o padrão da Despesa com combustível (V328), **só onde faltava**.
Não é reforma: o que já estava certo ficou como estava. Nenhum dado, cálculo, regra, permissão ou sincronização mudou; tudo aqui é consulta.

## Como funciona

- `JB_IR` (ao lado de `linhasFiltradas`): o indicador (cartão ou linha de resumo) leva `data-jbir="<tela>"` e `data-jbf='{...}'`.
  Ao tocar, a tela registrada recebe o filtro e a navegação segue pelo link de sempre. Não grava nada.
  - `lista`: a lista padrão dos cadastros (`{mod, de, ate, f, q}`); o período vai no filtro `t:'periodo'` do módulo.
  - `combLenha`: Combustível para lenha. `dslc`: histórico do Estoque central de diesel. `abLenha`: Abastecimento de lenha. `pneus`: inventário de pneus.
- `JB_IR.barra` / `ligarBarra` / `passa` / `rotPer` / `rotF`: a barra de consulta (pesquisa e período) das listas que só tinham botões de filtro.
  Usa a classe `.filtros`, então o componente padrão (V129) põe o calendário com os atalhos, o "Limpar" e recolhe no celular.
- O mês dos cartões é o mês escolhido na tela (`JB_IR.mes(m)`), sempre calculado, nunca fixo.
- O relatório de toda lista do setor diz o período e os filtros usados (`JB_IR.filtrosTxt`, `JB_IR.MODS_CB`).

## Tela por tela

| Tela | Já estava certo | O que foi completado |
| --- | --- | --- |
| Início do setor | Estoque, central, cartões de hoje (janela do dia), DRE, Despesa | "Abastecido no mês", "Custo no mês", "Compras no mês", "Combustível para lenha" e as linhas "Por veículo e máquina" abrem a lista já no mês (e no veículo); "Ver todos" abre sem filtro |
| Abastecimentos, Compras | Pesquisa, período, filtros, ordem, total, exportar com o filtro | O relatório diz o período e os filtros; filtro "Sem veículo cadastrado" nos abastecimentos |
| Combustível para lenha | Cartão Hoje (janela do dia), lançar | Cartões do mês e do ano e linhas por fornecedor abrem a lista; pesquisa, período, fornecedor, combustível, total do filtro e Exportar |
| Estoque central de diesel | Botões de filtro, exportar, conferência | Os seis cartões abrem o histórico que forma o número; período, pesquisa e total; botões "Consumo do Barro" e "Consumo da Fábrica"; relatório com o filtro |
| Reabastecimento do barro | Cartões, botões de filtro, exportar | Pesquisa, período e total no histórico; o relatório segue o filtro |
| Compra de combustível do barro | Botões de filtro | Os cartões abrem a lista no filtro deles; botão "Compradas em <mês>"; pesquisa, período, total e **Exportar** (não havia) |
| Consumo de combustível do barro | Janela do dia, lista do mês, exportar | Pesquisa e período (começa no mês escolhido no alto); total do filtro; o cartão do mês desce até a lista |
| Estoque | Abas, pesquisa, filtros das movimentações | Os quatro números abrem o que os explica; período com atalhos; total das movimentações; Entradas de produtos com período e Exportar |
| Contas a pagar (só no Combustível) | Período, situação, atraso, pesquisa, exportar | Os quatro cartões filtram a lista; situação "Todas, sem as canceladas"; o relatório diz os filtros |
| Despesas de entrega | Cartões de hoje, "Para conferir", filtros | Cartões do mês e de paletes e linhas "Por tipo" abrem a lista certa; barra no padrão (atalhos, Mais filtros, Limpar); Viagens com pesquisa, período, total e Exportar |
| Abastecimento de lenha (V329/V330) | Cartões, gasto por posto, motorista e veículo, filtros, total e exportar | "Ver todos" do quadro no início abre o mês do quadro; o relatório diz os filtros |
| Pneus | Painel, listas, filtros e exportar | Os cartões do painel, do estoque e dos custos abrem os pneus (ou serviços) que formam o número; total de compra e de custo na lista |
| Conferência das bombas | Período, exportar, linhas que abrem o abastecimento | Pesquisa na lista (a conta do totalizador não muda) |
| Movimentações, Veículos e máquinas, Revisões, Relatórios, Programação, Combustíveis, Fornecedores, Responsáveis, Terceiros, Relatório diário, Central de lançamentos | Tudo | Nada (só o relatório das listas passa a dizer os filtros) |

As telas do diesel do barro são as mesmas dentro do Setor do Barro, então lá também ganharam a consulta. Telas divididas com a Lenha e as Vendas
(início e contas) só mudam quando o setor é o Combustível.

## Defeitos corrigidos

- Estoque › Movimentações: o Exportar ignorava a pesquisa digitada, embora dissesse "com os filtros da tela".
- Estoque central no celular: o cartão de cada movimentação mostrava só o "saldo após" e escondia quantos litros entraram ou saíram; agora os litros vêm primeiro (verde ou vermelho) e o saldo ao lado. No computador, igual a antes.
- Estoque central e Reabastecimento do barro: o total automático somava saldos ("Fim" do mês e "Saldo central após"), um número sem sentido.
- Despesas de entrega no celular: a lista virava tabela larga (casca da Controladoria) e o valor ficava escondido à direita; textos colados ("Cidade 1Cliente 1").
- Despesas de entrega: o cursor se perdia no meio da palavra ao pesquisar.
- Despesa com combustível (V328): faixa escura atrás de "Ver lançamentos" no cartão em destaque, no Vidro claro.

## Testes

- `node scripts/testar-combustivel-modulo-v331.mjs`: computador (1300) e celular (390), no visual Vidro claro, com dados fictícios em memória.
  Confere, tela por tela, que o total da lista é o do indicador, que os filtros funcionam juntos, que o relatório leva o que está filtrado,
  que abrir e voltar mantém a consulta e que **nada é gravado** (retrato do banco antes e depois).
- `node scripts/verificar.mjs` (grupo `combustivel-modulo-v331`).
