# V243 · Setor Pessoal no visual "Vidro claro", parte 3: rescisões, pessoas, documentos, relatórios, empresa, janelas e navegação (10/12/2026)

Continuação da V238 (alicerce) e da V240 (ponto, folha, férias). Mesma regra do dono: as telas iguais às do PDF "Vidro claro" e
**funcionando de verdade** ("eu não quero só algo visual, eu quero algo funcional"). Só vale com a chave "Vidro claro" ligada e só nas telas do DP
(`body.vc-dp`); sem a chave as telas são exatamente as de sempre e os números da folha, das férias e da rescisão são os mesmos.
Os documentos para papel (páginas 297 a 306 do PDF) são a parte 4 (V244), descrita no fim deste arquivo.

Código: `<style id="vidro-dp-4">` + `<script id="vidro-dp-4">` no fim de `app/jb-gestao.html`. Teste: `scripts/testar-vidro-pessoal-3.mjs`
(navegador, dados fictícios de `scripts/lib/semente-dp.mjs`: `sementeDP()` + `sementeDP3()`) e a conferência `[vidro]` do `scripts/verificar.mjs`.

## O que muda (página do PDF → rota → o que foi feito)
| Pág. | Tela | Rota | O que foi feito |
|---|---|---|---|
| 283 / 257 | Rescisões em andamento / Desligamento | `#/desligamentos` | 3 indicadores (em andamento, prazo de pagamento = último dia + 10 dias, valor), tabela com abas Em andamento, Concluídas e Todas; ao tocar em "6 de 11" abre o painel **Desligamento · nome** com o checklist de sempre (`CFG.checklistDesligamento`, marcar grava o MESMO registro que o formulário grava), **Concluir desligamento** e as ligações com Almoxarifado (ferramentas e EPIs ainda com a pessoa), Despesas com pessoal, Controladoria (custo novo × já guardado, de `classificarRescisao`) e Ponto facial |
| 258 | Simulação de rescisão | `#/direitos` (item Simulação) | abas por tipo (as 5 do desenho) e escolha do aviso; total, multa do FGTS, dias de aviso e prazo de pagamento; tabela de verbas = a estimativa de sempre (`estimarRescisao`) + vales a descontar + INSS e IRRF (`calcINSS`/`calcIRRF` sobre saldo e 13º, cada um à parte) + líquido; "Virar rescisão" abre a janela com a pessoa, o tipo, o aviso e a data já preenchidos; "Imprimir simulação" usa o Visualizar de sempre |
| 285 / 286 | Rescisões no custo / Admissões e desligamentos | `#/relatorios` (r25 e r4) | tabela do r25 (total pago, já provisionado, custo novo, mês); r4 com admissões e desligamentos do ano (mini-gráfico por mês), rotatividade e tempo médio de casa, "Por que saíram" por tipo de desligamento |
| 267 | Funcionários desligados | `#/funcionarios` (situação Desligado) | desligados, em 2026, rescisão a pagar; tabela com motivo, cargo, último dia, rescisão e tempo de casa; abas por ano e por tipo |
| 235 | Processos de admissão | `#/admissoes` | quadro de 5 etapas (Documentos, Exame, Contrato, Cadastro facial e 1º dia, Concluída) calculado dos dados: checklist de admissão, exame admissional, contrato e cadastro facial; cada carta abre a admissão |
| 236 / 237 / 265 | Exames, Histórico salarial, Dependentes | `#/exames`, `#/alteracoes`, `#/dependentes` | indicadores e tabela com abas, busca, tipo e Exportar; ícones por linha como nas outras listas |
| 238 | Cargos | `#/config` (item Cargos) | contagem de funcionários e faixa salarial (só com permissão) calculadas; CBO, EPIs e exames do cargo em **campo novo e aditivo** `cargosInfo` (config/empresa), editado pela janela "Editar" por quem pode salvar configurações |
| 239 | Importar planilha | `#/importar` | "Baixar modelo" (CSV com as colunas que o programa lê) e, na conferência, indicadores e tabela (CPF mascarado) lidos da mesma conferência de sempre |
| 259 / 287 | Documentos / Comprovantes de pagamento | `#/documentos` | visão geral que junta documentos, contratos, advertências e os documentos que faltam (itens do checklist de admissão); a categoria Comprovantes de pagamento mostra holerites, diaristas, vales, férias e rescisões do mês |
| 260 | Contratos com IA | `#/central` | só o estilo (a IA e as regras são as de sempre) |
| 261 / 288 | Advertências / Controle de contratos | `#/advertencias`, `#/contratos` | tabelas com abas, indicadores de vencimento e a decisão de cada experiência |
| 262 | Relatórios do Setor | `#/relatorios` | lista com ícones, barra com os botões de sempre (Visualizar em preto, PDF, Imprimir, Compartilhar, Excel, CSV), indicadores e a tabela do desenho lendo o mesmo resultado do relatório; a tabela de sempre fica em "Tabela de sempre" |
| 263 / 289 / 290 / 291 / 292 / 293 | Parâmetros, Dados da empresa, Setores, Checklists, Categorias, Backup | `#/config` | os campos de sempre são MOVIDOS (mesmo elemento) para os cartões do desenho; as demais seções ficam em "Outras configurações"; tabela de setores calculada; Backup com registros e tamanho dos dados |
| 294 / 295 / 296 | Quem usa, Autodiagnóstico, Instalar | `#/usuarios`, `#/diagnostico`, `#/instalar` | quadro de permissões lido do `PERM` do programa; achados do diagnóstico com Corrigir/Ver pelos botões de sempre; passos de instalação |
| 231 | JB Inteligência · DP | `#/ia` | balões no desenho e botões de cada resposta que abrem a tela certa (horas extras, simulação, folha, férias...). A IA não mudou |
| 234 / 255 / 266 / 280 / 282 / 284 | Janelas Nova admissão, Cálculo de férias, Alteração salarial, Novo afastamento, Lançar exame, Nova rescisão (e os outros formulários do DP) | `#/<módulo>/novo` | ícone em gradiente, título e subtítulo, campos com rótulo em cima, escolhas curtas em seletor segmentado (o `<select>` de sempre continua no formulário, escondido, e é ele que guarda o valor), faixa rosada com o que o formulário calcula e rodapé com a dica; "Salvar como pendente" é o mesmo salvar com a situação "Em andamento" |

### Navegação por dentro
Faixa de módulos, subabas, trilha clicável "Setor Pessoal › Módulo › Tela" (o primeiro toque volta ao início do setor), botão Módulos com todas as funções e
atalhos da ficha para Ponto, Folha, Férias, Documentos e Direitos DELE já existiam (partes 1 e 2). O teste percorre TODAS as funções do menu do setor: cada uma abre com a
trilha clicável e a faixa. Nenhuma rota mudou; tudo passa pelo `JBNAV`.

## O que não muda
- Nenhum cálculo: folha, férias, rescisão, INSS/IRRF, 13º, fator 1,29, ponto. A Simulação usa `estimarRescisao`, `calcINSS` e `calcIRRF` e acrescenta só leitura de vales.
- Permissões e rotas. Salário, CPF e advertência aparecem para quem já via; peça nova nunca mostra o que a tela antiga esconderia (`veSensivel()`).
- Nenhum botão, coluna, filtro ou campo some: a tela de sempre fica logo abaixo (`details.vdp-antigo`) ou os próprios campos são movidos para os cartões.
- Gravações: só as da tela antiga, pelo mesmo caminho. Novas, aditivas e com a permissão de quem já lança ali: marcar item do checklist do desligamento e concluir o desligamento
  (`gravarRegistro('desligamentos', ...)`), e os dados do cargo (`cargosInfo`, campo novo de `config/empresa`). Sem migração SQL.

## Como funciona
Um observador só (`#conteudo`), agendado por microtarefa e desligado enquanto veste; com a tela parada ele não roda (o teste confere zero execuções em 3 s e mede o tempo de cada vestir).
As janelas têm um observador próprio, só enquanto a janela está aberta. Núcleo: `JB_VIDRO_DP3` (indicadores, cartões, tabela com abas, pesquisa, Exportar) e `JB_VIDRO_DP4`.

