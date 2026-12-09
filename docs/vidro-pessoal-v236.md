# V236 · Setor Pessoal no visual "Vidro claro" · parte 1: alicerce, início e pessoas (09/12/2026)

Pedido do dono: as telas do Setor Pessoal (DP) iguais às do redesenho aprovado (PDF "Vidro claro", páginas 227 a 306),
**funcionando de verdade** ("eu não quero só algo visual, eu quero algo funcional"): cada botão, cartão, aba, filtro e
número faz o que o desenho promete, com os dados e os motores que o programa já tem. Vale só com a chave "Vidro claro"
ligada (V154/V203/V207); sem a chave as telas do DP são exatamente as de sempre.

Código: `<style id="vidro-dp">` + `<script id="vidro-dp">` (alicerce e início) e `<style id="vidro-dp-2">` + `<script id="vidro-dp-2">`
(Funcionários, ficha e Alertas), no fim de `app/jb-gestao.html`. Teste: `scripts/testar-vidro-pessoal.mjs` (navegador, dados
fictícios de `scripts/lib/semente-dp.mjs`) e a conferência `[vidro]` do `scripts/verificar.mjs`.

## 1. O que muda (só com a chave, só nas telas do DP: classe `body.vc-dp`)

- **Faixa de módulos** no alto de toda tela do DP: Início, Pessoas, Ponto, Lançamentos, Folha, Férias, Afastamentos,
  Rescisões, Documentos e Relatórios (a da tela atual em pílula branca com ícone vermelho). É feita sobre as áreas do menu
  simplificado (`AREAS_MS`): cada aba abre a primeira tela da área pelas funções de sempre (`msAbrirAba`, `msIrArea`). "Ponto" e
  "Lançamentos" são as duas metades da área "Ponto e lançamentos". "Empresa e sistema" só aparece, como 11ª aba, quando a tela
  é dela (Configurações, Usuários, Autodiagnóstico, Instalar); no resto fica no botão Módulos e no tile do início.
- **Cabeçalho** de toda tela: quadrado do ícone com gradiente por tela, trilha "Setor Pessoal › Área › Tela", título grande,
  descrição e os botões da própria tela (vidro, e o principal em vermelho). As subabas de sempre (`nav.ms-area`) viram pílulas.
- **Início** (`#/painel`): cabeçalho com saudação e data, os atalhos Ponto facial, Lançar para funcionário e Nova admissão;
  quatro atalhos grandes; quatro indicadores com mini-gráfico (**Funcionários ativos**, **Presentes hoje**, **Folha estimada**,
  **Horas extras no mês**); **Alertas e pendências** (agrupados por assunto, com o botão que leva ao lugar certo); **Módulos**
  4×4 e "Todas as funções"; **Custo com pessoal por mês**; **Funcionários por setor** (cada barra abre a lista já filtrada).
  O que o início já tinha (busca, lançamentos do setor, favoritos, módulos de sempre) continua logo depois.
- **Janela Módulos** (botão Módulos do alto): as áreas do setor com TODAS as funções, busca, e uma legenda real por área.
  O menu completo de sempre (com as funções "em preparação") abre pelo botão "Ver o menu completo".
- **Funcionários** (`#/funcionarios`): subabas com contador que filtram de verdade (Todos, Ativos, Com carteira, Sem carteira
  (diaristas), Em experiência, Em férias, Afastados, Desligados), tabela com avatar, selo de contrato, jornada, ponto de hoje e
  salário (só para quem pode ver), pesquisa, ordem pelo cabeçalho e "Mostrar mais". Tocar numa linha abre a ficha. Botões
  novos no cabeçalho: Importar planilha e Nova admissão (o formulário de sempre). A lista de sempre, com todas as colunas,
  filtros e ações, fica logo abaixo, aberta, em "Lista completa de sempre" (o mesmo elemento, movido; dá para recolher).
- **Ficha** (`#/ficha/ID`): subabas do desenho (Resumo, Dados pessoais, Contrato e salário, Ponto, Lançamentos, Folha e
  holerites, Férias, Afastamentos e exames, EPI e ferramentas, Documentos, Histórico, Direitos, Histórico disciplinar; cada uma
  abre a aba ou a tela de verdade, já com a pessoa escolhida), cinco indicadores, **Ponto desta semana** e **Linha do tempo**;
  botões novos Imprimir ficha e WhatsApp (abre a conversa pelo telefone da ficha).
