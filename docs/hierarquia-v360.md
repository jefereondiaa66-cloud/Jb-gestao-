# Hierarquia visual (V360, refeita na V366 em 29/12/2026)

Pedido do dono depois de ver a V360 no ar: "queria todos os painéis que estavam como antigamente, mas só com essa mudança". A V360
simplificava cartões, listas, filtros e cores, e isso fez coisas sumirem da vista (ícones, cartões que viraram linha, rótulos das listas).
Na V366 a tela inteira volta ao desenho de sempre. Ele viu as imagens de antes e depois e mandou publicar.

## O que muda na tela
- **Botão principal** (o último `.btn.pri` do alto da tela; exportar, imprimir e voltar nunca são): maior. No celular vem primeiro e ocupa
  a largura; nas listas, onde ele fica ao lado do título, continua ao lado do título. No computador fica onde estava; se estava no meio da
  fila, vem para o começo.
- **Atalhos em cartão** (Vendas, Pessoal, Lenha): o principal com o nome maior; no celular ocupa a linha e, se sobrar um cartão sozinho no
  fim, ele fecha a linha.
- **Número principal** (`.c2-kdest`, `.pri` ou o primeiro do painel): cresce até onde couber no cartão que já existia. Estoque com vários
  produtos já era o maior da tela e fica como era.

## V372 (29/12/2026): "apareceu e não aparece mais"
O dono viu a hierarquia sumir depois da V366. Três pontos corrigidos:
- **Número principal menor que os vizinhos.** Em dia com movimento, em Vendas no computador, "R$ 7.324,79" não cabia ao lado do ícone (6 cartões
  numa linha) e o ajuste da V298 o encolhia para 18,7 contra 20 dos vizinhos. Os testes usavam um dia sem venda ("R$ 0,00") e não viam.
  Agora, se ao lado do ícone o número não chega a 1,5 vez os vizinhos, ele desce para baixo do ícone e usa a largura toda do cartão
  (`hv-emb`). Os ajustes antigos de tamanho (V178 e V298) não mexem mais no número principal.
- **Celular girado.** Ao virar de lado e voltar, o botão principal perdia a largura toda. Agora a fila é medida de novo quando a largura muda.
- **No computador quase não se notava.** O botão principal tinha 48 de altura contra 40 dos outros; agora tem 56, com letra maior.

Na Controladoria, a Receita bruta passa a ser o número principal e não sai mais cortada com reticências. No notebook os seis cartões são
estreitos e ela fica do tamanho dos vizinhos; no tablet e em tela maior, cresce.

## O que não muda
Cartões, ícones, cores, ordem, listas e rótulos, mês, filtros, módulos, favoritos, janelas, modo escuro, impressão e o lançamento de venda
(`#/venda`, pedido dele em 09/12/2026). Nada é tirado, criado ou trocado de lugar na página: o bloco só põe classes `hv-*`.

## Como funciona
Bloco `v360-hierarquia` (estilo) e `v360-hierarquia-js`, logo antes do `v358-camadas`, que continua sendo o último. Classes: `hv-ac` fila do
botão principal, `hv-l` fila com linha própria no celular, `hv-p` botão principal, `hv-at` atalhos, `hv-ult` último atalho sozinho, `hv-1`
cartão principal, `hv-emb` cartão principal estreito, `hv-num` número principal. Tela nova entra sozinha se usar `.sec-cab > .acoes`, `.btn.pri` e um painel de números.
Páginas de fora (motorista, funcionário, administração): trecho `V360/V366 … fim V360`. O JB Ponto ficou como era.

Ficaram da V360 dois consertos: em "Lançamentos do setor", o acerto de maiúsculas dos nomes (V343) parava na segunda coluna; e a tarja
escura atrás do texto pequeno do cartão em destaque (agora corrigida na origem, no Vidro claro).

## Ligar e desligar
Configurações › Aparência › **Hierarquia visual** (só o dono vê). Grava `config/aparencia` → `hierarquia:false` e vale para todos na hora.

## Conferência
- `scripts/testar-hierarquia.mjs`: compara cada tela com a chave desligada e ligada, **peça por peça** (letra, cor, borda, sombra, largura,
  ícone), e falha se algo além do principal mudar. `TODAS=1` confere todas as telas; `SO=` uma largura; `TELAS=` só algumas.
- `verificar.mjs`, grupo `vidro`: cada regra só pode mirar o principal e não pode mexer em cor, borda, sombra nem esconder nada.

## Reverter
Desmarcar a chave, ou voltar o commit. Nenhum dado, cálculo, permissão ou navegação mudou.