## Testes
`node scripts/testar-vidro-pessoal-3.mjs`: chave desligada sem peça nova; números conferidos contra o dado cru ou contra conta independente (INSS progressivo por fora, saldo de salário, contagens);
cada aba, busca e botão com o efeito real; registro gravado igual com e sem a chave em 4 janelas; celular em 390 px; desempenho. Também rodados com a chave FORÇADA
os testes antigos do setor (adicionais, documentos, pendências, ponto facial, relatórios de documentos, contratos, filtros de lançamento).

Resultado (10/12/2026): `verificar.mjs` 165/165; `testar-vidro-pessoal.mjs`, `-2` e `-3` tudo certo; `testar-vidro-claro`, `testar-vidro-producao`, `testar-navegador`, `testar-navegacao`, `testar-adicionais`,
`testar-documentos`, `testar-pendencias` e `testar-ponto-facial` tudo certo. Com a chave FORÇADA (cópia fora do repositório com `aplicarVidro` sempre ligada): adicionais, documentos, pendências, ponto facial, contratos e filtros de
lançamentos passam; `testar-relatorios-documentos` falha em 2 conferências de OUTROS setores (relatórios do Almoxarifado, Paletes e Barro; aba Relatórios do Fiscal), as mesmas que já falham na versão anterior a esta parte com a chave forçada.
O teste dos filtros precisa rolar o botão para a vista antes de clicar (com a chave a lista de sempre fica abaixo das peças novas, e o clique com rolagem fecha o seletor de período).
Desempenho: com a tela parada o observador roda zero vezes (3 s) e cada vestir leva de 1 a 5 ms nas telas desta parte (Início 0, Funcionários 4,1, Folha 4,5, Desligamentos 2,9) (medido pelo `JB_VIDRO_DP.contagem()`).

## Funções novas pendentes (precisam de dado ou serviço que o programa não tem)
- Backup: "última cópia automática" e "cópias guardadas" (a cópia diária está no banco central; o programa não a lê). A tela mostra registros, tamanho e prazo do histórico.
- Comprovantes de pagamento: coluna "assinatura" e os indicadores Assinados / Sem assinatura (hoje o programa não guarda quem assinou o holerite ou o recibo).
- Checklists: marcar passo como obrigatório ou opcional e arrastar para reordenar (a lista é a de sempre: acrescentar e remover).
- JB Inteligência: painel lateral de 558 px sobre o Início e botões gerados pela própria IA (os botões atuais vêm do assunto da pergunta).
- Contratos com IA: o pedido por voz continua o de sempre; nenhum serviço novo.
- p. 264, o que o funcionário vê no celular: precisa de login do funcionário e de pedidos (vale, atestado, aviso de férias). Fica como proposta.
- Simulação: o líquido estimado não inclui férias vencidas, médias de horas extras e adicionais (o programa também não inclui) e o IRRF segue a tabela do programa.

## Parte 4 (V244) · Documentos para papel e PDF (páginas 297 a 306)
Código: `<style id="vidro-dp-5">` + `<script id="vidro-dp-5">` no fim de `app/jb-gestao.html`. Teste: `scripts/testar-vidro-pessoal-4.mjs` e a conferência `[vidro]` (documentos) do `scripts/verificar.mjs`.
Documento oficial: **muda só o visual**. O texto, a ordem, os títulos, os totais, as assinaturas, a paginação e o tamanho da folha ficam como estão.

### Como cada documento é gerado hoje (e o que o desenho novo alcança)
Todo documento do DP é um objeto `D` (`baseRel`, `montarDoc`, `docRegistro`, `docLista`...). A partir dele o programa faz quatro saídas:
| Saída | Como sai | O desenho novo alcança? |
|---|---|---|
| Visualizador (`#/documento`, `#/doc/ID`) | HTML/CSS: `htmlDoc(D)` (folha A4, `article.fvd`) ou `htmlCupom` (cupom 80/58 mm), dentro de `telaDocumento` / `telaDocVer` | **sim** |
| Impressão pelo navegador | `imprimirDoc()` copia a folha (`#fvdDoc`) para `#printDoc` e chama `window.print()` (`@page jbdoc`, A4 com "Página X de Y"); cupom: página da largura da bobina | **sim** (a cópia leva a classe da folha) |
| PDF | `pdfDoc(D)` / `pdfCupom` com jsPDF, desenhado por código (`PDF_CC`: azul-petróleo e terracota) | **não**: fica fora, por ser código de desenho de todos os setores |
| Word | `wordDoc(D)` (HTML para o Word) | **não** |
O PDF e o Word continuam com o conteúdo de sempre, e os botões continuam chamando as mesmas funções.

### O que foi feito
- **A folha** (viewer, impressão e prévias): a classe `vdp-papel` é posta na própria `article.fvd`, **só** com a chave ligada e **só** se o documento é do Setor Pessoal (`carimboDoc(D).setor === nomeSetorDoc('dp')`; a tela `#/doc/ID` é toda do DP). O código não mexe no HTML de dentro da folha: o teste confere que o HTML é idêntico, com essa única classe a mais. A pintura (CSS `html.vis-vc .fvd.vdp-papel ...`): faixa vermelha em gradiente no topo, logo e empresa à esquerda, selo do tipo de documento (a linha "setor · família" de sempre) e número em destaque à direita, título grande, blocos em cartão com o título em vermelho maiúsculo, indicadores em caixas (a de destaque em vermelho: a última nos comprovantes, a primeira nos relatórios), tabelas com cabeçalho vermelho e **linha de total em destaque**, faixa de emissão em cinza **depois** do conteúdo (ordem só visual, pelo CSS `order`; o texto no código continua na mesma ordem), assinaturas no pé da folha e rodapé. A folha tem 706 px na tela (A4 do desenho).
- **Impressão**: mesma folha A4 (`@page jbdoc`), com o desenho novo e um espaçamento mais compacto. O teste imprime os mesmos documentos com e sem a chave (PDF do navegador) e confere: texto igual, folha A4 e **nunca mais páginas** (o holerite passou de 2 para 1 página, o relatório longo de teste de 6 para 5). O fundo cinza do corpo, que a V154 deixava aparecer no papel, sai.
- **Cupom do DP** (documentos de lançamento: vale, diária, férias, rescisão...): fonte de recibo moderna, pontilhado entre rótulo e valor e o total em moldura; o texto é o mesmo.
- **Barra do visualizador** (`#/documento` e `#/doc/ID`): quadrado com ícone (cor por tipo de documento), "Visualizar documento · título", **trilha** "Setor Pessoal › área › tela" (cada parte abre a tela de verdade: início, primeira tela da área, tela de origem), **abas de formato**: Cupom 80 mm / 58 mm / Folha A4 (as de sempre, movidas) ou Folha A4 / PDF / Word (as duas últimas apertam os botões de sempre) e, nos relatórios, também **Excel e CSV** (o mesmo arquivo do botão da tela de relatórios), e os botões de sempre (Imprimir, PDF, Word, Compartilhar). O passo a passo de sempre (Abrir, Visualizar, Imprimir, Gerar PDF, Baixar) só duplicava esses botões e fica escondido (continua no documento).
- **Relatórios** (Ponto e horas extras, Produção por funcionário, Vales e adiantamentos): painel **"Como sai este relatório"** com o período do filtro e os outros relatórios do setor; cada um abre o visualizador dele pelo botão "Visualizar" de sempre da tela de relatórios.
- **Comprovante de marcação de ponto** (janela do ponto facial, que só imprimia um texto simples): com a chave ligada a janela ganha o botão **"Cupom e folha A4"**, que abre as MESMAS linhas no visualizador (cupom 80/58 mm, A4, PDF, Word, Compartilhar). A janela e o "Imprimir" de sempre ficam como estão.

### O que ficou de fora (e por quê)
- **PDF (jsPDF) e Word**: desenhados por código, compartilhados por todos os setores. Seguem como sempre.
- **"Enviar a todos (52)"** do holerite (p. 297): precisaria enviar o holerite a cada funcionário pelo WhatsApp; a função `jb-whatsapp` só manda o resumo diário aos donos. Fica como pendência (serviço novo).
- **Caixas de indicadores que o desenho mostra e o documento de hoje não tem** (Proventos / Descontos / Líquido do holerite, Dias / Diárias / A receber do recibo, a faixa "Lançado por / Código / Alterações") e o **título em minúsculas** ("Holerite · novembro de 2026", selo "Fechado"): mudariam o texto do documento oficial. O documento mantém o texto de hoje (o título continua em maiúsculas); o resumo está nas tabelas e na faixa de emissão.
- **"Aviso e recibo de férias" e "Termo de quitação de verbas rescisórias"** (p. 300 e 302): o programa não tem esses dois documentos com esses nomes; tem o comprovante de férias e o de rescisão (documentos de lançamento e comprovante de direito), que já saem com o desenho novo. Criar os dois modelos exige texto jurídico aprovado pelo dono e pelo contador; fica como pendência.
- **"Página X de Y" na tela**: só existe na impressão (`@page`), como sempre.

