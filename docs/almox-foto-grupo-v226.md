# V226 · Foto do produto em toda entrada e grupo do produto novo (09/12/2026)

Pedido do Jeferson Dias de Azevedo: todo lançamento do almoxarifado precisa ter a foto do produto (a foto
do cupom ou da nota continua opcional); conferir se a compra nova já vai para o estoque; produto igual
cai no cadastro que já existe; produto diferente ganha cadastro novo dentro do grupo dele.

## O que mudou

- **Foto do produto obrigatória em toda entrada do almoxarifado**, por qualquer porta:
  - Entrada de compra digitada: cada linha de produto sem foto no cadastro mostra **Tirar foto do produto**.
    Sem a foto, a entrada não é confirmada e nada é gravado. A tela rola até a linha que falta.
  - Entrada de produtos já cadastrados (com e sem compra): o produto sem foto mostra o mesmo botão.
  - Cadastrar por foto de produto que já existe sem foto: pede a foto.
  - Cadastrar item novo (Entrada de compra) e nota por foto: já pediam desde a V216.
- **A foto tirada vira a foto do cadastro.** Produto que já tem foto no cadastro não pede de novo.
- **Foto enviada antes de gravar qualquer registro.** Se o envio falhar, nada fica lançado pela metade.
- **Cozinha e Limpeza continuam com foto opcional** (V216). Combustível segue o fluxo dele.
- **Produto igual não duplica:** mesmo nome, mesma categoria e mesma marca usa o cadastro que já existe
  (se ele estava sem foto, ganha a que foi tirada). Marca diferente é outro produto.
- **Produto novo nasce dentro de um grupo.** O campo **Grupo** vem sugerido pelo nome (primeira palavra):
  se já existe grupo parecido na categoria, usa ele; se não, cria o grupo pelo nome no plural
  (Disjuntor → Disjuntores). Dá para trocar. Vale no item novo da Entrada de compra e na nota por foto.

## Ligação com o estoque (conferida)

O saldo é calculado a partir das entradas, ajustes e saídas gravados. Entrada confirmada soma no estoque na
hora, sem passo extra. O teste `scripts/testar-almox-foto-grupo-v224.mjs` confere saldo e cadastro depois
de cada entrada.

## Não mudou

Edição de entradas antigas (não é bloqueada), formulário clássico de Ajustes, Estoque / Produtos,
Cozinha, Limpeza, Saldo em tabela, Itens e Grupos de materiais, leitura da IA (prompt igual).
Entradas vindas do Combustível seguem com a foto pendente, como já era.

## Como voltar atrás

Mudança só de programa (sem migração, sem dado novo). Para deixar a foto opcional de novo, basta a função
`itemSemFoto` devolver `false`. Para exigir também em Cozinha e Limpeza, trocar `'alm'` por qualquer categoria.
