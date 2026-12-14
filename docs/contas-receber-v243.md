# V243 · Contas a receber no Setor Financeiro (10/12/2026)

Pedido do Jeferson: "PROMPT – DESENVOLVIMENTO DO MÓDULO DE CONTAS A RECEBER" (13 seções). Regra absoluta do pedido:
**não alterar, não substituir, não excluir e não modificar nenhuma funcionalidade do Contas a pagar**; só acrescentar um
módulo independente. Pela seção 12 do pedido, primeiro veio uma prévia com dados fictícios; a publicação veio depois da
aprovação expressa dele ("Publique na nuvem pra todos", 10/12/2026).

Bloco no programa: `<style id="contas-receber-v243-css">` e `<script id="contas-receber-v243">` no fim de
`app/jb-gestao.html`. Testes: `node scripts/testar-contas-receber.mjs` (programa real, banco simulado, dados fictícios) e o
grupo `contas-receber` do `node scripts/verificar.mjs`.

## 1. O que o usuário vê

Aba **Contas a receber** no Setor Financeiro (logo depois de MEIs), rota `#/fReceber`, com cinco telas:

- **Painel**: total registrado, recebido, pendente, vencido, a vencer, recebido no mês e inadimplência.
- **Contas**: lista com filtros e busca; nova conta única ou parcelada em até 12 vezes (a cada 30, 15 ou 7 dias, ou todo mês no mesmo dia); editar;
  receber; cobrar; renegociar; cancelar; ficha da conta com histórico, recebimentos, cobranças e anexos.
- **Recebimentos**: todos os recebimentos, com estorno (exige motivo).
- **Inadimplência**: contas vencidas por faixa de atraso, com cobranças e promessas de pagamento.
- **Relatórios**: 10 relatórios (geral, recebidas, pendentes, vencidas, recebimentos por período, por cliente, por forma de
  pagamento, parciais, previsão e inadimplência). Cada um mostra uma conferência de totais contra os lançamentos; saída em
  tela, PDF, impressão e Excel pelo padrão de documentos da empresa.

Situações: A vencer, Vencida, Recebida parcialmente, Recebida, Renegociada e Cancelada.

## 2. Onde os dados ficam (sem mudar o banco)

Nenhuma migração. Os registros usam a coleção que já existe do Financeiro (`fin`), com três tipos novos:

| Tipo | Conteúdo |
|---|---|
| `crtit` | a conta (título) a receber: cliente, valor original, vencimento, anexos, histórico |
| `crrec` | um recebimento (valor, multa e juros à parte, forma, conta de destino, estorno) |
| `crcob` | uma cobrança (contato, resultado, promessa de pagamento) |

Entram em `DATA.crTit`, `DATA.crRec` e `DATA.crCob` (leitura memorizada, como MEIs e Transferências). Tudo é gravado pelo
`gravar(...)` normal do programa: vai para o banco central, passa pelas permissões do Financeiro e pela auditoria do banco
(`seg.auditoria`) e também pelo registro de ações do programa (`logF('fReceber', ...)`). A numeração CR-0001, CR-0002...
é reservada por `reservarSeqV('numeracao/contasReceber')`, o mesmo mecanismo das vendas.

Registros nunca são apagados pelo módulo: estorno marca o recebimento, cancelar marca a conta, renegociar marca a antiga e
cria as novas.

## 3. Regras de negócio

- Recebimento nunca passa do saldo em aberto da conta. Desconto também abate a conta. Multa e juros são lançados à parte
  (não abatem o saldo), e a entrada no caixa é valor + multa + juros.
- Estorno exige motivo, não apaga o recebimento (fica marcado, com quem e quando) e devolve o saldo à conta.
- Cancelar só vale sem recebimento ativo; antes é preciso estornar.
- Renegociar cria novas contas somando o saldo em aberto, marca a antiga como Renegociada (saldo zero), então o mesmo
  dinheiro nunca aparece duas vezes nos totais. Se a gravação parar no meio, o aviso diz o que ficou gravado.
- Conta repetida (mesmo cliente, documento, valor e vencimento) é recusada; CPF/CNPJ é validado; vencimento não pode ser
  antes da emissão; clique repetido grava uma vez só.
- Multa de 2% e juros de 1% ao mês aparecem como **previsão** nas contas vencidas (botão "Usar a previsão" ao receber e
  total "atualizado" na Inadimplência); o usuário pode digitar outros valores.
- Quem vê: admin, financeiro e gerente. Quem lança, recebe, estorna, renegocia e cancela: admin e financeiro.

## 4. Ligações com o resto do sistema (só leitura, sem tocar no Contas a pagar)

- **Caixa e bancos / Fluxo realizado**: cada recebimento não estornado entra **uma vez** pelo gancho `window.MOV_EXTRA`
  (chave `rc:<id>`), como entrada na conta escolhida; o saldo do banco ou do caixa sobe.
- **Fluxo de caixa › Previsto**: o saldo em aberto das contas entra pelo gancho `window.CR_PREVISTO`. É a **única linha
  alterada no código antigo**: `aReceber()` passou a somar o que o gancho devolve.
- **Pesquisa do sistema**, **menu do Financeiro**, **permissões** e **rotas do setor** pelos mesmos ganchos usados por
  MEIs, Transferências e pelo Controle por grade.
- O módulo é **independente do Setor de Vendas**: não importa venda a prazo sozinho. A tela "Nova conta" avisa que venda a
  prazo já lançada em Vendas é recebida lá; usar este módulo para fretes, aluguel de máquinas, paletes cobrados, sucata e
  renegociações, para o mesmo dinheiro não entrar duas vezes no Caixa.

## 5. Testes

`node scripts/testar-contas-receber.mjs` (25 conferências): tela nova vazia e sem exemplos, cinco telas, permissões,
cadastro único (clique triplo grava uma vez), validações, parcelado 3x com soma exata, recebimento parcial e total,
recebimento acima do saldo recusado, multa e juros à parte, estorno, cobrança, renegociação, cancelamento, painel
coerente, 10 relatórios conferidos, exportação, entrada única no Caixa e bancos, Fluxo previsto, **Contas a pagar
intacto** (mesma conta, sem pagamento, tela abrindo), pesquisa e dados que sobrevivem a atualizar a página.
O grupo `contas-receber` do `verificar.mjs` confere por texto que o módulo não escreve em `fTitulos`/`fPagamentos` e que a
única mudança no código antigo é a linha do `aReceber()`.

## 6. Limites conhecidos

- Excel e PDF dentro do visualizador do Claude podem não baixar; na nuvem e no navegador funcionam.
- Multa 2% e juros 1% ao mês são sugestão, não regra do contrato de cada cliente.
- Cobrança é registro (contato, resultado, promessa); o módulo não envia mensagem pelo WhatsApp.

## 7. Para desfazer

Reverter o commit da V243 (`git revert <commit>`) ou usar a ação "Reverter publicação" do GitHub Actions. Os registros
`crtit`, `crrec` e `crcob` já gravados continuam no banco (nada é apagado); voltam a aparecer quando o módulo for
publicado de novo.