### Testes (parte 4)
`node scripts/testar-vidro-pessoal-4.mjs` (navegador, dados fictícios): fictícios sem nome real; **chave desligada = HTML e estilos iguais aos de uma cópia do programa sem o bloco novo**; chave ligada: HTML da folha igual (só a classe a mais), **texto completo igual**, objeto `D` igual, totais do holerite conferidos contra o cálculo do programa; relatórios; papel (PDF do navegador, A4, texto igual, páginas); documentos de Vendas, Lenha e Financeiro iguais com e sem o bloco; cada controle da barra (trilha, abas, PDF, Word, Excel, CSV, cupom, painel do relatório, janela do ponto, `#/doc/ID`); nada gravado; celular 390 px; observador parado.

Resultado (10/12/2026): `verificar.mjs` 166/166; `testar-vidro-pessoal-4.mjs` 118 conferências, tudo certo; `testar-vidro-pessoal`, `-2` e `-3`, `testar-vidro-claro`, `testar-vidro-producao`, `testar-navegador`, `testar-navegacao`, `testar-adicionais`, `testar-documentos`,
`testar-pendencias` e `testar-ponto-facial` tudo certo. Com a chave FORÇADA (cópia fora do repositório com `aplicarVidro` sempre ligada): documentos, comprovante do lançamento, contratos, adicionais, pendências e ponto facial passam;
`testar-relatorios-documentos` falha nas mesmas 2 conferências de OUTROS setores de antes (Almoxarifado/Paletes/Barro e aba Relatórios do Fiscal). Desempenho: com a tela parada o observador roda zero vezes (3 s) e cada vestir leva 0 a 1 ms.

## Parte 5 (V245) · Correção depois da revisão independente das partes 1 a 4 (10/12/2026)
Uma revisão independente achou 13 problemas. Tudo o que é código novo continua só com a chave "Vidro claro" ligada, só no Setor Pessoal, e sem nenhum dado novo guardado fora dos campos aditivos citados abaixo.

### O que foi corrigido
1. **Conferência da folha: ícones esticados.** A regra do checklist do desligamento (`.vdp-ck span{flex:1}`) pegava os ícones da conferência. Agora vale só para `label.vdp-ck`; os `.vdp-cki` medem 30 x 30 px (teste novo, também no celular).
2. **Relatórios › Lançamentos do setor: menu "Ações do lançamento" perdido.** A tabela nova ganhou a coluna "Ações" com o botão "⋯", que abre o MESMO menu da tela de sempre (`JB_LANC_FILTROS.itensMenu` e `abrirMenuMais`). O teste confere que os itens são idênticos aos da tela sem a chave.
3. **Pesquisa só olhava o nome do funcionário.** Nas tabelas novas (Dependentes, Contratos, relatórios r20/r21/r26...) a pesquisa agora olha o texto de TODAS as colunas (e o nome do funcionário). Ex.: nome do dependente, "C-001", "jul/".
4. **Alertas gravava só por abrir a tela.** `registrarResolvidas` agora só guarda na memória; a data de "resolvida" vai para o banco junto com a próxima ação da pessoa (marcar como lido), como a tela antiga. Abrir `#/alertas` não grava mais nada (teste novo e frase da `verificar.mjs` ajustada).
5. **Janelas do desenho** (Nova admissão, Cálculo de férias, Alteração salarial, Novo afastamento, Lançar exame, Nova rescisão): janela compacta de 782 px sobre os MESMOS campos (mesmos `data-k`, mesmo `form#frm`, mesmo Salvar). Escolhas viram abas, o resumo (volta ao trabalho, pagar até, dias, custo) é calculado ao vivo, a admissão tem 4 passos (Dados pessoais, Contrato, Jornada e pagamento, Conferir) e o que o desenho não mostra de cara fica em "Mais campos". Campos novos, só aditivos (ficam no próprio registro, mesmo gravador e mesma permissão): `comunicadoEm` (rescisão), `cid` e `beneficioInss` (afastamento), `adiantar13` e `avisoEm` (férias), `valeTransporte` (admissão). Registro aberto pela lista usa a janela de sempre e não perde esses campos ao salvar. Desligar a chave com a janela aberta devolve cada campo ao lugar de sempre. Arquivo-fonte: `vidro-dp-4-jan2.js`.
6. **JB Inteligência (p. 231).** Com a chave, o botão da IA do alto e a rota `#/ia` abrem o painel lateral de 558 px por cima da tela (o mesmo chat: `telaIA`, `perguntarIA`, `UIIA`), com chips, botões que abrem a tela certa e campo fixo no rodapé. Sem a chave, a tela de IA de sempre.
7. **Documentos (p. 297 a 302).** Holerite e recibo ganham, só na tela do visualizador, os quadros do desenho (Proventos / Descontos / Líquido; Dias / Diárias / A receber) e o selo da situação (Aberta/Fechada). Eles só REPETEM valores que já estão no texto da folha (cada valor é conferido contra o texto antes de aparecer), não fazem conta nenhuma e somem na impressão: o papel, o PDF e o Word são o documento de sempre.
10. **Gestão do ponto › Marcações de hoje.** Clicar na linha agora abre o mesmo destino do olho.
11. **Botões renomeados.** "Fechar a folha" voltou a dizer o mês ("Fechar folha de dezembro de 2026"); os demais nomes do desenho ficam (mesmo botão, mesma função, conferido nos testes).
13. **Cabeçalho.** Em Gestão do ponto e Cadastros faciais o seletor do alto diz "Setor Pessoal"; a faixa de Exames marca "Pessoas".

### O que foi contestado ou ficou pendente (e por quê)
- **8. Páginas ao imprimir (holerite 2 para 1, relatório longo 6 para 5):** é de propósito. O desenho (p. 297) mostra o holerite em "Página 1 de 1". O texto impresso é idêntico (teste da parte 4); só o espaçamento ficou mais justo.
- **12. Ouvintes de `hashchange` crescendo (28 para 57 em 30 trocas):** não vem do Setor Pessoal. O revisor mediu o mesmo numa cópia sem os blocos do DP e com a chave desligada. Cada bloco novo registra o seu ouvinte uma única vez, na carga. Pendência do programa-base, fora desta área.
- **7. "Enviar a todos (52)":** precisa de um serviço de WhatsApp por funcionário (a função `jb-whatsapp` só manda o resumo diário aos donos). Pendência de serviço.
- **7. "Aviso e recibo de férias" e "Termo de quitação":** dependem de texto jurídico aprovado pelo dono/contador. Não foram criados.
- **Ponto facial (p. 240), p. 264 (celular do funcionário), p. 230 (só abre para 2 usuários) e câmera de Cadastros faciais (p. 270):** dependem de câmera real, de login do funcionário e de coleção nova de pedidos; ficam pendentes.
- **13. Novo e Dez/26 no alto de Gestão do ponto e Cadastros faciais:** esses dois botões só existem no cabeçalho do modo Setor Pessoal completo; mexer nisso é mexer no cabeçalho de todos os setores.
- **Importar planilha, Cargos e telas de listas pequenas** (p. 238, 239 e outras): continuam como na parte anterior.

