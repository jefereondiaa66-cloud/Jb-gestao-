# V229 · Funcionários do almoxarifado e ficha de quem recebe (09/12/2026)

Pedido do Jeferson Dias de Azevedo: na saída do almoxarifado, um cadastro próprio de funcionários, que **não** puxa
do Setor Pessoal. Na entrega de EPI a pessoa digita o nome completo, ou o nome, ou o sobrenome de quem recebeu, e a
entrega vai direto para a ficha dessa pessoa dentro do Almoxarifado. O lançamento feito pelo Paulo Henrique
(quem digita) fica separado do funcionário que recebeu.

## O que mudou

- **Aba Funcionários no Almoxarifado**: cadastro só do almoxarifado (nome completo, função, setor, situação).
  Nome repetido não passa. Quem já tem lançamento não se exclui: fica Inativo e sai da lista de entrega.
- **Saída de EPI**: campo “Entregue para” aceita o nome completo, parte do nome ou o sobrenome.
  - Achou uma pessoa: mostra quem é e que a entrega vai para a ficha dela.
  - Mais de uma pessoa serve (ex.: “Henrique”): aparecem os nomes para tocar no certo.
  - Nome completo que não existe: é **cadastrado na hora** e a entrega já vai para a ficha dele.
  - Uma palavra que ninguém tem: o EPI não é lançado (para pessoa nova, escreva o nome completo).
  - Motivo da entrega (entrega inicial, troca, perda, dano…) escolhido na própria janela.
- **Saída de material comum**: a pessoa é **opcional**. Achou no cadastro: liga a requisição à ficha e traz o setor
  dela. Nome solto: fica só escrito na requisição, sem criar cadastro (há o botão “Cadastrar”).
- **Ficha do funcionário** (tocar na pessoa na lista): EPIs recebidos, ferramentas emprestadas e material retirado,
  com “Lançado por” separado de quem recebeu. Botões **Entregar EPI** e **Ficha de EPI (assinar)** (NR-6).
- **Cartão “Saída de EPI”** do início abre a mesma janela de saída, só com EPIs.
- No formulário clássico de EPI e de empréstimo, a lista de funcionário é a do almoxarifado, com o atalho
  “Cadastrar funcionário novo”.

## Não mudou

- Nada é puxado do Setor Pessoal. Entrega antiga feita com funcionário do Pessoal continua aparecendo com o nome
  (a lista de filtro mostra “(do Pessoal)”). Nenhum dado foi apagado nem alterado.
- Estoque, requisições, comprovantes, foto do produto (V226) e Estoque / Produtos.

## Banco

Sem migração: o cadastro usa a mesma coleção do almoxarifado (`alm`, tipo `func`), como grupos e fornecedores.

## Como voltar atrás

Mudança só de programa. Os registros de `func` ficam guardados no banco e não atrapalham a versão anterior.
