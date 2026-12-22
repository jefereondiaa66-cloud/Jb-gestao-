# V297 · Ficha padrão das páginas de lançamento (22/12/2026)

Pedido do dono: usar o desenho da ficha da entrada do almoxarifado (V291) em todas as páginas que tinham o mesmo desenho antigo.

- Páginas: requisição/saída (Almoxarifado), compra (Lenha e Combustível), venda, lançamento do barro, orçamento e pedido.
- Bloco `v297-ficha-padrao-js` no fim do programa (`window.JB_FICHA.montar`): roda depois de todos os blocos que acrescentam
  botões e quadros nessas páginas e só MOVE o que já está na tela (cartões no alto, itens primeiro, dados ao lado, o resto em abas).
  Quadro que ele não conhece fica na coluna principal: nada some.
- Página nova com `.vv-grade` pode usar o mesmo padrão chamando `JB_FICHA.montar(c, cfg)` no fim.
- Não mudou: telas de lançar, comprovante que abre primeiro, listas, painéis, configurações e a requisição semanal.
- Voltar atrás: reverter o commit da V297.