### Testes (parte 5)
`node scripts/testar-vidro-pessoal-5.mjs` (navegador, dados fictícios): ícones de 30 px; menu de ações das linhas igual ao da tela de sempre; pesquisa por coluna que não é o nome; abrir alertas não grava; as seis janelas (mesmos campos, Salvar grava o mesmo registro, campos novos gravados, 4 passos, sem a chave a janela de sempre); painel da IA (abre, botão da resposta, fecha, sem chave); clique na linha do ponto; chip e faixa; celular de 390 px. `testar-vidro-pessoal-4.mjs` ganhou a conferência dos quadros (números iguais à conta do programa, somem na impressão). `testar-janelas.mjs` e `testar-lanc-filtros.mjs` passaram a aceitar o layout novo e rolam antes de clicar, para rodar também com a chave forçada.
Resultado (10/12/2026): `verificar.mjs` 166/166; `testar-vidro-pessoal-5.mjs` 78 conferências, tudo certo; `testar-vidro-pessoal`, `-2`, `-3` (115 conferências) e `-4`, `testar-vidro-claro`, `testar-vidro-producao`, `testar-navegador`, `testar-navegacao`, `testar-adicionais`, `testar-documentos`, `testar-pendencias` e `testar-ponto-facial` tudo certo. Com a chave FORÇADA (cópia fora do repositório com `aplicarVidro` sempre ligada): `testar-janelas` (agora aceita a janela de 782 px e abre "Mais campos" no Vidro claro), `testar-lanc-filtros`, documentos, comprovante do lançamento, contratos, adicionais, pendências e ponto facial passam; `testar-vidro-pessoal-5` só falha nas 7 conferências "sem a chave" (esperado, a chave está forçada); `testar-relatorios-documentos` falha nas mesmas 2 conferências de OUTROS setores de antes (Almoxarifado/Paletes/Barro e aba Relatórios do Fiscal). Dois defeitos reais achados pelo teste novo e corrigidos: `.cmp` sem `.msg` nas peças "dias" e "cálculo" da janela de férias (o Salvar dava erro) e o botão "Próximo" da admissão, que não avançava.

## Parte 6 (V246) · Segunda revisão independente (10/12/2026)
A segunda revisão não aprovou a parte 5: fez 19 apontamentos (5 importantes e 14 menores), agrupados na tabela abaixo por assunto (alguns apontamentos repetem o mesmo defeito em telas diferentes). Tudo continua só com a chave "Vidro claro" ligada, só no Setor Pessoal; sem a chave a tela é exatamente a de sempre. Nada foi publicado: o trabalho fica no ramo de desenvolvimento.

### Problema → o que foi feito → como foi provado
| # | Problema | O que foi feito | Como foi provado |
|---|---|---|---|
| 1 | **Impressão/PDF dos relatórios largos (r26, r7, r20, r1, Lançamentos do setor) saía cortada na borda direita do A4 em pé.** | Na base, a regra `#printDoc.folha` vence a `#printDoc.paisagem` e a folha larga saía em A4 retrato (também sem a chave). Com a chave, `vidro-dp-5` põe `page:jbpaisagem` na folha que o programa já marca como paisagem, a tabela usa 100% da largura, a célula só quebra uma palavra que não cabe, e número, data, CPF, telefone e código (célula curta) não quebram no meio. Letra impressa mínima de 7,5 pt. | `testar-vidro-pessoal-6` seção 1: PDF de verdade (`page.pdf` com `preferCSSPageSize`) de 8 documentos com e sem a chave, lido com `pdftotext`: todos os caracteres da tela de sempre saem no PDF novo, cada célula curta sai inteira, nada passa da borda (rolagem horizontal das tabelas = 0 na mídia de impressão), letra >= 7,5 pt, quadro de destaque e selo "Aberta/Fechada" não saem no papel. |
| 2 | **Relatórios: "Mostrar mais" cortava as linhas antes da tabela; busca e exportação só viam as 30 primeiras.** | A tabela recebe TODAS as linhas e corta uma vez só ao desenhar (`tabela()`); "Mostrar mais" leva a 60 e ao total; a exportação leva todas as linhas; a busca olha todas. | Seção 2: relatório de 82 linhas (30, 60, 82; botão some; exportação com 82; "Visualizar" com 82). |
| 3 | **Folha quinzenal: "01/12 a 15/12/12" e sumiram "pagamento previsto em 20/12/2026" e o período completo.** | O cabeçalho e a nota voltam ao período completo ("01/12/2026 a 15/12/2026") e ao "pagamento previsto em" (também no cartão "A pagar"). | Seção 3, com e sem a chave. Seção 4: varredura de 38 telas, lidas em duas aberturas do programa na mesma ordem (sem a chave e com a chave): nenhuma data, período, valor em R$ ou hora da tela de sempre some. A varredura achou mais perdas além da quinzena (custo "efetivamente pago" das horas extras, "já pago" da produção, média por funcionário da alimentação, solicitadas/aprovadas/pagas em R$ das diárias): o resumo de sempre (`#resumoMod`) não é mais escondido, fica à vista dentro de "Tela de sempre". |
| 4 | **Janelas de lançamento no celular (390 x 844 e 360 x 640) passavam da tela em 38 px, com botões cortados; no computador (1280 x 800) a área dos campos rolava ~330 px.** | No celular a janela ocupa a tela inteira, rodapé com os botões em duas colunas e margem de segurança; no computador a janela usa a altura livre e cabeçalho, resumo e rodapé ficam mais justos. Nenhum campo saiu. | Seção 5: as seis janelas + o último passo da admissão em 390 x 844, 360 x 640 e 1280 x 800 (janela dentro da tela, rodapé inteiro, sem rolagem lateral; área dos campos com 500 px na admissão). |
| 5 | **Pesquisa: espaço "duro", "R$ 18.800,00", "10 dias" x "dia(s)", "Urgente", "Em férias", "Intervalo", "Milheiro" não achavam; sem resultado a mensagem era "Mude o mês...".** | `N()` normaliza espaço duro, "(s)" e "R$ "; r20, r21 e "Últimos lançamentos" passam a buscar o texto de todas as colunas (`pesqC`); sem resultado: "Nenhum resultado para “x”" e botão "Limpar busca" (alertas, funcionários e tabelas). | Seção 6, incluindo uma propriedade geral: todo texto visível das primeiras linhas de 23 tabelas é achado pela busca. O teste da parte 5 também falha se a busca voltar a olhar só a 1ª coluna (falha injetada, ver abaixo). |
| 6 | **Ficha: "Contrato e salário" parecia um botão morto.** | Abre o cadastro, rola até o quadro do contrato, deixa o botão marcado e destaca o quadro por 1,5 s; "Dados pessoais" faz o mesmo na Identificação. | Seção 8. |
| 7 | **JB Inteligência: não fechava ao trocar de tela, Esc só com foco no painel, Voltar saía da tela, cobria o botão que o abre, texto cortado no celular, aba sem título.** | Fecha ao trocar de tela; Esc fecha de qualquer lugar; o Voltar fecha o painel antes de sair; o painel começa abaixo do cabeçalho e acima da barra de baixo do celular; o botão do alto vira "Fechar o painel da inteligência"; texto de apoio curto no celular; título da aba "JB Inteligência · <tela>". | Seção 7. |
| 8 | **Janelas de registros já salvos não mostravam os campos novos (CID, benefício INSS, comunicado em, adiantar 13º, aviso em, vale-transporte).** | A janela de um registro existente (aberta por "Editar" do comprovante ou da lista) também ganha o desenho e os campos novos; "Vale-transporte" entra no cadastro do funcionário. Só campos aditivos, no mesmo gravador. | Seção 9: abrir, gravar, reabrir e ler de volta; sem a chave a janela é a de sempre. |
| 9 | **Texto HTML hostil digitado num campo executava no quadro "Lançamentos do setor" (função `txt` do bloco V212, anterior ao trabalho de DP).** | `txt` passa a usar `DOMParser` (não executa nada). A função de exportação CSV da base (linha ~8614, mesmo padrão, usada por todos os módulos) NÃO foi alterada: é código-base de outros setores, fora desta área (pendência anotada). | Seção 12: `<img onerror>` digitado aparece como texto e não executa; falha injetada (ver abaixo). |
| 10 | **Atributos que sobram depois de ligar e desligar a chave (`data-pg`, `jbl-pg`).** | Sem ação: seis das oito rotas diferem também numa cópia sem os blocos do DP, vêm da base. | Citado pelo revisor; nenhum elemento `vdp-*` sobra. |
| 11 | **Selo "Aberta" no holerite.** | Documentado no código: o selo e o quadro de destaque são só visuais da tela do visualizador (`aria-hidden`, não fazem parte do documento, somem no papel, não gravam nada). | Seção 1 (não saem no PDF). |
| 12 | **Trilha do celular com alvo de toque pequeno.** | Cada link da trilha tem pelo menos 32 px de altura. | Seção 10 (tela e ficha). |
| 13 | **#/pontoFacial sem faixa e trilha; Exames e Desligados abertos por dois módulos marcavam sempre o mesmo.** | Ponto facial ganha faixa (Ponto ativo) e trilha; Exames e Desligados marcam o módulo de ONDE a pessoa veio (pelo item de menu clicado, sem `localStorage` e sem `location.hash`). | Seção 10. |
| 14 | **Admissão, passo 3: a ordem começava por Férias e o foco caía nele.** | Ordem Jornada de trabalho, Remuneração e pagamento, Férias; o foco vai ao primeiro campo do passo. | Seção 11. |
| 15 | **"Salvar como pendente" em janelas onde "Em andamento" não é pendência; editar um registro encerrado voltava a situação para "Em andamento".** | O botão só aparece na Rescisão, quando o registro é novo ou já está "Em andamento"; nunca muda a situação de um registro encerrado. Afastamento e admissão não oferecem. `testar-vidro-pessoal-3` passou a testar o botão na rescisão. | Seção 9 e `testar-vidro-pessoal-3`. |
| 16 | **"Programar férias" abria "Cálculo de férias".** | O título da janela nova é "Programar férias" (o subtítulo cita o cálculo). | Seção 9 (títulos). |
| 17 | **(achado na varredura desta parte) Cartões de indicadores com 2 itens empilhados (Diárias, Retorno ao trabalho).** | Regra de grade para dois cartões. | Visto na foto da tela. |
| 18 | **Teste da parte 5 não pegava a regressão da busca.** | Seção 4 do teste 5 confere valor com espaço normal e coluna que não é a primeira. | Falha injetada: o teste falha. |
| 19 | **Semelhança com o PDF (p-239, 247, 260, 279, 291, 292...).** | Tratada nas partes 2 e 3 do trabalho; a "Tela de sempre" aberta é decisão documentada (mantém todos os filtros e botões de sempre). | Fora desta parte. |

