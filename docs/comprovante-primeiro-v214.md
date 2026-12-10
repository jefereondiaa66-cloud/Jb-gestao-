# V214 · Comprovante primeiro, lançamento depois (08/12/2026)

Pedido do Jeferson: ao tocar num lançamento (um abastecimento, por exemplo), abrir **primeiro um
comprovante bonito, com layout profissional**, e só depois, por botão embaixo dele, abrir o
lançamento. Vale para **todos os setores**, inclusive o Setor Pessoal. Antes era o contrário: abria o
lançamento e, lá dentro, havia o botão "Comprovante" (V120), que mostrava um cupom de texto
monoespaçado de 80 mm.

## O que mudou

- **Tocar num lançamento abre o comprovante.** É um papel branco com faixa azul no topo, sobre uma
  bandeja cinza: logo e dados da empresa, tipo do documento ("Abastecimento", "Compromisso"…), número,
  **valor em destaque**, data e setor, seções com os campos preenchidos, quem lançou e quando, e o aviso de que
  é interno e não é documento fiscal. No celular ele sobe de baixo, ocupando a largura da tela.
- **Botões embaixo, nesta ordem:** `Excluir` (quando o lançamento pode ser excluído), `Imprimir`, `PDF`,
  `Compartilhar`, `Cupom / A4` (abre o documento completo, com cupom 80/58 mm ou folha A4), `Ver lançamento` e `Editar`.
- **Ver lançamento** abre o formulário **só para leitura** (campos travados, sem Salvar, com um botão
  Editar dentro). **Editar** abre o formulário de sempre, já liberado. Lançamentos que o sistema não deixa
  editar (abastecimento, movimentações de estoque…) mostram só "Ver lançamento".
- **Onde vale:**
  - todos os lançamentos com data dos módulos do programa (Vendas, Lenha, Combustível, Produção, Financeiro,
    Almoxarifado, Barro, Paletes, Controle e Setor Pessoal), pela rota `#/módulo/id`;
  - no Setor Pessoal, também os eventos que não têm um campo "data": **diárias, férias, afastamentos,
    despesas e alterações** (ficaram como "comprovante" no V120 também);
  - páginas de venda e de compra (`#/venda/ID`, `#/compra/ID`);
  - Movimentações dos setores (V151);
  - compromissos do Financeiro (contas a pagar);
  - Produção (V201): o resumo antigo foi trocado pelo comprovante, com o botão extra "Ver a carga completa".
- **Cadastros continuam abrindo direto no formulário** (cliente, fornecedor, veículo, funcionário, item…):
  não têm data nem valor para comprovar. Um cadastro que só guarda uma data de cadastro (como o item do
  Almoxarifado criado por uma compra) também abre direto.
- **Menu de três pontos** de cada linha: **Visualizar** abre o comprovante; **Editar** e **Excluir** vão
  direto ao formulário (é pedido explícito; o Excluir mantém a pergunta de confirmação de sempre).
- **Venda ou pedido que acabou de ser criado** (Finalizar venda, Confirmar pedido) não abre o comprovante: abre a
  janela de impressão, como antes. O comprovante vem quando se toca numa venda que já existe.
- **Voltar** do documento completo reabre o comprovante do mesmo lançamento. Esc, X, clicar fora e o botão
  Voltar do navegador fecham o comprovante e voltam para a lista.

## Regras

- **Só leitura.** O comprovante é montado na hora com o que está gravado (mesmo modelo do V120, `JB_DOCL.fazerDoc`).
  Abrir, ver e fechar não gravam nada nem criam histórico.
- Alteração não salva dentro do formulário não é descartada: se a janela do lançamento está suja, o
  comprovante não a fecha.
- Navegação só pelo `JBNAV` (nada de `location.hash =` no bloco novo).
- **Chave de desligar:** `window.JB_SEM_COMP1 = true` ou `localStorage.jb_sem_comp1 = '1'` faz o programa
  voltar a abrir o lançamento direto, como era até a V207.

## Onde está no código

- `app/jb-gestao.html`: blocos `<style id="comprovante-primeiro-v214-css">` e
  `<script id="comprovante-primeiro-v214">` (no fim do arquivo); componente global `window.JB_COMP1`.
- Ligações: funil em `navegar()` (`JB_COMP1.rota()` e `JB_COMP1.primeiro(mod,id)`), `abrirRegistro` (modo
  "só ver" e botão Editar), `telaOpV` (`primeiroOp`), V151 `acao(...,'abrir')` (`abrirMov`), V201
  `resumoNovo`/`abrirResumo`, e cliques nas linhas `tr[data-oref]` do Financeiro (`abrirObrigPrimeiro`).
- Teste no navegador: `scripts/testar-comprovante-primeiro.mjs` (`JB_FOTOS=/pasta` guarda as telas em PNG).
- Testes antigos adaptados ao novo fluxo: `testar-producao-navegacao` (o resumo da V201 virou o comprovante;
  "Voltar" da tela da carga reabre o comprovante), `testar-movimentacoes`, `testar-lanc-filtros`, `testar-vendas`,
  `testar-central-pagamentos` e `testar-controle-grade`. Os que conferem o botão "Comprovante" dentro do formulário
  (`testar-comprovante-lancamento`, `testar-relatorios-documentos`) rodam com `window.JB_SEM_COMP1 = true`.
