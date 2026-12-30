# V384 · Compra por foto em consumo direto (30/12/2026)

Pedido do Jefferson: no almoxarifado, a compra por foto pede a foto do produto, "e não tem como tirar a foto do produto, porque só chegou a
nota. São basicamente aqueles produtos que não entram no estoque, já são direto para consumo".

## Causa

A conferência da compra por foto só tinha o caminho "entra no estoque, com foto" (V216 e V226). O outro botão, "Só no Financeiro", só aparece
para quem lança no Financeiro. Quem é do almoxarifado ficava sem saída.

## Onde fica

Almoxarifado › Lançar por foto, depois que a nota é lida:

- **No alto da tela, a pergunta "Já foi para o uso ou vai ficar no estoque?"** (V385), só quando há produto sem foto. Nada vem marcado e, antes de
  responder, a tela não pede foto. A mesma pergunta aparece na Conferência, com os dois botões.
  - **Já foi para o uso:** consumo direto, sem foto. Numa nota misturada, vale para os produtos sem foto; os que já têm foto seguem no estoque.
  - **Vai ficar no estoque:** aí a foto é obrigatória, como sempre.
- **Consumo direto** em cada produto: para acertar um por um.

A V384 abria com o aviso vermelho da foto e só oferecia o consumo direto embaixo dele. O dono leu uma nota na versão nova e disse "está do mesmo
jeito": por isso a V385 pergunta primeiro.

## O que acontece

- O produto em consumo direto não pede foto. O que fica no estoque continua com a foto obrigatória.
- Pede o **setor que vai usar** ou **quem recebeu** (um dos dois basta). "Para que" é opcional.
- A compra é lançada como sempre: fornecedor, nota, documento, Compras de hoje e conta a pagar.
- Junto sai a mesma quantidade, numa requisição com número, setor, pessoa e finalidade, ligada à compra (`consumoEntradaId`).
  O saldo do produto não muda e o custo vai para o setor que usou.
- **EPI:** com a pessoa do cadastro, vai para a ficha dela (Entrega de EPI). Só com o setor, sai na requisição e a tela avisa que não entra na ficha.
- Produto do Setor de Combustível não tem a opção: o saldo é daquele setor.
- O cadastro que nasce assim (`origemCad: 'consumo-direto'`) não entra em "Sem foto" nem no lembrete de estoque mínimo. Se um dia o
  produto entrar no estoque, volta à regra de todos.

O cálculo do saldo e do custo médio não mudou. Sem migração.

## Conta a pagar sem o documento

A trava da V355 (quem não tem o Financeiro só altera o que é do Combustível) também pegava a conta criada pela compra do almoxarifado. Desde
29/12/2026 a compra por foto terminava com a pendência "foi lançado, mas sem o documento anexado", e corrigir o valor da compra não corrigia a
conta. Agora a conta que continua ligada ao mesmo lançamento do setor (`almEntradaId`, `paleteCompraId`, `barroFechId`) acompanha esse lançamento.
Soltar a ligação, trocar o setor ou mexer em outra conta continua recusado.

## Como desfazer

Excluir a requisição da saída e depois a compra (a compra não pode sair antes, porque o produto já saiu).

Teste: `node scripts/construir.mjs && node scripts/testar-almox-consumo-direto-v384.mjs`.