### O que foi contestado (e por quê)
- **"Folha: a busca por 'F Fábio Ficção' não acha".** A letra "F" é o círculo decorativo com a inicial do nome (`aria-hidden`), que não faz parte do texto da célula. Buscar o nome acha a linha.
- **Páginas "2 para 1".** Continuam de propósito (parte 5, item 8); no relatório largo o número de páginas com a chave nunca passa do sem a chave: r1 2 para 2, r7 2 para 2, r20 2 para 2, r26 1 para 1, r18 1 para 1, r19 1 para 1, r23 1 para 1, Lançamentos do setor 11 (A4 em pé, cortada) para 7 (A4 deitada).
- **CSV da base (linha ~8614) com o mesmo padrão de `txt`.** Código-base de todos os módulos; fora desta área. Pendência para quem mexer na exportação.
- **Atributos residuais `data-pg`/`jbl-pg`.** Sem ação (vêm do programa base).

### Testes (parte 6)
`node scripts/testar-vidro-pessoal-6.mjs` (13 seções, `JB_SECOES=1,3` roda só algumas; precisa de `pdftotext` e `pdfinfo` do pacote `poppler-utils` para a conferência do texto do PDF, e pula essa parte se faltarem). `verificar.mjs` ganhou a conferência `[vidro]` da parte 6 e o `.github/workflows/verificar.yml` roda os testes 5 e 6.
Falhas injetadas (cópia do programa fora do repositório, `JB_HTML=<caminho>`), cada uma com o teste correspondente FALHANDO e o programa de verdade passando: a busca de r26 olhando só a 1ª coluna (a falha do revisor: `-5` falha em 2 conferências e `-6` em 2), a busca dos relatórios olhando só a 1ª coluna (`-6`), a busca sem olhar as células (`-6`), `txt` do V212 voltando a usar `innerHTML` (`-6` seção 12), a quinzena sem "pagamento previsto em" (`-6` seção 3) e a folha larga sem a regra do A4 deitado (`-6` seção 1: 22 falhas, colunas cortadas e caracteres que somem).

Resultado (10/12/2026): `verificar.mjs` 167/167; `testar-vidro-pessoal` 124 conferências, `-2` 140, `-3` 116, `-4` 123, `-5` 80 e `-6` 187, tudo certo; `testar-vidro-claro`, `testar-vidro-producao`, `testar-navegador`, `testar-navegacao`, `testar-adicionais`, `testar-documentos`, `testar-pendencias`, `testar-ponto-facial`, `testar-janelas`, `testar-lanc-filtros`, `testar-contratos` e `testar-comprovante-lancamento` tudo certo. Com a chave FORÇADA (cópia fora do repositório): `testar-janelas`, `testar-lanc-filtros`, documentos, comprovante do lançamento, contratos, adicionais, pendências e ponto facial passam; `testar-vidro-pessoal-5` só falha nas 7 conferências "sem a chave" (esperado, a chave está forçada); `testar-relatorios-documentos` falha nas mesmas 2 conferências de OUTROS setores de antes (Almoxarifado/Paletes/Barro e aba Relatórios do Fiscal).
Testes antigos que mudaram: `-3` (o botão "Salvar como pendente" agora é testado na rescisão; no afastamento confere que ele NÃO existe), `-4` (a folha com a chave pode ter o atributo `data-vdp-nq` nas células curtas, só aparência) e `-5` (confere valor e coluna que não é a primeira; aceita `JB_HTML`).
Páginas ao imprimir, sem a chave → com a chave (A4): r1 2 → 2, r7 2 → 2, r20 2 → 2, r26 1 → 1, r18 1 → 1, r19 1 → 1, r23 1 → 1, Lançamentos do setor 11 → 7 (sem a chave sai em pé e cortada; com a chave sai deitada e inteira).

## Parte 7 · fidelidade com o PDF (V247, 10 a 14/12/2026)
O dono quer as telas iguais às do PDF de desenho (306 páginas) e funcionando. A segunda revisão deu média 6,7 de 10 a 75 páginas do DP. Esta parte trata das páginas de nota 5 e 6, da mais baixa para a mais alta, e para quando o ganho por tela fica pequeno. Tudo continua só com a chave "Vidro claro" ligada e só no Setor Pessoal; sem a chave a tela é exatamente a de sempre. Nada foi publicado. Fontes dos blocos: `vidro-dp-6` (novo) e ajustes em `vidro-dp-2`, `-3` e `-4`.

### Página → o que mudou → nota estimada antes → depois
| Página | O que mudou | Nota |
|---|---|---|
| p-239 Importar planilha | Antes do envio: área para soltar o arquivo, com indicadores zerados ("nenhuma planilha ainda"); a conferência com indicadores e tabela aparece depois da leitura (como no desenho). | 5 → 7 |
| p-247 Vale (recibo) | O olho da linha do vale abre o recibo em cartão pequeno (logo, dados do vale, valor) com as quatro saídas do comprovante de sempre (Visualizar, Imprimir, PDF, Compartilhar); Esc, clique fora e botão fecham. Nada do vale muda. | 5 → 8 |
| p-260 Contratos com IA | Pedido em uma linha com o botão "Criar" dentro do campo, exemplos em pílula e indicadores enxutos; o formulário de sempre continua abaixo. | 5 → 7 |
| p-279 Quem está de férias | A aba abre a lista de Férias ("Em férias agora e controle") já na pílula "Em férias"; "Vencidas" e "A vencer" chegam com a pílula certa. | 5 → 8 |
| p-291 Checklists | Dois cartões lado a lado (Admissão e Desligamento) com "obrigatório" em cada passo, botão de imprimir o roteiro e **Novo checklist** (campo novo `checklistsExtra`: só acrescenta; Editar; Arquivar só marca e dá para ver os arquivados). Os dois checklists dos processos não mudam. | 5 → 8 |
| p-292 Categorias de despesa | Tabela enxuta (categoria, natureza, vai para o Financeiro, Controladoria, orçamento do mês, valor no mês) e **Nova categoria** (só acrescenta; campo novo `categoriasInfo` guarda a classificação para consulta). | 5 → 8 |
| p-251 Folha quinzenal | Indicadores em cartão, período completo e "pagamento previsto em". | 6 → 8 |
| p-269 Adicional noturno | Corrigido o título: a tela mostrava "Direitos do empregado" (o cabeçalho de Direitos redesenhava por cima). Agora "Adicional noturno", com o texto da regra (22h às 5h, hora reduzida), os três indicadores e o quadro do mês pelo mesmo cálculo da folha. | 6 → 8 |
| p-271 Quem recebe por quinzena | Tabela própria (Contrato, Funcionário, Regra, Desde, Pagamento, Valor), pílulas Todos, CLT e Diaristas com contagem, pesquisa e Exportar; a tabela geral de funcionários e as cinco pílulas de situação não aparecem aqui (a lista de sempre, com todos os filtros, continua em "Lista completa de sempre"). Regra e valor saem do cadastro (forma de remuneração e diária), sem inventar percentual. | 6 → 8 |
| p-285 Rescisões no custo | O título diz o período de verdade ("Rescisões · 01/12/2026 a 14/12/2026" em vez de "Rescisões de 2026" com o mês); botão **Ver o ano de 2026** muda só o período da tela e traz as linhas do relatório de sempre. | 6 → 7 |
| p-252 Custo com pessoal | Sem lançamento no mês atual, abre no último mês que tem lançamento (o seletor troca à vontade). Os quatro indicadores seguem os dados que o programa tem (custo, previsto, realizado, maior item). | 6 → 6,5 |
| p-234 Nova admissão, p-238 Cargos, p-248 Jornadas e feriados, p-263 Parâmetros, p-274 Custo da folha, p-286 Admissões e desligamentos, p-289 Dados da empresa, p-290 Setores, p-293 Backup | Sem mudança nesta parte: as fotos de agora já têm a mesma estrutura do desenho (cartões, colunas, indicadores, abas em pílula). A diferença que sobra é de DADOS (os dados fictícios têm poucos meses fechados, sem CNAE, contador ou cópias automáticas) ou de estado (o desenho mostra o passo 2 da admissão; o programa abre no passo 1). | 6 → 6 a 7 |
| p-298 Recibo de diarista, p-299 Comprovante de ponto, p-301 Advertência, p-304 Contrato de experiência | Sem mudança: documentos oficiais, campos, textos, totais e paginação ficam idênticos aos de sempre. O papel já segue o desenho (cabeçalho, título, indicadores, blocos, assinaturas). | 6 → 6 |

