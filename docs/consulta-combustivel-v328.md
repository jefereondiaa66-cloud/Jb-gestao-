# V328: consulta da Despesa com combustível

Pedido do dono (24/12/2026): os cartões Hoje, mês e ano mostravam o valor, mas não abriam os lançamentos.

- `#/combEntrega` continua sendo o painel; `#/combEntrega/lista` é a lista que já existia, agora como consulta (não é uma tela duplicada: a lista saiu do pé do painel).
- Todo número do painel (cartões, por tipo, por motorista) e o cartão do início do setor levam à consulta com o período e o filtro dele. O link carrega `data-dcir` (`dcIr`), e as datas são calculadas pela data de hoje.
- O cartão Hoje deixou de abrir a janela do dia (V238) nesta tela: abre a consulta, como pedido.
- Barra de filtros: componente padrão `.filtros` (Período com calendário, Mais filtros, Ordenar). Fornecedor, veículo ou máquina, combustível, motorista, setor, tipo e origem saem dos campos do lançamento. Veículo só existe nos abastecimentos da bomba e nos ligados a um abastecimento; combustível sem indicação aparece como "Não informado".
- Relatório: mesmo modelo, com o período e os filtros da consulta, e a coluna Fornecedor.
- Abrir um lançamento e voltar mantém filtros, ordem, linhas abertas no "Mostrar mais" e posição (`DCF`, `DC_VOLTA`).
- Só leitura: nenhum dado, cálculo ou permissão mudou.

Teste: `node scripts/testar-consulta-combustivel-v328.mjs` (celular e computador).
