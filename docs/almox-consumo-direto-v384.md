# V384 e V388 · Compra por foto: basta a notinha (30 e 31/12/2026)

**Regra do dono (31/12/2026):** "quando ele lançar por foto a notinha, já vá direto. Não precisa pedir foto nem nada." Na compra por foto o
programa não pede foto de produto, não pergunta nada sobre isso e não trava. **Não trazer de volta.** A foto do produto continua na Entrada de
compra digitada, no cadastro por foto e no Estoque / Produtos (lista "Sem foto", para quando quiser completar).

História: a V384 ofereceu o consumo direto sem foto; a V387 passou a perguntar antes; as duas ainda travavam (o óleo, que é do Combustível, seguia
pedindo foto). A V388 tirou tudo.

O consumo direto ficou como opção. Pedido original: "são basicamente aqueles produtos que não entram no estoque, já são direto para consumo".

## Onde fica

Almoxarifado › Lançar por foto. Em **Onde lançar**, já vem marcado "Entrada no estoque + conta no Financeiro". Quem quiser troca para
**Já foi para o uso (não fica no estoque)**; aí cada produto mostra uma caixinha, para desmarcar o que fica no estoque.

## O que acontece no consumo direto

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
