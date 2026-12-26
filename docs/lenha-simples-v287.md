# Setor da Lenha mais simples (V287, 22/12/2026)

Pedido do Jeferson: tirar da frente o que é repetido, sem apagar nada, e poder voltar como estava.

- Na frente: Chegou lenha, Queimou lenha, Levar para a fábrica, Pagar fornecedor, Fornecedor levou combustível, bota ou EPI;
  Contas a pagar, Compras, Consumo nos fornos, Estoque; Saldo e extrato dos fornecedores, Pagamentos por forma, Relatórios.
- O resto continua em “Mais funções”, “Mais relatórios” e “Ver mais números”.
- “Contas a pagar” e “Contas a pagar vencidas” (relatórios da Lenha) abrem em “Todo o período”.
- Nenhum cálculo, permissão ou dado mudou. Código: bloco `v287-lenha-simples` (`LENHA_SIMPLES_V287`).
- **Voltar como era:** Funções (Módulos) › Mais funções › “Voltar à tela completa da Lenha”. Só o administrador; vale para todos
  (`config/empresa` → `lenhaCompleta: true`). No mesmo lugar, “Usar a tela simples da Lenha”.
- Teste: `node scripts/testar-lenha-simples-v287.mjs`.

## V288: metragem de cada fornecedor por mês (22/12/2026)
Pedido do Jeferson. Tela `#/lenhaMetragem` (mês a mês e tabela do ano, PDF e Excel), quadro no início da Lenha e relatório `rc_lenha_m3`.
Soma os m³ medidos nas entregas, pela data da entrega; canceladas e saldos anteriores ficam fora. Só leitura (`LENHA_M3_V288`).

### V289: relatório do mês com metros, preço unitário e valor total
Pedido do Jeferson. A mesma tela passa a ser o "Relatório do mês por fornecedor": metros, preço por m³, valor total e entregas, com o total em metros e em dinheiro.
Preço unitário = valor ÷ metros; com mais de um preço no mês, mostra a média e quantos m³ foram a cada preço. Tabela do ano em R$ ou em m³.

## V290: METRAGEM E VALOR TOTAL POR FORNECEDOR e SALDOS DEVEDORES E PAGAMENTOS A FORNECEDORES
Pedido escrito do Jeferson (22/12/2026), só estes dois relatórios, só leitura.
- O primeiro é o da V289 com o nome pedido, filtro de fornecedor e cada carga (data, número, m³, valor por m³ e valor).
- O segundo é o `rc_lenha_saldo` (V185/V203) com o nome pedido. Mesmos saldos da conta do fornecedor no Financeiro; ganhou período, saldo inicial
  ("Saldo anterior a pagar" entra aqui) e as modalidades separadas em dinheiro, mercadoria (cimento, tijolos, combustível, EPIs) e ajustes.

## V292: SALDOS DEVEDORES E PAGAMENTOS A FORNECEDORES igual ao extrato impresso

O dono mandou a foto do extrato em papel e pediu o relatório igual. Com um fornecedor no filtro, sai o extrato dele (resumo, forma de pagamento,
entregas e pagamentos um a um com o saldo, créditos); com todos, a lista e o extrato de cada um em sequência no documento. Posição de hoje, desde o
início (saiu o filtro de período). Cimento, tijolos e loja só aparecem para quem recebeu. Só leitura.

## V293: dia da semana e descrição curta no extrato

No extrato do fornecedor, o dia da semana vem à esquerda da data, para todos. Só no usuário da Viviane a descrição é curta: "Lenha" (sem o número da
entrega) a forma de pagamento sem a conta e "Ajuste de saldo" sem o "(sem dinheiro)". Combustível continua completo; os valores são os mesmos.

## V295: total de cada fornecedor na metragem por carga

No METRAGEM E VALOR TOTAL POR FORNECEDOR, a lista "Metragem por carga" (tela, PDF, Word e Excel) traz uma linha de total depois das cargas de cada
fornecedor e, no fim, o total geral. Em `exportar`, a linha extra com `_sub` é o total de um grupo e `totalRot` é o nome da última linha.

## V296: metragem no quadro Compras do mês

