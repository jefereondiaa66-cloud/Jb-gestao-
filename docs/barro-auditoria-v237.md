# V237 · Auditoria do Setor de Extração de Barro (09/12/2026)

Pedido do dono: auditar, reestruturar e otimizar o Setor de Extração de Barro, com uma equipe de 10 agentes.
Os agentes foram: operações, lançamentos, combustível, indicadores, relatórios, engenharia, design e navegação, testes e auditor independente.
Tudo foi feito no programa (`app/jb-gestao.html`). **Nenhum dado do banco foi apagado, regravado ou migrado.**
Não houve migração. As contas novas leem os lançamentos que já existem.

## Como desfazer
Reverter o commit da V237 (`git revert`). Como nenhum registro foi regravado, o programa volta a fazer as contas como antes.

## O que mudou (por assunto)

### Contas que estavam erradas (Crítico e Alto)
- **Diária do motorista por diária:** passa a ser **uma por dia**, mesmo quando o motorista aparece em dois lançamentos no mesmo dia (manhã e tarde, duas jazidas).
  A diária conta no lançamento mais antigo; nos outros ela fica R$ 0,00 no custo e não aparece em Motoristas a pagar.
  Diária que já está num fechamento continua lá.
  Nada é regravado: se o primeiro lançamento for excluído, a diária passa sozinha para o seguinte.
  (`diariasDia`, `diariaEmOutro`, `freteDe`, `itensPagar`, `itensDeRascunho`)
- **Preço médio do diesel do tanque do barro:** litros que entraram sem preço (saldo inicial, ajuste) não puxam mais a média para baixo. (`custoTanque`)
- **Preço do diesel ao editar um lançamento antigo:** o preço gravado no dia continua valendo.
  Uma linha "do tanque" gravada sem preço usa a média do estoque, em vez de ficar R$ 0,00. (`precoLinhaX`)
- **Começo do estoque de barro:** uma despesa ou um lançamento só de máquinas não adianta mais o começo da contagem. (`inicioEstoque`)
- **Lançamento só com as máquinas do dia** (carradas lançadas uma a uma) passa a ser aceito. Assim o diesel e a hora-máquina entram no custo.
- **Relatório "Lançamentos do setor"** do Barro mostra todos os lançamentos: extrações, carradas, despesas, diesel e fechamentos. Antes mostrava só venda e ajuste. (`linhasLancB`)

### Avisos novos (só avisam, não bloqueiam)
- A mesma carrada lançada em "Lançar carrada" e de novo na Extração do dia.
- O diesel do tanque lançado na linha da máquina e também em "Abastecer máquina" no mesmo dia.
- Diesel do tanque ainda sem preço (nenhuma compra com preço).
- Horímetro inicial menor que o final do lançamento anterior. O horímetro inicial já vem preenchido com o último final.
- Despesa igual (mesma data, tipo e valor) já lançada.
- Diesel abastecido numa data sem linha de máquina na extração (fica fora do custo).
- Data com ano absurdo, carrada com quantidade quebrada e valor da carrada negativo no cadastro do motorista.
- "Corrigir agora" no diesel não baixa mais extrações que deixariam o tanque negativo sem autorização: ele avisa quais ficaram pendentes.

### Telas, nomes e navegação
- Cada lançamento aparece com o nome do que ele é: Extração, Carrada, Máquinas do dia ou Outra despesa.
  Isso vale na lista, no comprovante, na exclusão e na exportação. Sem tonelada, o custo por tonelada aparece "—" e não "R$ 0,00/t".
- "Registrar chegada" da compra de diesel fica no Barro (Barro › Receber diesel). Os textos que mandavam para o Combustível foram corrigidos.
- O comprovante aberto por cima de uma lista fecha com o Voltar. Fechá-lo no X volta para onde a pessoa estava.
- "Cadastrar motorista/caçamba/operador" no formulário volta para o formulário depois de salvar ou fechar o cadastro.
- No celular, a coluna Diesel (L) da tabela de máquinas não estoura mais.
- Lançar carrada mantém a data escolhida depois de salvar.
- "Ocultar a parte de extração" pede confirmação.
- Configurações do Barro: não desfazem mais o que outra pessoa salvou em outro aparelho, e avisam se havia mudança não salva.
- Motoristas a pagar avisa quando há valor em aberto fora do período escolhido. O extrato do motorista sai do período da tela, com a situação de cada item.
- O histórico de alterações mostra o que mudou dentro das listas (carradas, máquinas, despesas, preços).

### Relatórios
- O Resumo do dia passa a ter a parte do Barro.
- A exportação de "Lançamentos da extração" leva período, jazida, coluna Tipo e linha de Total.
- O histórico do estoque de barro exporta e não para mais em 300 linhas.
- Relatórios por período usam "Total do período". O relatório "Por máquina" conta dias, não lançamentos. Títulos sem "de por".
- O consumo de diesel exporta valores em R$. O custo por hora usa só as linhas com horas.
- O comprovante da compra de diesel mostra o vencimento. Uma compra feita à noite conta no dia certo (fuso).

### Auditoria independente (agente 10)
Um revisor que não fez as mudanças conferiu o código. Ele achou 8 pontos, e 7 foram corrigidos:
- Diária que já estava num fechamento feito antes desta versão continua no seu lançamento. Assim o lançamento continua podendo ser editado e o custo bate com o pagamento.
- "Corrigir agora" compara com o estoque de agora: uma correção que diminui a baixa nunca fica pendente.
- O horímetro de dois lançamentos no mesmo dia (manhã e tarde) não dá aviso falso.
- A coluna "A pagar" mostra em que lançamento está a diária.
- O vencimento não sai repetido no comprovante da compra.
- Um lançamento só de máquinas precisa ter horas ou diesel. A mensagem ao salvar diz "Máquinas do dia lançadas".
- Com a extração oculta, o relatório do setor não mostra extrações (como o Resumo do dia).

O ponto que ficou sem mudança: o retorno ao formulário depois do cadastro rápido. Ele só acontece quando a pessoa sai do cadastro direto para a lista, e isso foi aceito como está.

## Pendências da empresa (não implementadas: precisam de decisão do dono)
1. Mão de obra por hora somada à máquina de terceiro paga por hora: o valor da hora já inclui o operador?
2. Compra de diesel "Parcial": pode ser encerrada com o que chegou? Quem pode?
3. Motoristas a pagar: quem pode gerar e desfazer fechamento (estoquista ou financeiro)?
4. Nomes das ações do diesel (Receber, Abastecer, Consumo): falta escolher um nome só para cada uma.
5. Menu do setor com barra de abas e trilha como na Produção: é uma mudança grande de tela.
6. Botão "Novo" do topo com todos os lançamentos.
7. Outras regras sem critério definido:
   - paradas por chuva e horas paradas;
   - tonelada por carrada pela balança;
   - frete do motorista próprio ou com salário fixo no custo;
   - diária do operador em dois lançamentos;
   - de onde vem o R$/t usado na DRE;
   - diesel da fábrica contado duas vezes na Controladoria;
   - metas e começo e fim de campanha;
   - quem assina os relatórios.

## Testes
- `scripts/testar-barro-v237.mjs` (novo, 31 verificações, dados fictícios). Também roda em `verificar.mjs` e no GitHub.
- Os testes do Barro, do diesel e da navegação continuam passando.
