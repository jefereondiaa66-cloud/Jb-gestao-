# V362 · Grade de 8 pontos no programa inteiro (29/12/2026)

Pedido do dono: aplicar a grade de 8 pontos no JB, explicar e mostrar imagens antes. Ele viu as prévias (celular, computador e
janela de lançamento) e mandou publicar em todo o programa, com autonomia para melhorar.

## O problema
Cada módulo escrevia o espaço que queria: 31 medidas diferentes na tela, só 1 em cada 10 múltipla de 8.

## A régua
- **Espaço:** 8, 16, 24, 32, 40, 48. O 4 é só para detalhe miúdo.
- **Linha de lista e de tabela:** a altura puxa para baixo (12 vira 8), para a lista não ficar comprida.
- **Botão e campo:** 40 ou 48 no computador; 48 ou 56 no celular (o principal é o maior). Quadradinho de ícone: 32, 40, 48.
- **Entre partes da tela:** 24. Borda da tela no celular: 16.

## Como foi feito
Cada medida fora da régua virou uma peça com o valor antigo de reserva: `padding:14px` → `padding:var(--jbg14,14px)`.
O bloco `<style id="jb-grade">` diz quanto a peça vale na tela (`--jbg14:16px`). Onde a peça não existe, vale o número antigo:
impressão, PDF, folha de documento (`.fvd`), planilha da produção (`.v283-f`), cupom, câmera do ponto e Word.
As páginas da nuvem recebem o mesmo bloco na montagem (`comTipografia`, em `scripts/construir.mjs`).

- `scripts/grade-8.mjs`: mostra o que está fora; com `--aplicar`, acerta e refaz o bloco. Pode rodar quantas vezes quiser.
- `<style id="v362-grade-ajustes">`: o ritmo das telas (distância entre partes, cartões de números, botões principais).
  Fica antes do `v360-hierarquia` e do `v358-camadas`; onde a hierarquia define tamanho, vale o dela, já na régua.
- `verificar.mjs`: as conferências antigas leem o programa sem as peças (`semGrade`); o grupo `espacos` barra espaço fora da régua.

## Consertos no caminho
- Janela "Nova admissão": os campos encostavam na borda do quadro.

## Ligar e desligar
Configurações › Aparência › **Grade de 8 pontos** (só o dono vê). Grava `config/aparencia` → `grade8:false` e vale para todos na
hora (classe `sem-grade` no `<html>`). As páginas de fora do programa não dependem da chave.

## Conferência
`scripts/testar-grade-8.mjs`: 41 telas de todos os setores no computador e no celular (`TODAS=1` confere todas), janelas de
lançamento, impressão, cupom, chave e páginas da nuvem.

## Reverter
Desmarcar a chave, ou voltar o commit da V362. Nenhum dado, cálculo, permissão ou navegação mudou.
