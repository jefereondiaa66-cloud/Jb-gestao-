# Almoxarifado no visual "Vidro claro" — parte 1 (V303, 22/12/2026) e parte 2 (V305, 23/12/2026)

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

## Falta (próximas partes)
Histórico (Entradas, Requisições, Movimentações, Ajustes), EPIs, Ferramentas, Funcionários, Contas a
pagar, cadastros (Itens, Grupos, Fornecedores, Responsáveis), Saldo em tabela, Inventários, Relatórios e
comprovantes: já têm a faixa e o cabeçalho novos, mas o miolo ainda é o de antes.
