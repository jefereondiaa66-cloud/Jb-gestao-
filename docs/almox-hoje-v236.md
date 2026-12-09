# Compras de hoje e Saídas de hoje mais bonitas + listas que não quebram (V236)

Pedido do dono: as janelas **Compras de hoje** e **Saídas de hoje** do Almoxarifado estavam simples e feias. Ele mandou um modelo de como quer e pediu o desenho do programa (o Vidro claro).

## O que mudou (só com o Vidro claro ligado)

- **Cabeçalho azul-marinho** com ícone, título, data e uma linha vermelha embaixo.
- **Barra do total** escura, com o ícone de moedas, o total do dia e a quantidade de lançamentos.
- **Linhas** com ícone redondo colorido por tipo: cozinha, limpeza, EPI, material e requisição. Nas compras, uma bolinha mostra a situação (amarela, verde ou vermelha).
- **Botões** no rodapé: um com contorno (ver tudo) e um principal em vermelho (a ação de sempre).
- Janela mais larga (até 580 px) e ajustada para celular.

Tudo o que a janela já fazia continua: abrir o lançamento pela linha, ir para o histórico, lançar nova entrada ou saída. Quem não usa o Vidro claro vê a janela antiga, igualzinha.

## Listas em cartões que quebravam letra por letra

Em telas médias (1024 a 1280 px) os detalhes do cartão (SALDO, DOCUMENTO, ORIGEM) ficavam tão estreitos que o texto quebrava letra por letra. Agora, quando o menor detalhe fica com menos de 84 px, a tabela troca para o desenho compacto do celular (classe `lc-estreito`) e volta ao normal quando há espaço (folga de 16 px para não ficar trocando). Telas grandes (1440 px ou mais) e celulares ficam como estavam.

## Onde está no código

`app/jb-gestao.html`:

- JS: `grupoHojeAlm`, `ICO_HOJE_ALM`, `SVG_HOJE_ALM`, `icHoje`, `linhaHojeAlm` e o começo de `abrirHojeAlm`.
- CSS: `alm-hoje-v236-css` e `lista-cartoes-estreito-v236`.
- Listas: função `apertar` dentro de `lista-cartoes-js`; `window.JB_LC_MEDIR` faz `ajustarColuna` (V129) e `vestir` (V213) medirem sempre no desenho normal.

## Reversão

Nenhum dado nem migração. Para voltar, basta reverter o commit; sem o Vidro claro nada muda.

Testes: `node scripts/verificar.mjs`, `testar-lanc-filtros`, `testar-comprovante-primeiro`, `testar-vidro-claro`, `testar-almox-portas`, `testar-almox-compra-entrada`, `testar-navegacao`.
