# V333 · Balanço Patrimonial na Controladoria (25/12/2026)

Pedido do dono: criar **só a estrutura** do módulo, sem importar, vincular, distribuir ou reclassificar nenhum saldo.

## Onde fica
Controladoria › Resultado › **Balanço Patrimonial** (rota `#/ctlBal`). Mesma permissão do setor.

## O que tem
- **Balanço**: Descrição, Nota, saldo anterior, saldo atual, variação em R$ e em %. Data inicial e final, visualização mensal,
  trimestral e anual, comparação com a véspera da data inicial, o ano anterior, 31/12 do exercício anterior ou outra data. PDF, impressão e Excel.
- **Informar saldos**: digitação manual, por data. Conta redutora é digitada positiva. Em branco é diferente de zero.
- **Contas**: contas e subgrupos novos, ou "Classificar depois". Conta criada pode ser arquivada, nunca apagada.
- **Conferência**: Não conferido, Divergente, Fecha com ressalvas ou Conferido, com a lista do que falta.
- **Integração**: desligada. O tipo `bpvinc` está reservado; nada lê nem grava esse tipo.

## Normas
Lei 6.404/1976 (arts. 178 a 182) e CPC 00 (R2). Apresentação: CPC 26 (R1) até o exercício de 2026; **CPC 51 (NBC TG 51) para exercícios
iniciados a partir de 01/01/2027**. O texto do relatório muda sozinho conforme o ano.

## Onde os dados ficam
Coleção `ctl`, sem migração. Dois tipos novos:

| Tipo | Campos |
|---|---|
| `bpconta` | `nome`, `pai` ('' = sem classificação), `sub`, `red`, `livre`, `arq` |
| `bpsaldo` | `ref` (AAAA-MM-DD), `s` {conta: valor}, `n` {conta: nota}, `vazias` [contas confirmadas sem saldo] |

O botão Backup da Controladoria não inclui estes registros; a cópia diária do banco inclui.

## Código e testes
Bloco `balanco-v333` no fim de `app/jb-gestao.html`; fora dele, só a rota, o item do menu, a tela e o ramo do "Imprimir relatório › Esta aba".
Testes: `node scripts/testar-balanco-v333.mjs` e o grupo `balanco` do `verificar.mjs`.

## Desfazer
`git revert` do commit. Os registros `bpconta` e `bpsaldo` ficam no banco sem efeito.
