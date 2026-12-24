# V329 · Abastecimento de lenha

Combustível de posto dos motoristas que transportam lenha. Fica em
**Combustível → Abastecimento de lenha** (`#/abLenha`) e aparece também no
início do Setor da Lenha, em "Mais funções" da Lenha e como botão dentro de
"Despesa com combustível".

## Como foi feito

- Bloco próprio `v329-abastecimento-lenha` em `app/jb-gestao.html`. Só acrescenta.
- Sem migração: usa a coleção `clCtrl`, que já existia, com dois tipos novos:
  `abLenha` (lançamentos) e `motLenha` (motoristas cadastrados na tela).
- Posto é o fornecedor do Setor de Combustível que já existia (ganhou os campos
  nome fantasia e endereço). CNPJ é conferido e não repete.
- Motorista junta, sem copiar: funcionários com cargo de motorista, motoristas de
  entrega, motoristas do barro, responsáveis de veículos e os cadastrados na tela.

## Um registro só

O abastecimento é gravado **uma vez**. Financeiro (contas a pagar e caixa),
Controladoria, Movimentações, Despesa com combustível, relatório diário e Resumo
do dia **leem** esse registro (referência `al:<id>`). Nada é copiado para
`fTitulos`, então o valor não conta duas vezes e não há o que dessincronizar.

- Editar: pede o motivo e guarda no histórico quem, quando e o que mudou; todos
  os lugares passam a mostrar o valor novo na hora.
- Cancelar: pede o motivo, estorna o pagamento se houver, mantém o registro e
  tira dos totais. Nada é apagado (a exclusão é barrada no bloco).
- Data com mais de 7 dias só para gerente, financeiro ou administrador.

## Reversão

Retirar o bloco `v329-abastecimento-lenha` (script e estilo) e os trechos marcados
com `V329`. Os registros `abLenha`/`motLenha` ficam guardados em `clCtrl` sem
atrapalhar nada.

## Teste

`node scripts/testar-abastecimento-lenha-v329.mjs` (dados fictícios; `FOTOS=<pasta>`
guarda as telas no celular e no computador).

## V330

Botão "Despesa de abastecimento de lenha" na frente do Setor de Combustível, logo depois de
"Novo abastecimento". Abre direto o lançamento novo; só aparece para quem pode lançar.

**Na fábrica ou fora da fábrica** (campo "Onde abasteceu"):

- Fora da fábrica: pede o posto e o valor. É conta do posto; não mexe no estoque nem no totalizador da bomba.
- Na fábrica: grava uma saída da bomba em `consumos` (o mesmo registro de "Novo abastecimento"), com a marca
  `transpLenha`. Baixa o estoque, o totalizador soma os litros e o custo é o do combustível. Não vira conta a pagar.
  A tela, a Despesa com combustível, a Controladoria (linha Combustível, origem Setor da Lenha) e as Movimentações
  da Lenha leem esse registro. Como toda saída da bomba, ela não é cancelada por aqui.

## V332 · desconto do fornecedor de lenha

Quando o motorista é fornecedor de lenha, a cerâmica paga o posto e o valor é descontado do que ela deve a ele.

- Campo "Descontar do fornecedor de lenha" (`descFornId`; `nao` = despesa da cerâmica). Vem sozinho quando o nome do
  motorista é o do fornecedor (ou "Fulano da lenha"). Os fornecedores de lenha já aparecem na lista de motoristas.
- `credsCB()` lê o próprio `abLenha` (crédito `al:<id>`): abate da compra mais antiga em aberto e o que sobrar vira
  crédito. Não há cópia; editar ou cancelar refaz a conta. Fechado em acerto, só muda com o estorno do acerto.
- A conta a pagar ao posto continua inteira. Na Controladoria o valor sai do custo de combustível (o custo da lenha
  já entra pela queima), igual ao combustível dado na bomba.
- O mesmo combustível lançado à mão na Lenha é barrado (`dupCombLenha`).
