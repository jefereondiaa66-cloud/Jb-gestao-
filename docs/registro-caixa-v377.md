# V377 · Fluxo de caixa no modelo da planilha (30/12/2026)

Pedido do dono, com a planilha dele: o Fluxo de caixa segue aquele modelo, e o relatório sai com a separação colorida.

## Onde fica

Financeiro › Fluxo de caixa. Abre no **Registro de caixa**; a tela de antes (saldo previsto, estimado e realizado) continua inteira na aba **Previsto e realizado** (`#/ffluxo/previsto`).

## Como funciona

- Cada linha: descrição, entrada ou saída, banco e data. No alto: total de entrada (azul), total de saída (vermelho) e restante (verde).
- O total de entrada do dia inclui o restante do dia anterior, como na planilha. O restante passa sozinho para o dia seguinte, banco por banco.
- **Saldo do banco**: informa quanto havia no começo do dia; vale no lugar do restante de antes naquele banco.
- O restante por banco só aparece quando todos os lançamentos têm o banco certo; senão a tela avisa.
- Linha de entrada toda azul e linha de saída toda vermelha (nome, valor e fundo), na tela e em todos os relatórios (V379, pedido do dono).
- Tocar no lançamento abre o comprovante, com Editar e Excluir. Excluir só marca o registro (quem e quando); nada é apagado de vez.
- É controle do dinheiro: **não cria conta a pagar, conta a receber nem despesa** e não entra na DRE.

## Relatórios

Por dia ou por período: Visualizar, PDF (completo ou só o resumo dos dias), Imprimir, Compartilhar e Excel com fórmulas e uma aba por dia. Tudo com entrada azul, saída vermelha e restante verde.
As mesmas cores (`CORES_REL`, `coresDeCab`) valem nos relatórios do Previsto e realizado e no Resumo financeiro do dia. Outro relatório usa com `exportar(..., {cores:1})`.

## Dados

Coleção `fin`, `tipo:'regcx'`, dentro do mês (`AAAA-MM-s0` a `s7`): `data, ordem, mov (E/S), saldo, soEstes, valor, descricao, banco, obs, criadoEm/Por, alteradoEm/Por, cancelado`.
`soEstes` marca a abertura trazida da planilha: naquele dia valem só os bancos informados.

Teste: `node scripts/construir.mjs && node scripts/testar-registro-caixa-v377.mjs`.
