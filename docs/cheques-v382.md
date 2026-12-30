# V382 · Controle de cheques (30/12/2026)

Pedido do dono: o controle de cheques igual à planilha dele, "mas de um jeito também melhor", com o alerta de vencimento e o de desconto em 7 dias.

## Onde fica
Financeiro › **Controle de cheques** (`#/fCheques`), logo depois do Fluxo de caixa.

## O que é igual à planilha
- Colunas: cheque, banco, emissão, desconto, valor e alerta.
- **Total a ser descontado nos próximos 7 dias**: soma dos cheques com desconto de hoje até daqui a 7 dias.
- Alerta e cor de cada cheque:

| Situação | Alerta |
|---|---|
| Sem data de desconto | INFORMAR DATA |
| A data já passou | ATRASADO |
| É hoje | DESCONTA HOJE |
| É amanhã | AMANHÃ - PREPARAR DESCONTO |
| Faltam de 2 a 7 dias | A SER DESCONTADO EM ATÉ 7 DIAS |
| Faltam mais de 7 dias | AGENDADO |

## O que é a mais
- **Já descontou:** na planilha o cheque pago ficava "ATRASADO" para sempre. Aqui, marcado, ele sai da lista e do aviso e fica guardado em Descontados.
- **Para quem** e **observação** (não são obrigatórios), pesquisa e filtro por situação.
- **Novo cheque** abre uma folha de várias linhas (a mesma do Fluxo de caixa, V380): o número segue a sequência, o banco e a emissão descem, dá para colar da planilha.
- **Avisos:** no sininho (Pendências › Financeiro), no início do Financeiro e na Agenda do dia, de 7 dias antes até marcar como descontado. Os alertas do Setor Pessoal não mudam.
- **Relatório:** foto para o WhatsApp, PDF, impressão, compartilhar e Excel, com as cores dos alertas.

## Regras
- Só controle: não cria conta a pagar nem saída no Fluxo de caixa.
- Excluir só marca (quem e quando); o registro continua no banco. Cancelar é outra situação, também guardada.
- Vê: administrador, Financeiro e gerente. Lança e altera: administrador e Financeiro.
- Número repetido do mesmo banco pergunta antes de salvar.

## Como é guardado
Coleção `fin` (já existia; nenhuma tabela nova), `tipo: 'cheque'`: `numero, banco, emissao, desconto, valor, favorecido, obs, situacao ('' | 'descontado' | 'cancelado'), descontadoEm`. `data` é o dia do lançamento e não muda na edição.
Para voltar atrás, basta retirar o bloco `cheques-v382`; os registros ficam no banco sem atrapalhar os outros cálculos.

Teste: `node scripts/construir.mjs && node scripts/testar-cheques-v382.mjs`.
