# Almoxarifado no visual "Vidro claro" — parte 1 (V303, 22/12/2026), parte 2 (V305) e parte 3 (V306 e V307, 23/12/2026)

Pedido do dono: o Setor do Almoxarifado igual ao desenho aprovado e **funcionando**, do mesmo jeito que foi
feito no Setor Pessoal (`docs/vidro-pessoal-dp.md`). Esta é a parte 1: alicerce, Início e telas de produto.

## Como entra

- Blocos `vidro-alm` (estilo e programa), no fim de `app/jb-gestao.html`.
- Só com a chave **Vidro claro** ligada (`html.vis-vc`, V154) e só nas telas do Almoxarifado
  (a tela tem a classe `alm-ui`; o bloco põe `body.vc-alm`). Toda regra de aparência começa por
  `html.vis-vc body.vc-alm`. Sem a chave, a tela é exatamente a de antes.
- Uma passada depois de cada desenho da tela (um observador em `#conteudo`), como no Setor Pessoal.
- **Nada é gravado** no banco. A única coisa guardada é a escolha Cartões/Lista, no próprio aparelho.
- **Nada sai da página**: botões, campos, filtros, abas e indicadores de antes continuam. O que o desenho
  mostra de outro jeito (os três indicadores de estoque, quatro atalhos repetidos e o filtro de grupo no
  computador) fica recolhido, e a peça nova mostra o mesmo valor e leva ao mesmo lugar.

## O que mudou

### Em todas as telas do setor
- **Faixa de telas** no alto: as mesmas abas do menu do setor, com a mesma regra de quem vê (a faixa
  aciona a própria aba do menu). "Mais" mostra as outras telas.
- **Cabeçalho**: quadrado colorido por tela e trilha "Setor do Almoxarifado › tela".
- **Conserto no celular**: o título não fica mais por baixo dos botões do cabeçalho (acontecia no Histórico).

### Início
- Saudação com os botões **Compras de hoje** e **Saídas de hoje** (abrem as janelas de sempre).
- As quatro portas com a cor do desenho.
- Indicadores em quatro por linha.
- **Os três estoques** (Almoxarifado, Cozinha, Limpeza) em cartão grande: valor e contagem são os do
  próprio indicador; abaixo do mínimo, sem valor e saídas do mês (repartidas pela categoria do produto)
  vêm dos dados.
- **Para conferir no estoque** em lista (mesmos números, mesmos destinos).
- **Saídas da semana por setor**: requisições dos últimos 7 dias, pelo custo, da maior para a menor.
  Entrega de EPI aparece em separado (não tem setor de destino).
- Módulos e Atalhos favoritos lado a lado; Lançamentos do setor no fim.

### Estoque / Produtos, Limpeza e Cozinha
- Produtos em **cartões** (faixa colorida pela categoria), com os mesmos botões; o botão **Lista** volta à
  lista de antes. No celular continua a lista.
- **Grupos em botões**: mexem no mesmo filtro de grupo da tela.
- **Valor por categoria** (só no Estoque / Produtos): produtos, com saldo, abaixo do mínimo, sem valor e
  valor; tocar na categoria filtra a lista.

## Regras de negócio
Nenhuma regra, conta, fórmula ou permissão foi alterada. As contas novas só leem o que já existe
(`ALM_V56`, `ALM_V146`, `ALMOX_V52`).

## Testes
- `node scripts/testar-vidro-almox.mjs` — 266 conferências (262 na V303; 4 novas na V305), em 1280 px e 390 px, com dados inventados:
  sem a chave nada muda; faixa igual ao menu nas 22 telas; Início; produtos; nada estoura a tela; nada
  gravado; nenhum erro de JavaScript.
- `node scripts/verificar.mjs` — teste "Almoxarifado no visual Vidro claro (V303, parte 1)".

## Parte 2 — lançamentos (V305, 23/12/2026)

Blocos `vidro-alm-2` (estilo e programa), logo depois da parte 1. A parte 1 ganhou a porta
`JB_VIDRO_ALM.reg(função)`: as partes seguintes rodam na MESMA passada, depois da conferência da chave e da
tela, sem observador novo. As janelas ficam fora da tela (`body > .veu`), por isso têm um vigia só para
elas, que só existe enquanto a janela está aberta e só dentro do Almoxarifado.

