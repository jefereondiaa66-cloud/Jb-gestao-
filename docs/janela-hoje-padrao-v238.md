# Janela "de hoje" como padrão em todos os setores (V238)

Pedido do dono: a janela nova do Almoxarifado (V236) passa a ser o **padrão** em todo módulo que tem um "de hoje". Ele pediu para conferir o programa inteiro e aplicar em cada setor.

## O que a conferência achou

- Só o **Almoxarifado** (Compras de hoje, Saídas de hoje) e a **Produção** (Maromba, Secador, Enfornado… hoje) abriam uma janela com a lista do dia.
- Nos outros setores os números "de hoje" só levavam a outra tela. Agora abrem a mesma janela, e o botão "Ver…" faz o que o número fazia antes.
- Números do **mês**, filtros e totais gerais ficaram como estavam: não são "de hoje" e continuam levando à lista ou ao relatório.

## Onde a janela nova aparece (só com o Vidro claro)

| Setor | Números que abrem a janela |
| --- | --- |
| Almoxarifado | Compras de hoje, Saídas de hoje (já era a V236, agora pelo componente geral) |
| Produção | Todos os números "hoje" e do mês da tela inicial, com a tabela dentro da janela |
| Lenha | Consumo hoje, Compras de hoje |
| Combustível | Abastecido hoje, Custo abastecido hoje, Consumo do barro hoje |
| Barro | Extraído hoje, Abastecido hoje, Barro consumido hoje (as três telas) |
| Estrada | Viagens de hoje, Despesas de hoje, Combustível de hoje |
| Despesa com combustível | Despesa com combustível de hoje |
| Combustível para lenha | Combustível para lenha de hoje |
| Vendas | Vendas de hoje, Pedidos e vendas feitos hoje |
| Financeiro | Pagar hoje (o botão "Pagamentos do dia" leva à Agenda, como o número levava) |

Cada janela tem: cabeçalho azul-marinho com ícone, título e data; barra do total; linhas com ícone e, quando faz sentido, bolinha de situação; botão com contorno ("Todos os…", "Ver relatório") e botão vermelho da ação principal (Novo consumo, Nova venda…). Tudo é protegido pelas mesmas permissões de antes: quem não pode lançar não vê o botão de lançar.

## Quem não usa o Vidro claro

Nada muda: os números continuam levando às mesmas telas e a Produção abre a janela antiga.

## Onde está no código

`app/jb-gestao.html`:

- Componente: `window.JB_HOJE` (`abrir`, `tile`, `vc`, `ICO`), logo depois de `kpiV`. Marca o cartão com `data-jbhoje` e escuta o clique.
- CSS: `alm-hoje-v236-css` (cores por grupo `g-…`, janela larga `alh-larga`, tabela `alh-corpo`).
- Ligações: `abrirHojeAlm` (Almoxarifado), `inicioProd` (`[data-rel]`), `inicioConsumoV`, `telaDespComb`, `telaCombLenha`, bloco do Barro (`hojeBarro`), `telaPainel` (Estrada), `inicioVendasV` (`HJV`) e `telaInicio` do Financeiro (`data-cpgb="hoje"`).

## Reversão

Nenhum dado nem migração. Para voltar, basta reverter o commit; sem o Vidro claro nada muda.

Testes: `node scripts/verificar.mjs`, `testar-vidro-claro`, `testar-vidro-producao`, `testar-producao-navegacao`, `testar-vendas`, `testar-inicio-lenha-contas`, `testar-barro-paineis`, `testar-almox-portas`, `testar-almox-compra-entrada`, `testar-lanc-filtros`, `testar-comprovante-primeiro`, `testar-combustivel-lenha`, `testar-extracao-barro`, `testar-central-pagamentos`, `testar-janelas`, `testar-navegacao`. Em `testar-despesas-entrega` só a parte do celular do motorista não roda neste ambiente (falta o módulo do Supabase), igual antes da mudança.
