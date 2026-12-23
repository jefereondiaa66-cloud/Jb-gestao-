# Almoxarifado no visual "Vidro claro" — parte 1 (V303, 22/12/2026)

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
- `node scripts/testar-vidro-almox.mjs` — 262 conferências, em 1280 px e 390 px, com dados inventados:
  sem a chave nada muda; faixa igual ao menu nas 22 telas; Início; produtos; nada estoura a tela; nada
  gravado; nenhum erro de JavaScript.
- `node scripts/verificar.mjs` — teste "Almoxarifado no visual Vidro claro (V303, parte 1)".

## Falta (próximas partes)
Entrada de compra e ficha da entrada, Entrada sem compra, Saída, Lançar por foto, Histórico (Entradas,
Requisições, Movimentações, Ajustes), EPIs, Ferramentas, Funcionários, Contas a pagar, cadastros,
Inventários, Relatórios e comprovantes: já têm a faixa e o cabeçalho novos, mas o miolo ainda é o de antes.
