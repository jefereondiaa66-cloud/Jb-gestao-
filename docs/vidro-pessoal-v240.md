# V240 · Setor Pessoal no visual "Vidro claro" · parte 2: ponto, lançamentos, folha, férias e afastamentos (09/12/2026)

Continuação da V238 (alicerce, início, Funcionários, ficha e Alertas). Mesma regra do dono: as telas iguais às do PDF "Vidro claro" e
**funcionando de verdade** ("eu não quero só algo visual, eu quero algo funcional"). Só vale com a chave "Vidro claro" ligada e só nas telas
do DP (`body.vc-dp`); sem a chave as telas são exatamente as de sempre e os números da folha são os mesmos.

Código: `<style id="vidro-dp-3">` + `<script id="vidro-dp-3">` no fim de `app/jb-gestao.html`. Teste: `scripts/testar-vidro-pessoal-2.mjs`
(navegador, dados fictícios de `scripts/lib/semente-dp.mjs`) e a conferência `[vidro]` do `scripts/verificar.mjs`.

## Método
- Depois de cada tela desenhada, o motor da V238 chama a função da rota (`JB_VIDRO_DP.reg(rota, fn)`; agora uma rota aceita **várias** funções,
  então outras partes podem vestir a mesma rota). A peça nova entra **antes** da tela de sempre, que vai inteira (mesmo elemento) para
  `details.vdp-antigo`, aberto: nenhuma coluna, filtro, botão ou campo some.
- Núcleo comum (`window.JB_VIDRO_DP3`): indicadores (`fk`, `ind`), cartões, tabela com abas em pílula, pesquisa, "Mostrar mais", menu Exportar
  (o `exportarMenu` de sempre), ícones por linha que clicam nos botões da lista de sempre (`data-vcr`, `.jbl-m`) e, se a linha não está na página
  dela, abrem o registro. Tudo que muda a lista (aba, pesquisa, mês) é filtro de verdade sobre os dados; nada grava.

