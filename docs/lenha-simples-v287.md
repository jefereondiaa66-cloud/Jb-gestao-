# Setor da Lenha mais simples (V287, 22/12/2026)

Pedido do Jeferson: tirar da frente o que é repetido, sem apagar nada, e poder voltar como estava.

- Na frente: Chegou lenha, Queimou lenha, Levar para a fábrica, Pagar fornecedor, Fornecedor levou combustível, bota ou EPI;
  Contas a pagar, Compras, Consumo nos fornos, Estoque; Saldo e extrato dos fornecedores, Pagamentos por forma, Relatórios.
- O resto continua em “Mais funções”, “Mais relatórios” e “Ver mais números”.
- “Contas a pagar” e “Contas a pagar vencidas” (relatórios da Lenha) abrem em “Todo o período”.
- Nenhum cálculo, permissão ou dado mudou. Código: bloco `v287-lenha-simples` (`LENHA_SIMPLES_V287`).
- **Voltar como era:** Funções (Módulos) › Mais funções › “Voltar à tela completa da Lenha”. Só o administrador; vale para todos
  (`config/empresa` → `lenhaCompleta: true`). No mesmo lugar, “Usar a tela simples da Lenha”.
- Teste: `node scripts/testar-lenha-simples-v287.mjs`.

## V288: metragem de cada fornecedor por mês (22/12/2026)
Pedido do Jeferson. Tela `#/lenhaMetragem` (mês a mês e tabela do ano, PDF e Excel), quadro no início da Lenha e relatório `rc_lenha_m3`.
Soma os m³ medidos nas entregas, pela data da entrega; canceladas e saldos anteriores ficam fora. Só leitura (`LENHA_M3_V288`).

### V289: relatório do mês com metros, preço unitário e valor total
Pedido do Jeferson. A mesma tela passa a ser o "Relatório do mês por fornecedor": metros, preço por m³, valor total e entregas, com o total em metros e em dinheiro.
Preço unitário = valor ÷ metros; com mais de um preço no mês, mostra a média e quantos m³ foram a cada preço. Tabela do ano em R$ ou em m³.
