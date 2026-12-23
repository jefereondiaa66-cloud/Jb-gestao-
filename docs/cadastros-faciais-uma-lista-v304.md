# Cadastros faciais com uma lista só (V304 · 23/12/2026)

Pedido do dono: "Tem 2 fichas de cadastro, tá muito bagunçado. Deixa só uma ficha lá, que mostra que estão cadastrados,
que não estão cadastrados."

## O que havia

Na tela **Cadastros faciais** (Setor Pessoal › Ponto › Gestão do ponto › Cadastro facial), no visual Vidro claro, que
está ligado para todos desde 08/12/2026, apareciam duas fichas das mesmas pessoas:

1. em cima, a peça do desenho: três indicadores, o quadro escuro da câmera e a lista "Situação", com a situação
   abreviada (ok, falta, desativado) e só o botão Cadastrar ou Refazer;
2. embaixo, a "Tela de sempre · todas as funções, filtros e colunas": outros quatro indicadores, os filtros e outra
   lista, com o termo de ciência e os botões de desativar e apagar.

Os números ainda não batiam. Quem estava com o reconhecimento desativado contava como "sem cadastro" em cima e como
"desativado" embaixo: no exemplo do teste, "Sem cadastro 5" em cima e "4 sem cadastro facial" embaixo. No celular a
tela tinha 3.500 pontos de altura.

## Como ficou

Uma ficha só, a do desenho, agora completa:

| Parte | O que mostra |
|---|---|
| Indicadores | Com cadastro, Sem cadastro (quem não tem registro nenhum) e Desativados. A soma dá o total de pessoas |
| Quadro da câmera | O mesmo de antes (pedido de 14/12/2026). Leva ao cadastro do próximo sem cadastro. Texto atualizado: 7 etapas guiadas na tela e por voz |
| Lista "Situação" | Cada pessoa com nome, matrícula e setor, e a situação por extenso: **Cadastrado**, **Sem cadastro** ou **Desativado**; capturas e data; termo de ciência; última marcação |
| Filtros | Todos, Sem cadastro, Cadastrados, Desativados e Sem termo, cada um com a contagem. A pesquisa acha por nome, matrícula ou setor |
| Ações | Sem cadastro: **Cadastrar**. Cadastrado: **Refazer** e o menu "⋯" (registrar o termo, desativar, apagar). Desativado: **Reativar** e o menu "⋯" (refazer, registrar o termo, apagar) |
| Avisos | O da LGPD (cadastro de quem não está mais ativo, com o botão Apagar) e o de que a câmera só abre na nuvem |

Quem abre a lista primeiro vê quem falta cadastrar; depois os desativados e, por último, os cadastrados. No celular,
quem não tem cadastro mostra só o nome, a situação e o botão (as outras linhas seriam só traços). Com a mesma lista de
exemplo, a tela do celular ficou cerca de um quarto mais curta e a do computador, um terço.

Tamanhos de tela: conferida em 16 larguras, de 360 a 1920 pontos, sem botão cortado nem rolagem de lado. Em tela média
(até 1180 pontos) o quadro da câmera fica em cima e a lista usa a largura toda; o oval do quadro deixou de passar por
cima do nome de quem é o próximo, no celular e no tablet.

Nada foi tirado:

- As ações são as mesmas funções do ponto, pelo `JB_PONTO.acaoRosto` (só as cinco do cadastro facial). Cada uma
  confere a permissão e pede a confirmação de sempre.
- A tela de sempre continua montada; só não aparece nesta aba enquanto a lista nova está na tela. Se a peça nova não
  for montada, ou num navegador antigo que não entende a regra de aparência (`:has`), a tela de sempre aparece como
  antes.
- Com o Vidro claro desligado, a tela é a de sempre, sem mudança.
- Nenhum dado é gravado ao abrir a tela. Nenhuma migração.

## Junto, no cadastro facial guiado

- Os botões do cadastro (Capturar agora, Reiniciar, Cancelar) não cortam mais o texto quando a letra do aparelho é
  larga ou está aumentada: quebram em duas linhas. A verificação do GitHub mostrou "Capturar ago…" no celular com a
  fonte daquela máquina; nos celulares com a letra padrão o texto já cabia.
- A orientação da câmera de trás ficou mais curta ("É a esquerda de quem está diante da câmera."), para não empurrar
  o quadro por cima da marca do rosto em tela pequena.

## Arquivos

| Arquivo | Mudança |
|---|---|
| `app/jb-gestao.html`, bloco `vidro-dp-3` | `vestirRostos` refeita (uma lista), `ACAO['rost-cad']`, `ACAO['rost-ato']`, `ACAO['rost-mais']` |
| `app/jb-gestao.html`, estilo `vidro-dp-6` | Aparência da lista; a tela de sempre não aparece nesta aba; celular |
| `app/jb-gestao.html`, bloco `ponto-facial-v126` | `JB_PONTO.rostos()` com a data do cadastro e do termo; `rostosProntos`, `gereRostos`, `rostosDeInativos`, `acaoRosto` |
| `app/jb-gestao.html`, estilo `cadastro-facial-v299-css` | Botões do cadastro sem corte |
| `scripts/verificar.mjs` | A exceção registrada (o que deixa de aparecer e por quê) e as conferências da lista única |
| `scripts/testar-vidro-pessoal-2.mjs` | 16 conferências novas: uma lista no celular e no computador, contagens, filtros, pesquisa por setor, cada ação com o que fica gravado, e a tela de sempre com a chave desligada |
| `scripts/testar-ponto-facial.mjs` | Quando o nome não aparece na tela do ponto, o teste mostra o que a tela estava fazendo. A espera do aviso "Já existe uma marcação neste horário" passou de 60 para 100 s (o ponto só repete o aviso 60 s depois; em máquina lenta o teste falhava por pressa). Se o dia vira no meio do teste (meia-noite), o teste avisa que as falhas da jornada podem ser só disso |

## Como voltar atrás

GitHub › Actions › "Reverter publicação", para o commit da V303 (`9d2d359`). Nada no banco precisa ser desfeito.