### O que ficou de fora (e por quê)
- p-264 (celular do funcionário: precisa do login do funcionário), p-240 e p-270 (ponto facial e cadastro de rosto: precisam de câmera real), p-300 e p-302 (texto jurídico do aviso e recibo de férias e do termo de quitação: precisa de aprovação) e "Enviar a todos (52)" do holerite (serviço de WhatsApp), p-230 (só abre para 2 usuários).
- p-252: "Por milheiro produzido" e "% da receita" dependem de dados de Produção e Vendas (outros setores); o programa não os junta no DP. Fica como pendência.
- p-289: CNAE, contador e rodapé próprio não existem no cadastro; criar campos que nada usa seria só visual. A logo e o rodapé institucional já estão no quadro "Documentos · logo, cabeçalho e rodapé".
- p-293: "Última cópia" e "Cópias guardadas" vêm do serviço de cópia do banco, que o navegador não enxerga.
- Adicional noturno e Custo com pessoal abrem no mês atual (o desenho mostra novembro, que tinha dados); no Adicional noturno o seletor de mês troca.

### Testes (parte 7)
`node scripts/testar-vidro-pessoal-7.mjs` (5 seções; `JB_SECOES=1,3`; `JB_HTML=<cópia>`): Quem recebe por quinzena (linhas = pessoas do cadastro, pílulas, pesquisa, exportar, clique abre a ficha, tabela geral some e volta, lista de sempre intacta, sem a chave nada muda); Adicional noturno (título certo); Rescisões no custo (título do período, botão do ano, linhas = relatório); Custo com pessoal (abre no último mês com lançamento); recibo de vale, Quem está de férias, Checklists (criar, repetida unida, arquivar sem apagar, listas de admissão e desligamento idênticas) e Categorias (só acrescenta). Falha injetada: o título do Adicional noturno voltando a ser o de Direitos faz a seção 2 falhar em 2 conferências. `.github/workflows/verificar.yml` roda o teste 7.
Dois testes antigos dependiam do dia da semana e da data em que rodavam (apareceram numa segunda-feira, 14/12): (1) a semente de dados fictícios (`scripts/lib/semente-dp.mjs`) contava "dois dias atrás" em dias de calendário e, de segunda a quarta, a falta não justificada e a marcação sem saída caíam num fim de semana e sumiam; agora conta dias úteis (`-2` = dois dias úteis atrás); (2) o `testar-vidro-pessoal-4` fixava o relógio do navegador em 10/12/2026 enquanto a semente é montada com datas de hoje; agora o relógio do teste é "hoje às 15:30". Os dois falhavam também antes desta parte (conferido no programa sem as mudanças da parte 7).

## Como desfazer
Desligar a chave Vidro claro (cada pessoa, ou o dono para todos) volta tudo ao de sempre. Para tirar o código: apagar os blocos `vidro-dp-5` e `vidro-dp-4` e o campo `cargosInfo` de `config/empresa`
(opcional: o campo é ignorado por todo o resto do programa).

## Parte 8 (V260) · Ponto facial e Cadastros faciais no desenho novo (14/12/2026)
Pedido do Jeferson: "a questão do ponto facial, na hora que coloca o ponto lá, o rosto não foi".
- **Tela de marcar o ponto (p. 240)**: com a chave, fundo escuro, logo e "Ponto facial · Cerâmica Concretiza" no alto, botão "câmera da frente / câmera traseira" em pílula no centro do alto (só quando há duas câmeras), oval grande com contorno verde brilhante quando o rosto é achado. No computador e no tablet deitado: câmera à esquerda e, à direita, "● Funcionário identificado!", avatar com a inicial, nome e matrícula, os cartões Horário (com o dia da semana e a data) e Tipo de marcação (com "Não é isso? Trocar"), o botão verde CONFIRMAR MARCAÇÃO e a nota "Nada é gravado sem este toque · uma pessoa por vez · sem marcação repetida"; a faixa verde "Rosto identificado. Confirme sua marcação." fica embaixo do oval. No celular em pé, o mesmo cartão escuro embaixo do oval.
  Só aparência (CSS `html.vis-vc .pz-q ...` no bloco V126 e peças `pz-vc-*` escondidas sem a chave). O reconhecimento, a câmera, a gravação, "Não sou eu", o registro sem reconhecimento e o menu continuam os de sempre. A tela de cadastro de rosto (`.pz` sem `pz-q`) não muda.
- **Cadastros faciais (p. 270)**: quadro escuro com o oval pontilhado verde ao lado da tabela Situação. Mostra a próxima pessoa sem cadastro; o toque abre o cadastro de sempre dela (a câmera só abre com o toque). Sem pendente, mostra "Todos têm cadastro facial" e fica desligado.

## Parte 9 (V261) · Aviso e recibo de férias e Termo de quitação (14/12/2026)
Com o aval do Jeferson para fazer o que faltava. Bloco `<script id="vidro-dp-7">` (`window.JB_DOC_DP`). Não grava nada: monta o documento e abre no visualizador de sempre (A4, PDF, Word, Imprimir, Compartilhar).
- **Aviso e recibo de férias (p. 300)**: em Férias, o botão "Aviso de férias" lista as férias marcadas (as mais recentes primeiro) e abre o documento; a última opção leva ao "Cálculo e comprovante" de sempre. Indicadores Gozo, Volta e Líquido; seção Férias (dias, período aquisitivo, início, término, aviso até 30 dias antes, pagamento até 2 dias antes); cálculo salário ÷ 30 × dias, 1/3, INSS e IRRF pelas tabelas do programa; texto com os arts. 135 e 145 da CLT; assinaturas do funcionário (ciente) e da empresa.
- **Termo de quitação de verbas rescisórias (p. 302)**: no painel do desligamento, botão "Termo de quitação". Usa as verbas do TRCT lançadas no desligamento; sem elas, a estimativa do programa, com aviso em destaque para conferir com o TRCT. Bruto, Descontos (diferença entre o bruto e o valor pago, quando há valor pago) e Líquido; prazo de pagamento; quitação só das parcelas discriminadas (art. 477, § 2º, da CLT).
- Só quem vê salários emite os dois documentos.
- **V262 · Holerite "Enviar a todos (N)" (p. 297)**: aba nova na barra do visualizador quando o documento é o holerite. Abre a lista do mês (quem tem holerite com valores), com o telefone da ficha e o líquido. "Enviar" (ou "Enviar ao próximo"): no celular, o PDF vai pelo compartilhar do aparelho; no computador, o PDF é baixado e o WhatsApp abre na conversa da pessoa (wa.me) com a mensagem pronta. Quem não tem telefone aparece com "Pôr telefone" (abre a ficha). Não grava nada. O envio automático pela API oficial (`jb-whatsapp`) continua desligado: precisa da conta da Meta configurada (docs/operacao.md, seção 9).

