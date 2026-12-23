# V302 · Setor Pessoal no celular com tudo o que tem no computador (22/12/2026)

Pedido do dono: tudo o que mudou no Setor Pessoal no computador (subtelas, funções, melhorias) também no celular, com diagnóstico completo.

## Como foi medido
As 156 telas do DP (menu, relatórios, jornada, gestão do ponto) e 67 janelas (ficha, lançamento novo, edição, menus) foram abertas nos dois
tamanhos (1366 e 390 de largura), com dados fictícios, comparando cada botão, campo e texto visível.

## O que faltava e entrou
- Cabeçalho: Módulos, + Novo e Sincronização. Em Controle de jornada e Gestão do ponto, Módulos e Novo faltavam nos dois aparelhos, e a barra de baixo faltava no celular.
- `+ Novo` abria os Módulos (nos dois aparelhos): agora abre a lista de lançamentos novos.
- Botão principal (`#bNovo`) escondido quando a lista estava vazia; Exportar saía do cabeçalho para o fim da tela.
- Listas: colunas escondidas no cartão; Visualizar, PDF, Imprimir, Compartilhar, Excel, CSV, período, Limpar, Anterior/Próximo e caixas de marcar atrás de um ícone sem nome.
- Números de resumo e descrição das telas; explicação nas janelas; nome dos campos nas tabelas de preencher (jornadas, categorias, INSS, IRRF).
- Áreas da jornada e do ponto quebram em linhas; indicadores em duas colunas; mês sobreposto na janela da competência.

Continua a um toque: listas de escolha dos filtros, no botão "Filtros".

Código: `<style id="v302-dp-celular">` + `<script id="v302-dp-celular-js">`, `doPessoal` na casca. Só tela pequena, só DP, só com o Vidro claro. Não grava nada, sem migração.
Teste: `node scripts/testar-dp-celular-v302.mjs`. Voltar atrás: publicar o commit anterior.
