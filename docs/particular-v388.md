# V388 · Tela "Particular" (30/12/2026)

Pagamentos mensais fixos que não são da cerâmica, em lugar discreto e sem misturar com os gastos dela. O repositório é público: aqui e no
código não vai nome de pessoa nem o assunto; o nome da tela e das pessoas mora no banco (`part/cfg`).

## Onde fica
- Só no **menu do nome** (alto da tela), item **Particular**. Um ponto pequeno na foto do nome avisa quando algo vence em até 7 dias ou passou do dia.
- Não aparece nos setores, na pesquisa, em Pendências, nas abas do alto, na lista de permissões do programa nem na contagem de telas usadas.
- Quem vê: o dono (`DONOS` no bloco) e quem tem a permissão **Particular** em Usuários e segurança (consultar, lançar, editar e excluir). Para os
  outros, administrador inclusive, não há item no menu e `#/particular` responde "Tela não encontrada".

## O que faz
- Cada pessoa com valor por mês, dia de pagar, começo e fim. Mudar o valor não altera os meses anteriores.
- Pagamento com mês, valor, dia, forma, conta de onde saiu (pessoal ou empresa), comprovante e observação; "Outro gasto" soma no total e não abate a mensalidade.
- Excluir tira da lista e deixa de contar; o banco guarda o registro e só o dono vê os excluídos e traz de volta.
- Relatório do ano em PDF, sem o nome nem a logo da cerâmica.
- Saiu da conta da empresa: a tela lembra de lançar no Fluxo de caixa como "Retirada do sócio". Não há lançamento automático.

## Por dentro
- Bloco `particular-v388`. Coleção `part`: documento `cfg` e um documento por pagamento (campo `mensal`). Fora de `DATA` de propósito: Financeiro,
  Controladoria, relatórios, IA e cópia em arquivo não enxergam. Não use `gravar()` aqui (ele registra no histórico geral).
- Banco: `20261230230000_seg_particular.sql` (módulo `particular`, gatilho que carimba quem fez e guarda o histórico, comprovante só para quem tem a
  permissão, histórico do banco sem esses registros para quem não tem).

Teste: `node scripts/construir.mjs && node scripts/testar-particular-v388.mjs`.