## Parte 10 (V263) · Área do funcionário no celular (p. 264, 14/12/2026)
Pedido do Jeferson: cada funcionário abre no celular a área dele e vê **só o que é dele**. Ficou de fora da parte 7 porque precisava do login do funcionário; agora existe.

### O que o funcionário vê (página `funcionario.html`, na nuvem)
- **Endereço**: https://jb-gestao-ceramica.netlify.app/funcionario.html (pode pôr na tela inicial do celular como aplicativo). Quem entrar pela página principal com um login de funcionário é levado para lá sozinho.
- **Meu ponto**: cartão vermelho "Hoje" com a última marcação e a próxima; faltas do mês, horas extras aprovadas (e as que esperam aprovação), produção, jornada; troca de mês; lista dos dias do mês; botão "Pedir correção do ponto".
- **Holerites**: líquido do último mês em destaque, os meses anteriores, o holerite completo (o que ganhou, descontos, líquido, base do INSS, FGTS) e **Baixar PDF** (feito no próprio celular com os mesmos números; sem internet para o PDF, abre para imprimir ou salvar).
- **Férias**: próximas férias (dias, volta, pagamento, aviso), **Assinar o aviso de férias** (fica registrado o dia e a hora), férias já tiradas.
- **Pedidos**: pedir vale, enviar atestado (foto), pedir férias, corrigir o ponto, pedir documento e falar com o DP; a lista "Meus pedidos" com a situação e a resposta do DP. Enviar de novo depois de a internet cair não duplica.
- **Meus dados** e **Trocar minha senha**. Esqueceu a senha: o DP faz uma nova.

### O que o DP vê (programa, bloco `dp-portal`)
- **Setor Pessoal › Usuários e acessos › Área do funcionário (celular)** (`#/funcArea`): quem tem login, último acesso, criar login, ligar um login que já existe, senha nova, tirar e devolver o acesso. Só o administrador, e só na nuvem (no Claude a tela mostra quem tem acesso e explica onde criar).
- **Setor Pessoal › Início › Pedidos dos funcionários** (`#/funcPedidos`): lista com filtros (esperando, respondidos, todos, tipo, busca); abrir um pedido para responder (aprovar, recusar com motivo obrigatório, atendido). Vale aprovado pode ser lançado em **Vales e adiantamentos** na hora (uma vez só, ligado ao pedido). Pedidos esperando aparecem no botão PENDÊNCIAS.
- Nada é apagado: tirar o acesso só marca "Inativo"; pedidos ficam guardados.

