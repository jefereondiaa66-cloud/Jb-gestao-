# V383 · Controle de boletos (30/12/2026)

Pedido do dono: fazer o controle dos boletos seguindo a planilha dele.

## Onde fica
Financeiro › **Controle de boletos** (`#/fCtrlBol`), logo depois do Controle de cheques. A tela **Boletos e contas a pagar** (V166) é outra coisa e continua igual.

## O que é igual à planilha
- Quatro partes: **Boletos**, **Agendamentos** (com os lembretes de desconto que ficavam ao lado), **Mensais** e **Aluguel de máquina** (a segunda aba, com os descontos).
- Colunas: boleto referente, vencimento, valor, nº e status.
- Status e cor:

| Situação | Status |
|---|---|
| A data já passou | ATRASADO |
| É hoje | VENCIDO HOJE |
| Ainda vai vencer | NO PRAZO |
| Marcado como pago | PAGO |

Dois casos que a planilha não tratava: sem data = INFORMAR DATA; desconto maior que o valor = COBERTO PELO DESCONTO (não há nada a pagar e a sobra aparece).

## O que é a mais
- Total do que vence nos próximos 7 dias, dos atrasados e do que está em aberto, em cada parte.
- Lista separada por urgência (atrasados, vencem hoje, próximos 7 dias) e depois mês a mês, com o total de cada grupo. Pesquisa, filtro por status e por mês.
- **Já paguei:** pede o dia e tira da lista e do aviso. Nas mensais e no aluguel, já deixa o mês seguinte lançado, no mesmo dia do mês (31 vira o último dia); o desconto que sobrou vai junto.
- **Novo boleto:** folha de várias linhas (a do Fluxo de caixa, V380). O nº segue sozinho, dá para colar da planilha e **Gerar parcelas** cria as outras a partir da primeira.
- **Parece repetido:** marca quando há dois em aberto com o mesmo nome, vencimento, valor e nº, e pergunta antes de lançar um igual.
- **Avisos** no sininho (Pendências › Financeiro), no início do Financeiro e na Agenda do dia: um por assunto, com o total.
- **Relatório** em foto para o WhatsApp, PDF, impressão, compartilhar e Excel, com as cores do status.

## Regras
- Só controle: não cria conta a pagar, despesa nem saída no Fluxo de caixa.
- Excluir só marca (quem e quando); o registro continua no banco.
- Lança e altera: administrador e Financeiro. O gerente consulta os boletos; agendamentos, mensais e aluguel só aparecem para administrador e Financeiro.

## Como é guardado
Coleção `fin` (já existia; nenhuma tabela nova), `tipo: 'ctrlbol'`: `grupo ('bol' | 'ag' | 'men' | 'maq'), nome, venc, valor, parcela, obs, descontos[{data, desc, valor}], situacao ('' | 'pago' | 'cancelado'), pagoEm, serie (liga os meses da mesma conta), diaVenc`.
Lembretes: `tipo: 'ctrlbolNota'`, `texto, feito`. `data` é o dia do lançamento e não muda na edição.
Para voltar atrás, basta retirar o bloco `ctrl-boletos-v383`; os registros ficam no banco sem atrapalhar os outros cálculos.

Teste: `node scripts/construir.mjs && node scripts/testar-ctrl-boletos-v383.mjs`.
