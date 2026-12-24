# V323: Relatório diário de combustível

Pedido do dono (23/12/2026): um relatório diário do Setor de Combustível igual ao da Lenha.

- Tela `#/combDiario` (ou `#/combDiario/AAAA-MM-DD`): botão no início do setor, item em Gestão (Todas as funções) e primeiro da lista de relatórios.
- Quatro números (abastecido, custo, estoque de S10 e de S500, nunca somados), o que aconteceu (uma linha por lançamento), para onde foi, estoque e bombas, e o mês até o dia.
- Movimentos de `CL_MOVS`, saldo de `saldoP` (dia passado: saldo de hoje menos o que se moveu depois) e contador de `BOMBA_V55`. Inclui o diesel lançado no Setor do Barro. Só leitura.
- Fornecedor de lenha sai pelo preço cobrado dele. Óleos, graxas e Arla aparecem à parte, fora dos litros e do custo do combustível.
- Despesa em posto de fora (Financeiro) aparece em linha própria e não entra no custo do abastecido.
- Se o contador da bomba andou mais do que os litros lançados no dia, o relatório avisa.
- O dia é a data do lançamento. O que foi digitado no dia com outra data sai à parte.
- PDF em uma página num dia normal, Excel com as partes detalhadas, resumo para o WhatsApp.

Código: `COMB_DIARIO_V323`. Teste: `node scripts/testar-combustivel-diario-v323.mjs`.

V324 (24/12/2026), pedido do dono: no lugar de "começo do dia" e "fim do dia", os nomes são "Estoque anterior" e "Estoque". Só o texto.
