# V219 · Consumo do barro dentro do Setor de Combustível (08/12/2026)

Pedido do Jeferson: o diesel do tanque do barro já aparecia na tela inicial do Combustível só com a quantidade
de litros, e o consumo só podia ser lançado dentro da Extração do barro. Ele quer um lançamento **dentro do
Setor de Combustível**, com o **custo do abastecimento**, que apareça nos dois setores sem lançar duas vezes.

## O que tem

- **Combustível › Consumo barro** (tela nova, `#/abastBarro`): formulário com máquina, data, horário, litros,
  preço por litro, operador, responsável e observações; mostra na hora o custo (litros × preço) e o estoque depois.
  Quatro indicadores: estoque do tanque, preço médio do litro, consumo de hoje e do mês (litros e R$).
  Lista do mês com máquina, litros, R$/litro e custo, e exportação.
- **Tela inicial do Combustível**: o botão "Lançar consumo do barro" agora abre esse formulário (antes ia direto
  para a Extração) e há um indicador "Consumo do barro · hoje" com litros e custo.
- **Extração do barro**: a linha da máquina no modo "dos abastecimentos" puxa sozinha os litros e o custo da data
  (`abastDe`), então o custo do barro por carrada e por tonelada já inclui o diesel; o painel da Extração ganhou o
  bloco "Abastecimentos do tanque do barro". A linha digitada "do tanque do barro" continua como era.
- **Reabastecimento barro**: o histórico do tanque mostra "Abastecimento de máquina" com o custo; o saldo é o mesmo.

## Regras

- É uma **saída do mesmo histórico do tanque** (coleção barro, tipo `dsl`, `origem:'abastecimento'`), com máquina,
  operador, preço do litro e custo gravados no lançamento. O saldo continua sendo só a soma do histórico.
- **Preço do litro**: o diesel do barro tem preço próprio, diferente do diesel da fábrica (Setor de Combustível).
  Quem lança digita o preço em cada abastecimento e ele vale só para aquele lançamento (fica gravado nele); os
  outros lançamentos e o preço do diesel da fábrica não mudam. O botão "Usar" põe a média ponderada das compras
  do diesel do barro (recebimentos ligados a uma compra com preço), se a pessoa quiser. Nunca cai no preço da fábrica.
- A linha digitada "do tanque do barro" da Extração também passa a usar o preço do tanque (antes usava o da bomba).
- **Nada se apaga**: errou, anula com o motivo (o diesel volta ao tanque) e lança de novo.
- **Saldo negativo** só com autorização de administrador ou gerente, com motivo (como na Extração).
- Avisos: abastecimento igual já lançado; Extração do dia com litros da mesma máquina digitados "do tanque do
  barro" (o diesel sairia duas vezes); quantidade muito maior que o comum.
- A data não pode ser anterior ao início do controle do tanque nem futura.
- Permissão: a mesma do Reabastecimento barro (quem lança abastecimento). Sem migração: o item já é do tipo `dsl`.

## Onde está

- `app/jb-gestao.html`: bloco `V219 · Consumo do barro dentro do Setor de Combustível`, junto da V215.
- Teste: `node scripts/construir.mjs && node scripts/testar-diesel-barro.mjs` (seção 17).

## Como desfazer

Reverter o commit desta versão (GitHub › Actions › "Reverter publicação"). Os lançamentos feitos ficam no
histórico do tanque (tipo `saida`, `origem:'abastecimento'`) e continuam baixando o estoque até serem anulados.
