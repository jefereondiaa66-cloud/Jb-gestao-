# V358 · Vidro em camadas no programa inteiro (29/12/2026)

Pedido do dono: vidros em camadas em todas as telas do JB ERP, para todos, sem deixar nada de fora. Ele viu a explicação e a
prévia (celular, computador e janela de lançamento) e mandou publicar no programa inteiro.

## O problema
O "Vidro claro" já existia, mas quase não aparecia: `html.casca2.casca2 .main{background:var(--papel)!important}` cobria o fundo
colorido, e sobrava cartão branco em cima de cinza claro.

## As quatro camadas
1. **Fundo** (`body::before`, fixo): barro e rosado suaves, mais um tom da cor de destaque do tema. Não acompanha a rolagem.
2. **Placas** (`.painel`, `.bloco`, `.c2-blk`, `.vdp-card`, `.hero`, `.pp-niv`…): vidro que junta cada parte, com duas lâminas atrás.
   Placa dentro de placa não repete as lâminas. Faixas de filtro e abas: vidro fino.
3. **Cartões** (`.kpi`, `.c2-tile`, `.spot-card`…): quase brancos, na frente. Cartão vermelho ou colorido mantém a cor.
4. **Barras e janelas**: topo, barra do celular, menus e janelas flutuam por cima.

## Decisões
- **Só as barras e os menus desfocam.** O fundo é liso e parado, então desfocar atrás de placa não muda nada na tela e pesa.
  Antes, tabelas inteiras tinham desfoque; agora nenhuma tem.
- **iPhone antigo:** o desfoque sai também com `-webkit-`, e o fundo não usa `background-attachment:fixed`.
- **Janela de lançamento com fundo limpo** (o dono não gosta de borrão atrás) e campos em fundo branco.
- **Janela pequena** (ex.: Perda de combustível): com a paleta azul-claro o véu ficava azul-escuro chapado, porque o adaptador de
  cores trocava o preto transparente por uma cor cheia. Agora a tela aparece atrás.
- No celular o topo e a barra de baixo são quase cheios e a placa vai até perto da borda, para o cartão não encolher.
- As cores vêm das variáveis do tema: seguem a paleta e o modo escuro. A Controladoria, que tem claro e escuro próprios, recebe as
  camadas por dentro do desenho dela.
- Textos de apoio (`--suave`, `--fraco`) um pouco mais escuros no claro, para compensar o fundo com cor.
- Fora do visual, de propósito: impressão, PDF, cupom, a folha do documento e a câmera do ponto facial.

## V364 · Topo cheio no celular (29/12/2026)
No celular o topo não desfoca, então tem de ser cheio. A regra que trocava `--vc-barra` por `--vc-cheia` perdia para a do modo claro
(seletor mais forte) e o topo ficava com 66% a 82% de branco: o texto que rolava aparecia atrás do nome do setor. Agora o fundo do
`header#top` no celular é `--vc-cheia` por cima de `--vc-base`, sem transparência no claro nem no escuro, e a faixa Módulos/Novo do
Setor Pessoal também. No computador nada mudou. O teste confere os dois modos.

## Páginas de fora do programa
Entrada com login (`nuvem/jb-nuvem.js`), motorista, funcionário, JB Ponto e administração levam o mesmo desenho, cada uma num trecho
marcado `V358 … fim V358`.

## Ligar e desligar
Configurações › Aparência › **Vidro em camadas** (só o dono vê). Grava `config/aparencia` → `vidroCamadas:false` e vale para todos na
hora; volta o Vidro claro de antes (classe `sem-camadas` no `<html>`). As páginas de fora não dependem da chave.

## Conferência
- `scripts/testar-vidro-camadas.mjs`: 40 telas de todos os setores no computador e no celular (`TODAS=1` confere todas).
- `verificar.mjs`, grupo `vidro`. O bloco `v358-camadas` tem de ser o último do arquivo.

## Reverter
Desmarcar a chave, ou voltar o commit da V358. Nenhum dado, cálculo, permissão ou navegação mudou.
