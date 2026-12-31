# V390 · Pagamentos por área, dentro do Financeiro (31/12/2026)

Pedido do dono: concluir o Setor Financeiro com áreas próprias de pagamento, em telas de trabalho e não só relatórios. **Regra dele: só acrescentar, sem mudar
nada do que já existe, sem baixa automática.** Viu a prévia (com cópia dos dados) e mandou publicar.

## Onde fica
- Início do Setor Financeiro, logo depois das planilhas ("Pagamentos por área"), e no menu de módulos. Rota `#/pagamentos`.
- Quem vê e quem lança: os mesmos de Contas a pagar (`PERM.fpagar`). A aba **Folha do mês**, com o valor de cada funcionário, só para quem já vê a folha e os
  salários no Setor Pessoal (`veFolha`). Nenhuma permissão mudou.

## O que tem
- **Sete áreas:** Fornecedores, Areia, Lenha, Folha de pagamento, Diárias, Outros pagamentos e a do dono da fábrica (arrendamento e o que é pago para ele ou em
  nome dele). Cada uma com pagos, a pagar, por pessoa, filtros, relatório (ver, PDF, Excel) e lançamento próprio.
- **Separados:** Contas a pagar, Pagamentos realizados, Fluxo de caixa e "A conferir".
- O nome do dono da fábrica fica no banco (`fin`, registro `pgCfg`: `dono.nome` e `dono.trato`), nunca no código. Sem esse registro a área dele não existe.
  "Seu fulano" (até com uma letra errada) ou o nome completo caem na área dele; só o primeiro nome não basta: a tela pergunta.

## Como conta (cada pagamento uma vez só)
- A pagar = `FINANCEIRO_SETOR.obrigacoes()` + Controle de boletos; a mesma conta nos dois lugares conta uma vez.
- Pagos = baixas do sistema (`movimentosV48`) + boletos marcados como pagos + saídas do Fluxo de caixa sem baixa + folha fechada + lenha do histórico.
- Mesmo valor, dia próximo e mesmo nome ou área = um pagamento só. Na dúvida vai para **A conferir** e fica fora da soma até alguém decidir.
- Nada dá baixa sozinho: Pagar abre as janelas que já existiam (Contas a pagar, Lenha, Controle de boletos).

## O que grava
- Lançamento novo: uma conta comum do Financeiro (`fin`, tipo `titulo`) com o campo `pg390` (área, categoria, quantidade, valor unitário).
- Decisões de "A conferir" e correção de categoria: um registro próprio (`fin`, `pgDecis`). O lançamento de origem não é alterado.
- Sem tabela nova e sem migração.

## Voltar como era
Tirar os blocos `pagamentos-v390-css` e `pagamentos-v390` e as classes `pgt-*` das listas do `v358-camadas`. Os lançamentos feitos por aqui continuam em Contas a pagar.

Código: bloco `pagamentos-v390` (`PG390`). Classes `pgt-*` (o prefixo `pg-` já era de outras telas).
Teste: `node scripts/construir.mjs && node scripts/testar-pagamentos-v390.mjs`.