- **Alertas** (`#/alertas`): Urgentes, Atenção e Já lidas; pendências em tabela (prazo, funcionário, vence, área, dias) com
  filtro por área, pesquisa, abrir o lugar certo e marcar como lido (a mesma gravação da tela antiga).

## 2. De onde vêm os números (nada é inventado)

| Peça | Fonte |
|---|---|
| Funcionários ativos | `DATA.funcionarios` com situação "Ativo" (a mesma conta da aba Ativos); mini-gráfico: pessoas no quadro nos últimos 6 meses pelas datas de admissão e desligamento; variação: admitidos − desligados do mês |
| Presentes hoje | registros de hoje no `DATA.diario` com entrada, entre os ativos esperados hoje (`esperadoDia`, sem prestadores); faltas e justificadas do mesmo dia |
| Folha estimada | soma de `extratoMes(pessoa, mês)` das pessoas do mês (a mesma do relatório "Folha estimada do mês"); comparação com o mês passado |
| Horas extras | `DATA.horasExtras` do mês, sem as rejeitadas; aprovadas × a aprovar; comparação com o mês passado |
| Custo com pessoal por mês | `custoFolhaMes(mês)` (folha × 1,29 + sem carteira) + custo de rescisão (`classificarRescisao`), só meses com folha fechada, como o relatório "Custo da folha mês a mês" |
| Funcionários por setor | ativos agrupados por `setor` |
| Alertas | `alertasVisiveis()` (o mesmo motor da tela Alertas), agrupados por assunto; lidas em `PREFS.lidas` |
| Ficha: salário, faltas, banco de horas, férias, produção | cadastro/`S(id)`, `DATA.diario`, critério da aba "Banco de horas" dos Direitos (horas além da jornada menos as pagas, 12 meses), `periodosFerias`, `extratoMes` |

## 3. O que não muda

Nenhum título, botão, aba, coluna, campo, filtro, cálculo, permissão, rota ou gravação de sempre sai ou muda: o que o desenho
não mostra continua na mesma tela, depois das peças do desenho (por exemplo dentro de "Lista completa de sempre", que abre aberta); só as duplicatas exatas ficam
escondidas (a saudação antiga do início, os contadores Ativos/Afastados/… que as subabas novas já mostram, a barra de abas da
ficha que as subabas novas substituem). Salário e valores em reais só aparecem para quem `veSensivel()` deixa ver.
O bloco só **lê**: a única gravação que ele aciona é "marcar como lido" dos alertas, que chama a função de sempre (`marcarLidas`).

## 4. Como funciona

Um observador só em `#conteudo`, agendado por microtarefa, que se desliga enquanto veste e liga de novo no fim (com a tela
parada ele não roda). Cada tela é "vestida" depois de desenhada, de forma idempotente. A faixa fica no HTML depois da trilha e
das subabas de sempre (o código antigo confere a ordem delas) e o CSS (`order`) a põe no alto. As outras partes do DP entram pelo
gancho `window.JB_VIDRO_DP.reg(rota, função)`.

## 5. Pendências (função do desenho que o programa ainda não tem)

- **Resolvidas na semana** (Alertas): o programa não guarda quando um alerta foi resolvido; no lugar entra "Já lidas".
- **Mandar lembretes** (WhatsApp, Alertas): exigiria um serviço novo de envio; não foi ligado.
- **Meta de presença e limite de horas extras** (início): o programa não tem essas metas; o início mostra o que existe (esperados
  hoje, aprovadas × a aprovar).
- **EPI e ferramentas** (ficha): abre a tela de EPI do Almoxarifado filtrada pela pessoa (só para quem pode abrir aquele módulo).

## 6. Como desfazer

Desmarcar a chave (volta na hora). No código: apagar os blocos `vidro-dp` e `vidro-dp-2`, o teste, a conferência `[vidro]` e o
passo do CI. Nenhum dado depende deles.

## 7. Variações mês a mês (p-230)

A tela `#/dpvariacoes` só abre para quem o programa libera (V73). Para essas pessoas entra no alto a tabela "mês × mês anterior"
(Salários, Horas extras, Faltas descontadas, Produção, Diaristas, Total, com "Por quê"), somando o extrato de cada pessoa
nos dois meses; a tela de variações de sempre continua logo abaixo.

## 8. Desempenho

Um observador só, agendado por microtarefa. Medido com 12 funcionários fictícios: o redesenho do Início passa de ~23 para ~37 ms e o
da lista de Funcionários de ~55 para ~77 ms. Os números mais pesados do Início (folha estimada e custo por mês) são calculados
depois do desenho, em tempo ocioso, e guardados por 30 segundos.
