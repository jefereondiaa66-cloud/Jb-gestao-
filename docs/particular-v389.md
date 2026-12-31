# V389 · Controle particular, dentro do Financeiro (31/12/2026)

Pagamentos mensais fixos que não são da cerâmica, sem misturar com os gastos dela. O repositório é público: aqui e no
código não vai nome de pessoa nem o assunto; o nome da tela e das pessoas mora no banco (`part/cfg`).

## Onde fica
- **Setor Financeiro**, num cartão junto das planilhas (quanto falta no mês, próximo vencimento, atrasados, Abrir e Pagar) e na lista de módulos.
  No celular, o botão + dentro desta tela lança aqui, não nas contas da empresa. A primeira versão ficava no menu do nome; o dono pediu dentro do Financeiro em 31/12/2026.
- Quem vê: o dono (`DONOS` no bloco) e quem tem a permissão **Particular** em Usuários e segurança (consultar, lançar, editar e excluir). Para os
  outros, administrador inclusive, não há cartão nem item e `#/particular` responde "Tela não encontrada".
- Não aparece na tela dos setores, em Pendências, nas abas do alto, na lista de permissões do programa nem na contagem de telas usadas.

## O que faz
- Cada pessoa com valor por mês, dia de pagar, começo e fim. Mudar o valor não altera os meses anteriores.
- Pagamento com mês, valor, dia, forma, conta de onde saiu (pessoal ou empresa), comprovante e observação; "Outro gasto" soma no total e não abate a mensalidade.
- Excluir tira da lista e deixa de contar; o banco guarda o registro e só o dono vê os excluídos e traz de volta.
- Relatório do ano em PDF, sem o nome nem a logo da cerâmica.
- Saiu da conta da empresa: a tela lembra de lançar no Fluxo de caixa como "Retirada do sócio". Não há lançamento automático.

## Por dentro
- Bloco `particular-v389`. Coleção `part`: documento `cfg` e um documento por pagamento (campo `mensal`). Fora de `DATA` de propósito: Financeiro,
  Controladoria, relatórios, IA e cópia em arquivo não enxergam. Não use `gravar()` aqui (ele registra no histórico geral).
- Banco: `20261230230000_seg_particular.sql` (módulo `particular`, gatilho que carimba quem fez e guarda o histórico, comprovante só para quem tem a
  permissão, histórico do banco sem esses registros para quem não tem).

Teste: `node scripts/construir.mjs && node scripts/testar-particular-v389.mjs`.