No início da Lenha, o quadro "Compras em (mês)" mostra, embaixo do valor, os metros comprados no mês (a mesma conta do relatório de metragem).

## V309: sinal de + e - no extrato do fornecedor

Pedido do dono (23/12/2026). Em SALDOS DEVEDORES E PAGAMENTOS A FORNECEDORES, a entrega de lenha (e o saldo anterior a pagar) vem com "+" e o pagamento,
com "-", no resumo e na lista um a um (tela, PDF e Excel). Só a aparência: coluna com `sinal` em `exportar` e `htmlExtraRel`; nenhum valor muda.

## V310: CRÉDITOS DA CERÂMICA COM FORNECEDORES

Pedido do dono (23/12/2026). Quadro no início da Lenha com os fornecedores que receberam mais do que entregaram; `#/lenhaCreditos` lista quem deve e
`#/lenhaCreditos/<fornecedor>` mostra por quê (frase, resumo e histórico com + e -). PDF e Excel. Só leitura, mesma conta do relatório de saldos
(`LENHA_CREDITOS_V310`). Teste: `node scripts/testar-lenha-creditos-v310.mjs`.

## V311: pagamentos em vermelho

Pedido do dono (23/12/2026). No extrato do fornecedor e nos créditos, os valores de pagamento saem em vermelho (tela, PDF, Word e Excel); entregas e saldo
continuam como estavam. Coluna ou quadro com `pag:1` em `exportar`/`htmlExtraRel`; na tabela do documento, `vmC`.

## V313: Compras de hoje nos Indicadores principais

Pedido do dono (23/12/2026). O cartão "Compras de hoje" saiu de "Ver mais números" e voltou para os Indicadores principais do início da Lenha.

## V314: Relatório diário de lenha

Pedido do dono (23/12/2026). Tela `#/lenhaDiario` (ou `#/lenhaDiario/AAAA-MM-DD`), botão no início da Lenha e primeiro da lista de relatórios: chegada, queima,
lenha levada para a fábrica, pagamentos, combustível e mercadorias, estoque do dia, saldo de cada fornecedor, estornos e cancelamentos. PDF, Excel e resumo
para o WhatsApp. O dia é a data do lançamento; o que foi digitado no dia com outra data aparece à parte. Só leitura (`LENHA_DIARIO_V314`).
Teste: `node scripts/testar-lenha-diario-v314.mjs`.

## V317: Relatório diário de lenha em uma página

Pedido do dono (23/12/2026): mais fácil de ler e mais prático. Tela, PDF e WhatsApp com quatro números no alto, uma lista só ("O que aconteceu no dia"),
quanto falta pagar e o estoque. O que não houve vira frase, sem tabela vazia. O Excel continua com as partes detalhadas. Técnico: `folha` monta o documento
pelo gancho `opc.montar` de `exportar`; `m3ok` deixa o PDF mostrar m³.

V318: cada item do dia em uma linha só (sem nº da carga, preço por m³, destino e custo, que ficam no Excel).

V319: quando não houve chegada ou queima, o número é "0 m³" (antes "Nada").

## V334: Pagamentos por forma, separado por fornecedor

Pedido do dono (25/12/2026). `#/lenhaPagForma` passou a ter tela própria: um cartão por fornecedor (total, quanto em cada forma, cada pagamento ao abrir e o que
falta pagar), por mês, tudo ou datas. PDF, Excel e WhatsApp no mesmo formato. Só leitura (`LENHA_PAG_V334`). Teste: `node scripts/testar-lenha-pagamentos-v334.mjs`.

## V335: setor colorido

Pedido do dono (25/12/2026). Cada função tem uma cor, a mesma no botão, no módulo e na faixa do alto da tela: verde (chegou lenha, compras, metragem), laranja
(queima, combustível), vermelho (pagar, saldos), azul (estoque), roxo (créditos), turquesa (pagamentos por forma), marrom (início, diário, relatórios). Títulos de
22 px iguais em todas as telas e nomes de relatório sem caixa alta na tela (nos documentos continuam em maiúsculas). Só aparência: classe `lv335` na casca do setor,
bloco `v335-lenha-cores`. Os módulos passaram para logo depois dos indicadores. Desfazer: apagar os dois blocos. Teste: `node scripts/testar-lenha-cores-v335.mjs`.