## Telas (página do PDF → rota → peças com dados reais)
| Pág. | Tela | Rota | O que foi feito |
|---|---|---|---|
| 241 | Ponto de hoje | `#/pontoGestao` | 5 indicadores (presentes, faltas, atrasos, incompletas ontem, sem cadastro facial), presença por setor, "Precisa de ação" (lançar falta, corrigir, tratar, cadastrar, lançar no Diário), marcações do dia com abas Todas/Entradas/Saídas/Intervalos, pesquisa, dia, setor e Exportar; botão Cadastros faciais (N) |
| 270 | Cadastros faciais | `#/pontoGestao/funcionarios` | Com cadastro / sem cadastro / desativados, situação de cada pessoa, Cadastrar/Refazer usa o cadastro de sempre (a câmera não muda) |
| 242 | Espelho de ponto | `#/ponto` | título com a pessoa, Anterior/Próximo, 5 indicadores (os mesmos totais do espelho), tabela de dias, Imprimir para assinar (Visualizar de sempre) |
| 243 / 268 | Diário de ocorrências / Faltas | `#/diario` (filtro Falta = tela Faltas) | abas com contador (ocorrências, atrasos, faltas, extras, ajustes pendentes, todos os dias), mês, Exportar, cinco ícones por linha; Faltas: sem justificativa, justificadas, desconto (salário ÷ 30) |
| 245 | Horas extras e banco de horas | `#/horasExtras` | extras no mês com mini-gráfico, custo, banco de horas (extras no ponto − pagas, 12 meses), noturno; tabela por funcionário |
| 269 | Adicional noturno | `#/direitos` (item Adicional noturno) | pessoas, horas e valor pelo mesmo cálculo da folha (`extratoMes`) |
| 273 | Direitos do empregado | `#/direitos` | escolher a pessoa em um toque; tabela de direitos (os mesmos `calcDireito`), "Ver o cálculo" abre o assunto |
| 248 | Jornadas e feriados | `#/config` (item Jornadas/Feriados) | jornadas com horário, intervalo e pessoas; feriados do ano |
| 253 | Tabelas de INSS e IRRF | `#/config` (item Tabelas de INSS e IRRF) | faixas de `LG()`, "Confira sempre" com conferências reais |
| 244 | Lançar para funcionário | `#/lancar` | 8 cartões por tipo (contagem do mês, levam ao lançamento certo) e "Últimos lançamentos" de todos os tipos |
| 246 | Pagamento por produção | `#/producao` | indicadores e tabela por operador |
| 277 / 278 / — | Alimentação, Diárias, Vales | `#/alimentacao`, `#/diarias`, `#/vales` | indicadores, abas, mês, Exportar, ícones por linha |
| 256 / 281 | Afastamentos / Retorno ao trabalho | `#/afastamentos` (situação Encerrado = Retorno) | afastados agora, dias no ano, acidentes, retornos; exame de retorno (30 dias ou mais, exceto paternidade) |
| 249 | Folha do mês | `#/folha` | 5 indicadores (líquido, proventos, descontos, custo ×1,29, diaristas), tabela por funcionário, Conferência (N avisos), Holerites, "Fechar a folha" é o botão de sempre |
| 250 | Conferência antes de fechar | `#/conferencia` | checklist de 13 itens conferidos nos dados, "Depois de fechar" |
| 251 | Folha quinzenal | `#/quinzena` | a pagar, dias, vales, tabela de diaristas; o botão vermelho é a etapa seguinte da quinzena |
| 252 | Custo com pessoal | `#/despesas` | custo do mês com mini-gráfico, previsto, realizado, maior item, composição por categoria |
| 272 | Controle do funcionário | `#/extrato` | Anterior/Próximo, 5 indicadores e lançamentos do mês (o mesmo `extratoMes`) |
| 274 / 275 / 276 | Custo mês a mês, Provisão de férias e 13º, Folha estimada | `#/relatorios` (r26, r21, r20) | gráfico e tabela, provisão, já lançado / falta entrar |
| 254 | Férias | `#/ferias` | 4 indicadores, programação em linha do tempo de 12 meses, períodos aquisitivos (mesma classificação da tela Vencidas e a vencer) |
| 279 | Em férias agora e controle | `#/feriasvenc`, `#/feriasctrl` | em férias, vencidas, a vencer, gozadas |

Também (pendências da parte 1): **Resolvidas na semana** (Alertas) guarda a data em que o alerta saiu da lista ou foi marcado como lido, no campo
novo `resolvidas` das preferências da própria pessoa (aditivo; `lidas` não muda); **Mandar lembretes** abre o WhatsApp pelo jeito de sempre do
programa (link com o texto pronto); botão **PDF** nas Variações (gerador de sempre); ficha › **Contrato e salário** mostra os dados de verdade;
descrição do cabeçalho em uma linha.

## Pendências (dependem de serviço novo ou de dado que o programa não tem)
- "Mandar previsão ao Financeiro" (p. 276): exigiria integração de fluxo de caixa; não há ação pronta.
- "% da receita" e "por milheiro" (p. 252) e meta/limite de horas extras (p. 245): dados de outros setores ou parâmetro que não existe.
- DSR (p. 268): o programa não calcula descanso semanal remunerado; a falta desconta o dia (salário ÷ 30).
- Vencimento do pagamento da folha (p. 249/250): não há parâmetro de dia de pagamento.
- Enviar lembretes a cada funcionário automaticamente: a função `jb-whatsapp` só manda o resumo diário aos donos (pelo banco); mandar a cada pessoa pede uma ação nova na função e um modelo aprovado pela Meta.
- p. 264 (o que o funcionário vê no celular): função nova grande (login do funcionário e pedidos); fica como proposta.
- Ponto facial em tela escura (p. 240): a tela já é escura e a câmera não muda; ajuste fino de estilo não feito nesta parte.

## Reversão
Só aparência e leitura; a única gravação nova é o campo `resolvidas`/`alertasVistos` nas preferências (apagar os dois campos desfaz). Sem migração SQL.
