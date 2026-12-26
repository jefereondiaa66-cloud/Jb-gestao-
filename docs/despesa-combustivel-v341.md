# V341 · Combustível: despesa com módulo próprio, lançamentos por dia e desenho novo (26/12/2026)

Pedido do dono (vídeo e mensagens de 26/12/2026).

- **Salvar ou cancelar a despesa não sai mais do Combustível.** O registro continua o mesmo (compromisso do Financeiro, `fTitulos`), mas, aberto pelo Combustível, a tela de trás é a do
  Combustível; Cancelar volta para onde a pessoa estava e Salvar leva para `#/combEntrega`, no dia do lançamento. Aberto pelo Financeiro, nada muda. Quem decide é `dcFichaV341()`.
- **Despesa com combustível ganhou "Lançamentos do dia"**: abre em hoje (ou no último dia com lançamento), botões dos dias, data à escolha, total e quantidade. Só leitura.
- **Módulos:** conferido lançamento por lançamento. Faltavam na janela Módulos e no início: Despesa com combustível, Combustível para lenha (fornecedor) e Compras. Os outros já tinham.
- **Indicadores:** "Custo abastecido" mostra só quantos abastecimentos (sem a lista de produtos) e "Custo na DRE" só os valores (o motivo aparece ao parar o mouse e na Controladoria).
- **Lançamentos do setor** (início do Combustível): um por linha, separados por dia, com ícone por tipo, quem ou qual veículo em destaque, valor e litros à direita. Mesmos botões e filtros.
  O desenho é `JB_XL` + bloco `v341-lancamentos-estilos`. Lenha e Almoxarifado continuam como estavam.

Nenhum dado, cálculo ou permissão muda. Desfazer: reverter o commit. Teste: `node scripts/testar-despesa-modulo-v341.mjs`.
