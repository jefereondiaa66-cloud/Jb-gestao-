# V218 · Janela do lançamento mais bonita e comprovante um pouco mais bonito (08/12/2026)

Pedido do Jeferson: deixar a janela do lançamento (a que abre para criar, editar ou só ver um lançamento, em todos os
setores) **mais bonita e mais profissional**, no jeito do "Vidro claro", **sem tirar nenhuma função**. E deixar o
comprovante da V214 **um pouco mais bonito**, no mesmo estilo da Ficha (o documento aprovado).

É **só aparência**. Nenhuma conta, nenhum campo, nenhum botão e nenhuma regra mudou.

## O que mudou

### Janela do lançamento (só com o Vidro claro ligado)

Em Configurações › Aparência, quem usa o visual de sempre continua vendo a janela exatamente como era.

- **Cabeçalho:** ícone do módulo num quadrado vermelho, título maior, e embaixo dois selos: o **modo**
  (NOVO LANÇAMENTO em verde, EDITANDO REGISTRO em âmbar, SOMENTE CONSULTA em cinza) e o **módulo**. Os botões de
  minimizar, maximizar, desfazer, refazer e fechar ficaram em botões de ícone com área de toque maior. "Não salvo" virou
  um selo âmbar.
- **Partes do lançamento:** cada parte é um cartão branco com o número, o nome e os campos dentro. Partes sem nada para
  mostrar ficam finas, com o aviso "Nada a mostrar nesta parte.".
- **Trilho das partes (V206/V209):** num cartão ao lado, com o selo de cada parte (feito, falta, opcional) e o quadro
  "Andamento / Pronto para salvar". Em telas curtas o trilho rola por dentro e não passa por baixo do rodapé.
- **Campos:** caixas mais limpas, rótulos mais fortes, foco com anel da cor do programa, erro em vermelho.
- **Somente ver:** vira uma ficha de leitura (os campos aparecem como texto, sem caixa), com o botão Editar de sempre no
  rodapé.
- **Rodapé:** Salvar em destaque (vermelho), Cancelar/Fechar, Imprimir e Comprovante em botões secundários. Na ficha do
  funcionário, as ações (Lançamentos do funcionário, Ver direitos, Ver extrato, Registrar no diário, Lançar produção,
  Lançar vale, Registrar advertência, Programar férias, Iniciar desligamento) ficam numa faixa **"Ações"**, todas visíveis.
- **Celular:** cabeçalho em duas linhas, campos com 48 px de altura, Salvar de largura cheia, rodapé com os botões
  empilhados. A faixa "Ações" da ficha do funcionário rola para o lado (com barra fina visível) porque são nove botões.
  O botão de maximizar continua escondido no celular, como já era (V57).

### Comprovante (V214), em todas as aparências

Mesmos textos, mesmos botões, mesma ordem, mesmos `data-cpv-*`. Só cores, bordas e espaços:

- faixa de duas cores no topo do papel e régua fina abaixo da empresa (a cor do programa + o azul-marinho da Ficha);
- título e valor em azul-marinho (`#183756`, o da Ficha); o acento do programa (`--brasa`) continua seguindo o tema;
- número do lançamento num selo; o selo de situação sem tom (o "azul solto") agora é marinho claro; verde, âmbar e
  vermelho continuam como eram;
- partes numeradas (1, 2, 3...) como na Ficha; valor em destaque com filete lateral;
- o anel de foco dos botões deixou de ser um vermelho fixo (`rgba(200,16,26,.25)`) e passa a usar o anel do tema (`--anel`);
- cinzas de texto mais escuros (contraste mínimo AA).

## O que NÃO mudou

- Campos, rótulos, obrigatórios, contas, Salvar, Excluir (com a pergunta de sempre), Comprovante, Imprimir, atalhos da
  ficha do funcionário, abas Dados/Histórico, desfazer e refazer, minimizar e maximizar, rascunho, trilho das partes.
- O texto do subtítulo da janela (`módulo · modo`) é o mesmo; só foi dividido em partes para poder ganhar selos.
- O visual de sempre (sem o Vidro claro): nenhuma regra da V218 vale sem a classe `vis-vc` (exceto esconder o ícone novo).
- Nada é escondido (`display:none`, `visibility`, `opacity`, `pointer-events`, `hidden`), nenhuma imagem ou fonte de
  fora (`url(`, `@import`), nenhum elemento trocado de lugar, nenhum observador novo.
- Telas que **não** são esta janela e não foram tocadas: páginas de venda, compra e orçamento, detalhes (`_det`),
  `_ndp`, `_jbc` e a gaveta de detalhe do compromisso do Financeiro (`_fin`, que é outra gaveta, sem `.jan`).

## Correção separada: a aba "Dados" apagava o formulário

Antes, clicar em **Dados** (mesmo estando nela, ou depois de ir em Histórico) trocava o formulário pelo histórico e o
formulário sumia (45 campos viravam 0 na ficha do funcionário). Agora clicar em Dados só volta a mostrar o formulário,
com os valores que já estavam digitados. É uma linha no clique das abas (`if(t.dataset.aba==='0')return;`) e vale também
no visual de sempre. Se quiser desfazer só isso, apague essa linha.

## Onde está

- `app/jb-gestao.html`:
  - `<style id="v218-lancamento-janela">` (fim do arquivo): a aparência da janela;
  - `<style id="v218-comprovante-css">` (fim do arquivo): a aparência do comprovante;
  - `janLigar`: duas linhas (o `data-jmodo` e o ícone) e o subtítulo em partes com o mesmo texto;
  - o clique das abas: a linha da correção "Dados".
- `scripts/testar-lancamento-janela-v218.mjs`: teste no navegador (roda na conferência automática).
- `scripts/verificar.mjs`: conferência estática da V218.

## Como desfazer

1. Apagar os dois blocos `<style>` acima (`v218-lancamento-janela` e `v218-comprovante-css`). O Vidro claro volta a ser o
   da V209 e o comprovante volta a ser o da V214.
2. Apagar a conferência "V218" em `scripts/verificar.mjs`, o teste `scripts/testar-lancamento-janela-v218.mjs` e o passo
   dele em `.github/workflows/verificar.yml`.
3. As linhas do `janLigar` ficam inertes sem o CSS (o ícone fica escondido pela própria regra do bloco; sem o bloco, apagar
   também a linha do ícone) e podem ficar. A correção do "Dados" é independente e pode ficar.

Nada disso mexe em dados, no banco ou nas migrações.

## Como conferir

`node scripts/verificar.mjs` e, depois de `node scripts/construir.mjs`,
`node scripts/testar-lancamento-janela-v218.mjs`. O teste confere, com dados fictícios:

- sem o Vidro claro, o CSS da V218 não muda nenhum estilo da janela (24 janelas);
- com o Vidro claro, todo controle que a janela já tinha continua aparecendo e recebendo o clique (novo, editar e somente
  ver; consumos, Financeiro, Setor Pessoal, funcionários, Almoxarifado, clientes, produtos, maromba e fornadas);
- celular 390x800 e 360x740 sem rolar para o lado;
- Salvar (formulário vazio é recusado, nada é gravado) e Excluir (pergunta e, ao cancelar, nada é apagado) respondem igual
  com e sem o Vidro claro;
- a aba Dados não apaga mais o formulário;
- o comprovante diz e oferece o mesmo com e sem o estilo novo, sem vermelho fixo no foco, sem rolar para o lado no celular.
