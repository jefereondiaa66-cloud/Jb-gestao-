# V250 · Relatório gerencial de entradas e saídas do Almoxarifado

Pedido do dono (14/12/2026): ver, dia a dia e em ordem de data, tudo o que entrou e saiu do Almoxarifado / Cozinha,
com produtos, quantidades, valores, fornecedores e destinos. **Só consulta**: nada do que já existe foi mudado.

## Onde fica

Setor do Almoxarifado → **Relatórios** → cartão "Entradas e saídas por dia" (rota `#/almRelES`).
Não criou botão novo no menu; a aba Relatórios continua marcada com o relatório aberto.
Quem pode abrir: os mesmos perfis que já veem o Relatórios do Almoxarifado (`PERM.almRel`).

## O que é cada coisa

| Lado | O que entra | Fonte |
|---|---|---|
| Entradas | compras (cada produto da nota, com frete rateado) | `almEntradas` (sem as canceladas) |
| Entradas | entradas sem compra (saldo inicial, sobra, doação) | `almAjustes` tipo entrada (sem inventário) |
| Saídas | requisições (só a parte que saiu do almoxarifado) | `almSaidas` |
| Saídas | EPIs entregues | `almEpis` |
| Saídas | saída por ajuste | `almAjustes` tipo saída (sem inventário) |
| Saídas | produto dado como pagamento de lenha | `CB_LENHA.saidasProd()` |
| Saídas | ferramenta perdida ou danificada | `almEmprestimos` |
| À parte | devoluções de requisição ("voltaram ao estoque") | `almDevolucoes` |

**Ficam de fora** (e o rodapé avisa quantas são, para não parecer que sumiram):

- transferências entre Almoxarifado e Combustível (não são compra nem consumo; contar de novo seria duplicar);
- acertos de contagem do inventário.

A devolução **não é descontada** das saídas: aparece num bloco próprio e o resumo mostra "Saídas líquidas de devolução".

## Regras de valor (nada é inventado)

- Compra: valor gravado na nota (quantidade × preço) + frete rateado. Sem preço → **sem valor**.
- Requisição: custo gravado na linha; se a linha não guardou o custo, vale o custo médio atual (mesma regra da V239) e a linha leva **~**.
- EPI, saída por ajuste e ferramenta perdida: custo médio atual, marcados com **~**. Sem custo conhecido → **sem valor**.
- "Sem valor" não entra nos totais em R$ e o resumo diz quantos lançamentos ficaram assim.
- Quantidades são somadas **por unidade de medida** ("60 un · 23 litro · 10 kg"), nunca misturadas.

## Tela

- Barra de filtros padrão do sistema: período (um dia, semana, mês, ano), movimento, fornecedor, destino, lançado por,
  grupo (Almoxarifado / Cozinha / Limpeza), produto e código do produto. Começa no mês atual.
- Resumo do período, produtos com maior volume de entrada e de saída (por quantidade em cada medida, ou por valor).
- Um cartão por dia, do mais antigo para o mais novo, com entradas e saídas em blocos de cores diferentes, resumo do dia,
  expandir/recolher cada dia e "Expandir todos / Recolher todos". Toque numa linha abre o lançamento.
- Menu "Imprimir / exportar": Visualizar, Imprimir, PDF (paisagem) e Excel. Os arquivos saem **do jeito que a tela está**:
  mesmos filtros (escritos no topo), mesma ordem e mesma separação por dia. O Excel tem uma linha por lançamento e abas de
  resumo do período, resumo diário e maior volume.

## Como foi feito (e por que não mexe no resto)

- Um bloco novo no fim do `app/jb-gestao.html` (`<script id="alm-es-v250">`). Nenhuma linha antiga foi alterada.
- Lê as mesmas coleções que o Almoxarifado já usa; não grava, não apaga e não cria coleção.
- A rota, a permissão, a marcação da aba e o atalho são acrescentados por cima das telas existentes.
- Navegação só pelo `JBNAV`.

## Como conferir

- `node scripts/verificar.mjs` (grupo `almox-entradas-saidas`): confere que o bloco é só leitura e as regras acima.
- `node scripts/construir.mjs && node scripts/testar-almox-entradas-saidas.mjs`: no navegador, com dados fictícios,
  confere somas, unidades, compra cancelada, acerto de contagem, devolução, filtros, ordem dos dias, expandir/recolher,
  PDF e Excel com os filtros, celular sem rolagem lateral e que **nenhum registro mudou**.

## Reversão

Remover o bloco `alm-es-v250` (e o `<style id="alm-es-v250-css">`) do fim do arquivo. Não há migração nem dado novo.