### Passo a passo: ligar o login de um funcionário
1. Entre na nuvem (https://jb-gestao-ceramica.netlify.app) com o seu login de administrador.
2. Abra **Setor Pessoal › Usuários e acessos › Área do funcionário (celular)**.
3. Ache o funcionário na lista (tem busca) e toque em **Criar login**. O usuário (ex.: `joao.silva`) e uma senha já vêm preenchidos; pode trocar.
4. Toque em **Criar login**. Aparece a janela "Pronto": toque em **Enviar pelo WhatsApp** (vai o endereço, o usuário e a senha) ou anote. A senha não fica guardada no sistema.
5. O funcionário abre o endereço no celular, entra com o usuário e a senha e já vê o ponto, os holerites, as férias e os pedidos dele.
6. Esqueceu a senha: toque em **Senha nova**. Saiu da empresa: **Tirar acesso** (os pedidos continuam guardados). Se o funcionário já tinha um login (sem permissões no sistema), use **Ligar login existente**.

### Segurança
O banco confere tudo (migração `20261214120000_portal_funcionario.sql`, já aplicada): o funcionário só chama as funções `jb_func_*`, que leem só os dados dele; só grava os próprios pedidos; o DP só muda a situação e a resposta; só o administrador liga o login; um login liga a um funcionário só; acessos e pedidos não são apagados. A página do celular não lê a tabela do sistema.

### O que ficou de fora (e por quê)
- Banco de horas: o servidor ainda não manda o saldo para o celular (precisa de função nova no banco).
- Atestado aprovado não entra sozinho no Diário/afastamentos: o DP lança como sempre (evita lançar dia errado sem conferir).
- "Esqueci a senha" pelo celular: o funcionário não tem e-mail cadastrado; o DP faz a senha nova.

### Testes (parte 10)
`node scripts/testar-portal-funcionario.mjs` (dados fictícios, sem banco real): 25 conferências no DP (menu, busca, pendências, filtros, abrir pelo endereço, recusar exige motivo, resposta e histórico, vale lançado uma vez, aviso no Claude, criar login com senha que vale direto, WhatsApp, tirar e devolver o acesso sem apagar, senha nova) e 35 no celular (entrada, login sem funcionário, ponto, troca de mês, dias, holerites, PDF, férias e assinatura, vale sem duplicar com a conexão caindo, atestado com foto, correção de ponto, resposta do DP, meus dados e senha, só funções `jb_func_*`, sair, passagem da página principal, cabe na largura). Roda na conferência automática.
O teste de navegação (`testar-navegacao.mjs`) passou a varrer em partes de 44 telas o setor com muitas telas: o Chromium guarda no máximo 50 posições de histórico e, com as duas telas novas, o Setor Pessoal passou desse limite (o Voltar não tinha defeito; o teste é que confundia o limite do navegador com falha).
Como desfazer: apagar o bloco `dp-portal` (e o estilo `dp-portal-css`) do programa e `nuvem/funcionario.html`; o banco tem a reversão em `20261214120000_portal_funcionario.down.sql`.

## Parte 11 (V264) · Conferência de fidelidade (14/12/2026)
Pedido do Jeferson: "verifica mesmo se está 100% fiel" e "eu não quero só algo visual, eu quero algo funcional", com aval para
corrigir tudo e para melhorar (só acrescentando). Cada página do PDF (227 a 306, menos 240, 264, 270, 297, 300 e 302, já feitas
ou de outra pessoa) foi comparada lado a lado com a tela real (chave ligada, dados fictícios, 1440 × 900 a 1,33×). Nota de 0 a 10.

**O que mudou (bloco novo `vidro-dp-8`, só com a chave e só no DP; não grava nada):**
- **Sub-abas atrás de "Telas de …"**: a fila de pílulas do módulo (`nav.ms-area`), que o desenho não tem, fica atrás de um botão
  na trilha ("Telas de Folha 15 ▾"). Um toque mostra todas; tocar numa, Esc ou trocar de tela fecha. Nenhuma tela some.
- **Botões extras no "Mais"**: quando o cabeçalho tem mais de 4 botões, os que o desenho não mostra vão para um menu "Mais";
  cada item aperta o botão de sempre (mesma função, mesma permissão). Os botões do desenho ficam à vista, e o vermelho
  (principal) fica por último, como no desenho.
- **Alertas e pendências (p. 229)**: título e texto do desenho.
- **Variações mês a mês (p. 230)**: cabeçalho do desenho (ícone, trilha, título, texto e botão PDF, que aperta o PDF do quadro).
- **Funcionários (p. 232)**: o quadro de resumo que repetia as contagens das pílulas (Ativos, Afastados, Em férias, Desligados) sai da vista.
- Pílulas de filtro das tabelas mais compactas, e a escolhida em preto, como no desenho. Na lista de relatórios, o texto alinhado à esquerda.
- **Custo da folha mês a mês (p. 274), erro corrigido**: o gráfico lia um campo que esse relatório não tem (ficava zerado) e cortava o
  nome do mês ("jul/"). Agora soma produção + administrativo de cada mês, na ordem de janeiro a dezembro, e a tabela ganha a coluna
  "Custo total". O cálculo do relatório e o arquivo exportado não mudam.

| Página | Nota antes | Nota depois | O que mudou | O que ainda difere e por quê | Melhorias extras |
|---|---|---|---|---|---|
| 227 Painel | 8 | 9 | sub-abas atrás de "Telas" | "Tela de sempre" embaixo (fica, de propósito) | — |
| 228 Módulos | 7 | 7.5 | — | janela tem mais funções que o desenho (são as que existem) | — |
| 229 Alertas | 7 | 8.5 | título e texto do desenho; sub-abas recolhidas | filtros por área (o programa tem mais áreas) e "Marcar todos como lidos" a mais | — |
| 230 Variações | 5 | 8.5 | cabeçalho do desenho com PDF | quadro antigo de variações continua embaixo (funções que o desenho não tem) | botão PDF no cabeçalho |
| 231 JB Inteligência | 7 | 7 | — | o assistente precisa do Claude ou da nuvem para responder | — |
| 232 Funcionários | 7 | 8.5 | resumo duplicado sai; "Telas"; "Mais" | pílula "Todos" e coluna Situação a mais (filtros que existem) | — |
| 233 Ficha | 7 | 8 | "Mais" com os botões extras; "Telas" | abas da ficha em duas linhas (são 14) | — |
| 234 Nova admissão | 6 | 6.5 | — | janela por cima da tela; mais campos que o desenho (os do cadastro) | — |
| 235 Admissões | 7.5 | 8.5 | "Telas" | — | — |
| 236 Exames | 7.5 | 8.5 | "Telas" | — | — |
| 237 Histórico salarial | 7.5 | 8.5 | "Telas" | — | — |
| 238 Cargos | 7.5 | 8.5 | "Telas" | — | — |
| 239 Importar | 7.5 | 8 | "Telas" | o desenho mostra a planilha já lida; a tela começa vazia até enviar | — |
| 241 Ponto (gestão) | 8 | 9 | "Telas"; "Mais" | — | — |
| 242 Espelho de ponto | 7.5 | 9 | "Telas"; "Mais" (título não quebra mais) | — | — |
| 243 Diário | 7.5 | 8.5 | "Telas" | — | — |
| 244 Lançar | 8 | 9 | "Telas" | — | — |
| 245 Horas extras | 8 | 9 | "Telas" | — | — |
| 246 Produção | 8 | 9 | "Telas" | — | — |
| 247 Recibo de vale | 8.5 | 8.5 | — | janela | — |
| 248 Jornadas | 7.5 | 8 | "Telas" | atalhos "Ir para" e o formulário de configuração ficam à vista | — |
| 249 Folha | 7.5 | 9 | "Telas"; "Mais"; botão vermelho por último | rótulo "Fechar folha de dezembro de 2026" (mais claro que "Fechar a folha") | — |
| 250 Conferência | 8 | 9 | "Telas" | — | — |
| 251 Quinzena | 7.5 | 8.5 | "Telas"; "Mais" | — | — |
| 252 Custo com pessoal | 7 | 7.5 | "Telas" | "por milheiro" e "% da receita" dependem de Produção e Vendas | — |
| 253 INSS e IRRF | 8 | 9 | "Telas" | — | — |
| 254 Férias | 8 | 9 | "Telas" | — | — |
| 255 Nova férias | 6.5 | 6.5 | — | janela por cima da tela | — |
| 256 Afastamentos | 7.5 | 8.5 | "Telas" | — | — |
| 257 Desligamento | 6.5 | 7.5 | "Telas" | o painel abre dentro da lista (não em página própria) | — |
| 258 Simulação de rescisão | 5 | 6 | "Telas" | precisa escolher a pessoa antes (o desenho já mostra uma) | — |
| 259 Documentos | 8 | 9 | "Telas" | — | — |
| 260 Contratos com IA | 6.5 | 7.5 | "Telas" | sugestões, aviso de empresa e quadros a mais (funções que existem) | — |
| 261 Advertências | 8 | 9 | "Telas" | — | — |
| 262 Relatórios | 7 | 8.5 | "Telas"; lista alinhada à esquerda | mais relatórios na lista e filtros a mais | — |
| 263 Configurações | 7.5 | 8.5 | "Telas" | — | — |
| 265 Dependentes | 8 | 9 | "Telas" | — | — |
| 266 Nova alteração | 6.5 | 6.5 | — | janela por cima da tela | — |
| 267 Desligados | 7 | 8.5 | "Telas"; "Mais" | — | — |
| 268 Faltas | 8 | 9 | "Telas" | — | — |
| 269 Adicional noturno | 8 | 9 | "Telas" | abre no mês atual | — |
| 271 Quem recebe por quinzena | 7.5 | 8.5 | "Telas"; "Mais" | — | — |
| 272 Extrato | 7.5 | 8.5 | "Telas"; "Mais" | — | — |
| 273 Direitos | 7 | 8 | "Telas" | lista de direitos mais completa que a do desenho (é a do programa) | — |
| 274 Custo mês a mês | 6.5 | 8.5 | gráfico com os valores certos; coluna Custo total | colunas detalhadas (base, fator, rescisão) a mais | **erro corrigido** (gráfico zerado) e coluna Custo total |
| 275 Provisão | 8 | 9 | "Telas" | — | — |
| 276 Folha estimada | 7.5 | 8 | "Telas" | "Mandar previsão ao Financeiro" não existe (precisa de ligação nova com o Financeiro) | — |
| 277 Alimentação | 8 | 9 | "Telas" | — | — |
| 278 Diárias | 8 | 9 | "Telas" | — | — |
| 279 Quem está de férias | 6 | 8 | "Telas" | — | — |
| 280 Novo afastamento | 6.5 | 6.5 | — | janela por cima da tela | — |
| 281 Retornos | 8 | 9 | "Telas" | — | — |
| 282 Novo exame | 7 | 7 | — | janela por cima da tela | — |
| 283 Rescisões em andamento | 6.5 | 7.5 | "Telas"; "Mais" | o último desligamento aberto continua aberto ao voltar (jeito de sempre da tela) | — |
| 284 Novo desligamento | 7 | 7 | — | janela por cima da tela | — |
| 285 Rescisões (relatório) | 6.5 | 7.5 | "Telas" | o desenho mostra o ano; o relatório segue o período escolhido | — |
| 286 Ponto (relatório) | 7 | 8 | "Telas" | sem marcações no período dos dados de teste | — |
| 287 Comprovantes | 7.5 | 8.5 | "Telas" | — | — |
| 288 Contratos | 8 | 9 | "Telas" | — | — |
| 289 Dados da empresa | 6.5 | 7 | "Telas" | CNAE e contador não existem no cadastro | — |
| 290 Departamentos | 7.5 | 8.5 | "Telas" | — | — |
| 291 Checklists | 7.5 | 8 | "Telas" | listas em vez de cartões | — |
| 292 Categorias de despesa | 7.5 | 8.5 | "Telas" | — | — |
| 293 Cópias | 7.5 | 8 | "Telas" | "Última cópia" vem do serviço do banco, que o navegador não vê | — |
| 294 Usuários | 7 | 8.5 | "Telas" | lista de quem usa vem do banco (no teste há uma pessoa) | — |
| 295 Diagnóstico | 8 | 9 | "Telas" | — | — |
| 296 Instalar | 8.5 | 9 | "Telas" | — | — |
| 298 Recibo do diarista | 7 | 7.5 | — | documento A4 do jeito de sempre | — |
| 299 Comprovante de ponto | 7.5 | 7.5 | — | janela | — |
| 301, 303 a 306 Documentos | 8 | 8 | — | já feitos na parte 4; papel igual, barra do visualizador com os formatos de sempre | — |

Janelas (234, 255, 266, 280, 282, 284): o desenho mostra cada formulário como página própria; o programa abre por cima da tela
de onde se veio, para não perder o lugar. Mudar isso mexeria na navegação de todas as telas, então ficou como está.

### Testes (parte 11)
- `verificar.mjs`: o teste `[vidro]` passou a ler também o `vidro-dp-8` (regras só com a chave e no DP; o que some da vista é só
  as sub-abas atrás de "Telas", os botões dentro do "Mais" e o resumo duplicado; não grava; navegação só pelo JBNAV).
- `testar-vidro-pessoal.mjs`: o que está atrás de "Telas" e do "Mais" conta como alcançável (um toque); o título "Alertas" entrou
  na lista de nomes trocados de propósito.
- `testar-vidro-pessoal-4.mjs`: a barra do holerite ganhou na V262 a aba "Enviar a todos (N)"; o teste confere as três de sempre e a nova.

### Como desfazer (parte 11)
Apagar o `<style id="vidro-dp-8">` e o `<script id="vidro-dp-8">` (e o item `vidro-dp-8` do teste `[vidro]`). A correção do gráfico do custo mês a mês fica (era um erro).
