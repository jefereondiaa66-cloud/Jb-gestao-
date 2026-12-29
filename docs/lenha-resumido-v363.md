# V363 · Lenha: extrato do fornecedor no modelo Resumido (29/12/2026)

Pedido do dono, com a foto da planilha da responsável pela Lenha: o relatório do sistema fica como está; ela precisa de um complemento mais curto,
no formato da planilha, para mandar pelo WhatsApp.

## Como ficou
Lenha › Relatórios › Saldos devedores e pagamentos a fornecedores: dois botões acima da lista, **Completo** e **Resumido**. Abre sempre no Completo.

- **Resumido:** um quadro por fornecedor com saldo, com o nome e o valor em cima e a tabela da planilha: Data, M³, Entrega, Descrição, Pagamento, Saldo.
- **Recorte:** começa da última vez em que a conta zerou (a linha que zerou aparece). Passou de 10 linhas: as 10 últimas, sem cortar um dia ao meio,
  com "Saldo anterior" na primeira linha.
- **Descrição curta:** Lenha, Pix, Dinheiro, Cheque, Tijolos, Combustível, Cimento, Loja (os nomes da V334). O mesmo cheque, Pix, dinheiro ou ajuste
  que pagou várias entregas no dia aparece uma vez, somado.
- **Imagem:** no computador copia a tabela como foto (colar no WhatsApp com Ctrl + V); no celular abre o compartilhar, com "Fulano: falta pagar R$ …".
  Onde o navegador não deixa, baixa o PNG.
- Visualizar, PDF, Imprimir, Compartilhar, Excel e CSV do alto saem no modelo escolhido.
- Quem está quitado sai da lista e é citado embaixo; escolhendo o nome no filtro, aparece.

## Código
Bloco `v363-lenha-resumido` (`LENHA_RESUMO_V363`) e `v363-lenha-resumido-estilos`. Troca `rc_lenha_saldo.b` só quando `UIRV.resumo === '1'`; a escolha
vale até fechar o programa e não é gravada. Só leitura: a conta é a do Completo (`relSaldosLenhaV`, `movsSaldoL`).

## Conferência
`scripts/testar-lenha-resumido-v363.mjs` e o grupo `lenha` do `verificar.mjs`. O Completo (tela e documento) foi comparado antes e depois, com todos os
fornecedores: igual.

## Reverter
Apagar os dois blocos e a chamada em `telaRelVendasV`, ou voltar o commit. Nenhum dado mudou.