### O que mudou
- **Entrada de compra e Nova requisição** (novo e editar): seções em cartão com título, campos em três
  colunas no computador, tabela de itens limpa, o produto da linha com a cor da categoria, o destino da
  linha ("Fica no Almoxarifado / mandar para o Combustível") em etiqueta que muda de cor, e o resumo com o
  total em faixa. O resumo continua ao lado (o desenho mostra embaixo, mas o resumo de verdade tem
  parcelas, conferência da nota e avisos, que não cabem numa faixa).
- **Lançar saída e Entrada sem compra**: os cartões de escolha com a cor do desenho.
- **Lançar por foto**: a área da foto com o quadrado azul.
- **Ficha da entrada**: total em vermelho, produtos com a cor da categoria, quadrado e trilha no cabeçalho.
- **Janelas do setor** (Saída de EPI, Saída sem cadastro, Lançar saída, Lançar entrada, Pôr valor, Editar
  entrada, Novo item, Novo funcionário, confirmações...): quadrado colorido pelo título, botão de fechar
  (aciona o "Voltar/Fechar/Cancelar" da própria janela; sem esse botão, não aparece), rodapé com os botões
  sempre à vista e, quando a janela tem seções, mais largura e três colunas no computador.
  "Compras de hoje" e "Saídas de hoje" ficam como estão (já têm o cabeçalho delas).
- **Ficha do produto**: no computador, a foto e o saldo de um lado e os dados do outro; saldo em vermelho.

### Conserto que vale com ou sem a chave (`alm-lanc-celular-v305`)
No celular, na Entrada de compra e na Nova requisição, a linha do item com produto escolhido empurrava o
formulário para fora da tela (586 px numa tela de 390 px; os campos ficavam cortados à direita). Acontecia
na versão publicada, com e sem o Vidro claro. O conserto só arruma espaço (quebra de linha e largura
mínima), só nas telas do Almoxarifado (`.alm-ui`) e só em tela estreita.

### Acerto na parte 1 (cartões de produto)
Nos cartões, só o nome e a foto abriam a ficha do produto; tocar no saldo ou no espaço livre do cartão não
fazia nada (na lista de antes, quase a linha toda era o nome). Agora qualquer parte livre do cartão abre a
ficha. Quem achou foi o teste antigo `testar-almox-compra-entrada` rodado com a chave ligada.

### O que NÃO foi feito, de propósito
- "Salvar como pendente" (aparece no desenho da entrada): seria uma função nova, com regra de negócio.
- A faixa "o que vai acontecer" do desenho (soma no estoque, vai para o Combustível, conta a pagar): o
  programa já diz isso nos passos do resumo; repetir a regra em outro lugar poderia divergir dela.
- A tela de conferência do Lançar por foto (depois de ler a nota) não foi mexida: depende da leitura por
  IA, que o teste com dados inventados não exercita.

### Testes da parte 2
- `node scripts/testar-vidro-almox-2.mjs` — 112 conferências, em 1280 px e 390 px: sem a chave nada entra;
  o conserto do celular com e sem a chave; campos e botões de sempre nos dois formulários; cores; fichas;
  janelas (abrir, pesquisar dentro, fechar pelo botão novo, fora do setor não muda); nada gravado ao abrir;
  e uma requisição confirmada de verdade grava a saída.
- `node scripts/verificar.mjs` — teste "Almoxarifado no visual Vidro claro (V305, parte 2, lançamentos)".

## Parte 3 — consultas e cadastros (V306, 23/12/2026)

Blocos `vidro-alm-3`, na mesma passada da parte 1 (sem observador nem escuta própria). Vale em 21 telas:
Histórico (Entradas, Requisições, Movimentações, Ajustes), EPIs, Ferramentas, Funcionários e a ficha,
Contas a pagar, Itens, Grupos, Fornecedores, Responsáveis, Saldo em tabela, Inventários e Relatórios.

### O que mudou
- **Indicadores do alto da tela em cartão**: o nome em cima e o número grande embaixo; o primeiro em
  vermelho. São os MESMOS indicadores (mesmo nome, mesmo número); os que filtram a lista ao toque continuam
  filtrando e o escolhido fica marcado. No celular ficam de dois em dois; o que tem número comprido (as
  quantidades por unidade de "Entrou" e "Saiu", nas Movimentações) ocupa a linha inteira e quebra de linha,
  para o texto nunca sair do cartão.
