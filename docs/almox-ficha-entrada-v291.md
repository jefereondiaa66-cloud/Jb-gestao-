# V291 · Ficha da entrada do almoxarifado (22/12/2026)

Pedido do dono: a tela da entrada estava feia e desorganizada; deixar mais moderna e profissional, no design do setor,
com as mesmas funcionalidades. Prévia aprovada por ele antes de aplicar.

- Cartões no alto: total, itens, conta a pagar, vencimento e conferência.
- Itens recebidos primeiro, com foto do produto (quando tem), código, categoria, quantidade, preço e total; o frete só aparece quando há frete.
- Conta a pagar (Pagar, Abrir no Financeiro) e nota/registro ao lado.
- Conferência, Leitura por IA e Histórico em abas.
- Só visual: `detalheE` em `app/jb-gestao.html` e o CSS `.en-*`. Nenhum cálculo, gravação ou permissão mudou.
- Testes: `testar-almox-entradas-v263.mjs` e `testar-almox-regressao-v263.mjs`.
- Voltar atrás: reverter o commit da V291.