## V336: painel Funções da Lenha

Pedido do dono (25/12/2026): o painel Funções saiu do branco e ficou numa cor só (azul escuro, escolha dele), com todas as letras do mesmo tamanho e peso e sem
maiúsculas; as legendas das listas da Lenha também saíram da caixa alta. Bloco `v336-lenha-funcoes-estilos` (só CSS, só na Lenha).

## V337: início da Lenha com a parte de cima branca

Pedido do dono (25/12/2026, foto marcada): no início, da saudação até os módulos volta ao branco; só "Chegou lenha" (verde) e "Estoque atual" (azul) ficam coloridos.
De "Créditos com fornecedores" para baixo continua colorido, e as outras telas também. O início usa a classe `lvini` na casca, no lugar de `lv335`.

## V338: Combustível e produtos dos fornecedores em forma de conta

Pedido do dono (26/12/2026, com fotos): deixar o relatório mais fácil e mais bonito de ler. Em `#/clComb`, as linhas corridas viraram um cartão por fornecedor com a
conta em pé (compras em aberto − combustível = falta pagar), a situação escrita (Falta pagar, Nada a pagar, Tem crédito) e os abastecimentos ao abrir. No alto, quanto
falta pagar somado. Ordena por quem tem mais a receber (ou combustível, ou nome). O `⋯` do cartão visualiza, imprime ou compartilha a conta só daquele fornecedor. Na lista
de lançamentos, os botões da linha, que só avisavam "não tem comprovante", passaram a abrir o comprovante (o da bomba é o do Setor de Combustível: `COMB_FORN_V338`), e o
filtro de fornecedor entrou na barra de filtros (saía da tela no celular). PDF e Excel ganharam a conta de cada fornecedor. Números de sempre (`resumoForn`, `alocCB`);
nada é gravado. Teste: `node scripts/testar-lenha-comb-forn-v338.mjs`.

## V339: todas as listas do setor em forma de conta

Pedido do dono (26/12/2026, com foto de Compras): deixar todos os relatórios do Setor da Lenha que estavam em linhas corridas como ficou a V338. Vale para toda lista em
cartões do setor (Compras, Consumo, Estoque, Movimentações, Fornecedores, Contas a pagar, Pagamentos, Relatórios, Custo, Diagnóstico, cadastros): nome e situação numa
faixa, uma informação por linha, valor principal grande embaixo, botões no pé e o total no mesmo desenho. No computador, os cartões ficam lado a lado (até três por linha,
ou mais em tela larga). As tabelas mês a mês seguem o mesmo cartão no celular e continuam tabela no computador.

Técnico: blocos `v339-lenha-listas` e `v339-lenha-listas-estilos`. O desenho é CSS sobre as classes de `lista-cartoes` (`lc-t`, `lc-s`, `lc-d`, `lc-g`, `lc-v`, `lc-a`), só
dentro de `.lv335` e só na tela (impressão, PDF e Excel não mudam). O script só esconde linha vazia, junta a unidade ao número, completa o nome da linha, pinta "falta
pagar" e tira o botão sem função. O início do setor (`.lvini`) e os outros setores não mudam. Desfazer: apagar os dois blocos. Teste:
`node scripts/testar-lenha-listas-v339.mjs`.

## V340: preço sem tabela por fornecedor

Pedido do dono (26/12/2026): tirar a tabela de preços por fornecedor da tela "Chegou lenha", porque estava desatualizada. Os preços foram apagados do cadastro dos 8
fornecedores que tinham (os tipos ficaram). O campo passa a vir da última carga do mesmo tipo. Correções no programa: o lançamento "Saldo anterior a pagar" não conta mais
como carga (o valor dele aparecia como preço por m³ em dois fornecedores), e, quando o tipo escolhido não tem preço conhecido, o campo fica em branco (o que foi digitado
não é apagado). Teste: `node scripts/testar-lenha-preco-v340.mjs`.