- **Cada linha das listas com o quadrado colorido do desenho**: o desenho diz o tipo (compra, saída, EPI,
  ferramenta, pessoa, conta, contagem) e a cor diz a categoria do produto (cozinha laranja, limpeza
  verde-água, EPI roxo, ferramenta vermelho, peças cinza) ou o tipo do lançamento. O quadrado entra DEPOIS
  das colunas de sempre e fora do fluxo da linha: nenhuma coluna, botão ou texto muda de lugar, de tamanho
  ou de estilo por causa dele (o teste mede com e sem o quadrado). Tocar nele é tocar na linha.
- **Parte 1**: o botão Cartões/Lista ganhou os desenhos certos (grade e lista).

### Acerto da V307 (23/12/2026): as colunas das listas não perdem largura
Na V306 o quadrado tomava 48 px à esquerda da linha e, nas listas em colunas, cada coluna de detalhe ficava de
10 a 16 px mais estreita. Em algumas larguras de tela (notebook de 1366 px no Saldo em tabela, 1024 px em
Funcionários, 1536 px em EPIs) o texto de uma coluna quebrava numa linha a mais. Agora:
- **Lista em colunas (computador, acima de 900 px)**: o espaço ENTRE as colunas devolve os 48 px (de 18 px
  para, no mínimo, 8 px; a conta sai da quantidade de colunas da própria lista, lida do `--lc-cols`). Cada
  coluna fica com a largura que tem sem a parte 3, e a regra da V236 que troca a lista para o desenho
  empilhado decide igual a antes.
- **Lista empilhada (celular, tablet até 900 px, ou área estreita no computador)**: o quadrado fica no alto,
  ao lado do nome (antes ficava no meio de um cartão alto). O texto continua alinhado à direita do quadrado,
  como no desenho; por isso, no celular, uma linha de detalhe comprida pode quebrar uma vez a mais.
- As listas de uma coluna só (Entradas, Requisições, Movimentações, Ajustes) não precisam da folga.

### Como sai de cena
Desligar a chave "Vidro claro" com a tela aberta redesenha a tela (regra que já existia, da V155): não
sobra cartão, quadrado nem faixa, e a tela volta a ser a de sempre, com os mesmos indicadores e as mesmas
linhas. Ligar de novo veste na hora. Na impressão da tela o quadrado não sai.

### O que NÃO foi feito, de propósito
- O desenho mostra algumas telas em duas colunas (EPIs com "Estoque de EPI" ao lado; Funcionários com a
  ficha ao lado da lista). O programa abre a ficha em tela própria; juntar as duas seria mexer no jeito de
  navegar, e não só na aparência.
- Requisições da semana, Grupos e Responsáveis não usam a lista em linhas: ficam com a faixa, o cabeçalho
  e os indicadores novos, e o miolo de antes.
- Comprovantes, cupons e relatórios impressos não foram mexidos.

### Testes da parte 3
- `node scripts/testar-vidro-almox-3.mjs` — 388 conferências (369 na V306), em 1280 px e 390 px, nas 17 telas: guarda os
  indicadores e as linhas de cada tela SEM a chave e confere que COM a chave são os mesmos (mesmo nome,
  mesmo número, mesmas colunas, mesmo texto); o texto de cada indicador cabe no próprio cartão; um quadrado
  por linha, sem ficar por cima do texto e sem mudar o lugar, o tamanho nem o estilo de nada na linha
  (mede com o quadrado, tira, mede de novo, e o quadrado volta sozinho); cores; com a tela parada a passada
  do visual não fica rodando; tocar na linha, filtrar pelo indicador e pesquisar continuam funcionando;
  desligar e ligar a chave com a tela aberta; nada gravado; numa lista comprida, as linhas que chegam depois
  ("Mostrar mais", página seguinte) também ganham o quadrado. Na V307: nas listas em colunas, a largura de
  cada coluna e a altura de cada linha são medidas com e sem a parte 3 e têm de ser iguais; o quadrado no alto
  na lista empilhada e no meio na lista em colunas; o mesmo em 1024, 1366 e 1536 px, e no celular de 360 e 412 px.
- `node scripts/verificar.mjs` — teste "Almoxarifado no visual Vidro claro (V306, parte 3, consultas e cadastros)".
- Os 25 testes antigos do Almoxarifado (`scripts/testar-almox-*.mjs`) rodam também com a chave ligada.

## Falta
Comprovantes, cupons e relatórios impressos do setor (A4 e bobina), e o que ficou anotado em "O que NÃO
foi feito, de propósito" de cada parte.
