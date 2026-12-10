# Almoxarifado em portas (V213)

Objetivo: o Paulo (Almoxarifado) não ter mais duas telas fazendo a mesma coisa. Cada situação do dia a dia tem **uma porta**.

## Portas

| Situação | Onde fica | O que faz |
| --- | --- | --- |
| Chegou mercadoria **com nota e fornecedor** | **Entrada de compra** (`#/almEntrada`) | Dá entrada no estoque, entra em "Compras de hoje" e lança a conta a pagar (boleto). A foto da nota virou botão **Tirar foto da nota** dentro desta tela. |
| Entrou produto **sem compra** (saldo inicial, sobra, doação, devolução) | **Entrada sem compra** (`#/almSemCompra`) | Dá entrada no estoque, sem fornecedor e sem conta a pagar. Não aceita o motivo "Compra". |
| Saiu produto | **Saída** (tela de saída de sempre) | Sem mudança. |
| Consultar o que já foi lançado | **Histórico** | Uma aba só, com a barra **Entradas · Requisições · Movimentações · Ajustes**. |

## Avisos novos

- **Contagem em dobro**: se o mesmo produto entrou por nota e agora vai entrar por saldo inicial (ou o contrário) nos últimos 30 dias, o sistema pergunta antes de somar.
- **Compra sem conta a pagar**: o Início do setor mostra uma caixa vermelha (aparece mesmo com os avisos desligados) com o link da entrada. Na entrada, o botão **Lançar a conta a pagar** cria a conta.
- **Marca**: o cadastro rápido de produto tem o campo **Marca**. Mesmo nome com marca diferente é produto novo; mesmo nome e mesma marca soma no que já existe. Se o nome já existe sem marca (ou com marca), o sistema avisa antes de criar.

## O que não mudou

Estoque / Produtos, Cozinha, Limpeza, Saldo em tabela, Itens e Grupos de materiais ficam exatamente como estavam. O bloco V213 só mexe no menu do setor, nas telas de histórico (barra), na Entrada de compra e na tela nova.

## Onde está no código

`app/jb-gestao.html`: bloco `V213` antes de `window.ALM_V146=` (`HIST_ALM`, `abasV213`, `barraHistAlm`, `dobroSem`, `dobroCompra`, `portasAlm`, `telaSemCompra`, exporta `window.ALMOX_V213`).

Testes: `node scripts/verificar.mjs` (item `almox-portas`) e `node scripts/testar-almox-portas.mjs`.
