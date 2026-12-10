# V242 · Guia do controller (09/12/2026)

**Pedido do Jeferson:** transformar o Setor de Controladoria e Análise num guia de atuação
profissional — interpretar os números, investigar causas, conversar com o empresário e chegar
a recomendações — sem modificar nenhum cálculo, método ou funcionalidade existente.

## Onde fica
Setor de Controladoria › menu lateral › grupo **Aprendizado › Guia do controller** (rota
`#/ctlGuia`, subtemas em `#/ctlGuia/<tema>`). Mesma permissão do setor (Administrador);
o mês acompanha a barra do setor.

## Os 13 temas
1. **Início** — metodologia (Conceito → Aplicação → Cálculo → Interpretação → Investigação →
   Conversa → Decisão → Exemplo → Erros comuns), regras do módulo e situações detectadas no mês.
2. **DRE linha a linha** — 16 linhas, cada uma com: contábil, gerencial, comportamento, sinais,
   investigação, perguntas ao empresário e decisões; análise vertical/horizontal com os números
   do mês; vigilância das 8 situações clássicas (receita↑ lucro↓, margem bruta caindo etc.).
3. **Indicadores** — A liquidez (4) · B endividamento (5) · C rentabilidade (6) · D eficiência (7)
   · E desempenho (6+). Cada um com os 10 campos pedidos; valor VIVO via `valInd` quando o sistema
   calcula; o que falta aparece como falta (ex.: giro do ativo sem balanço).
4. **NCG e capital de giro** — conceito, contas operacionais × financeiras, NCG/CCL/T, Fleuriet,
   efeito tesoura, caso numérico do crescimento que consome caixa.
5. **Fluxo de caixa** — operacional/investimento/financiamento (CPC 03), lucro × caixa, roteiro
   de investigação do "lucro sem dinheiro".
6. **Custos** — vocabulário (custo/despesa/investimento/desembolso, direto/indireto, fixo/variável),
   absorção × variável, MC, PE, ociosidade, variações preço × quantidade, formação de preço.
7. **Diagnóstico do mês** — as 6 dimensões (econômica, financeira, operacional, estrutura, giro,
   tendências) com dados reais; pontos fortes/atenção/riscos/oportunidades, cada conclusão citando
   o número; FATO × HIPÓTESE etiquetados.
8. **Conversa com o empresário** — as situações detectadas no mês com roteiro completo (fato,
   hipóteses, perguntas, documentos, alternativas, condução) + biblioteca de conversas prontas.
9. **Roteiro de investigação** — perguntas por 12 assuntos.
10. **Comparar e acompanhar** — as 5 comparações, protocolo antes de concluir, comparação viva
    mês × mês anterior.
11. **Relatório gerencial** — as 13 seções montadas com os números do mês; "Imprimir relatório ›
    Esta aba" gera o PDF (ramo novo em `secoesRel`).
12. **Casos práticos** — 2 casos completos com gabarito comentado.
13. **Referências** — CPCs, NBCs, Lei 6.404/1976, Martins, Assaf Neto, Fleuriet, Matarazzo + as
    10 regras de funcionamento.

## Técnica
- Bloco aditivo `<script id="guia-controladoria-v242">` + `<style id="guia-ctl-css">` no fim do
  arquivo; só leitura por cima de `window.CONTROLADORIA` (que passou a exportar `valInd`, `mesSel`
  e `fechado`). Nada é gravado no banco; nenhuma coleção nova.
- No bloco do setor: rota `ctlGuia` em `ROTAS_CTL`/`ABAS_C`/`MENU_C` (grupo Aprendizado), registro
  em `TELAS_V` e ramo do PDF. Nenhuma linha de cálculo mudou.
- Detecções (`GUIA_CTL.detectar`): 9 gatilhos sobre `calcMes` do mês e dos 3 anteriores.
- Testes: `verificar.mjs` grupo `[guia-controller]` (164/164), `testar-navegador.mjs`,
  `testar-navegacao.mjs` (3 ambientes) e smoke das 13 telas sem erro de página.

## Para desfazer
`git revert` do commit da V242. O guia não grava nada, então reverter não afeta dados.
