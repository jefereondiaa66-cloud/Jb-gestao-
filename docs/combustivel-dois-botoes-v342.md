# V342: dois botões de combustível para o Barro e a Fábrica (26/12/2026)

Pedido do dono: "Novo abastecimento", "Nova compra" e "Lançar consumo" de combustível do barro confundiam, porque o diesel do barro e o da
fábrica saem do mesmo tanque (estoque central, V235). Desenho aprovado por ele no mesmo dia.

## O problema

- "Novo abastecimento de combustível do barro" era a **chegada** do diesel; o botão vermelho "Novo abastecimento" é a **saída**.
- O consumo do barro tinha dois caminhos: "Lançar consumo" (histórico do diesel do barro) e "Novo abastecimento" com o veículo do barro.
  Cada indicador lia só um deles, e o S10 do barro lançado pelo botão vermelho aparecia como Fábrica.

## Caminhos avaliados

1. **Um lançamento só, que pergunta para onde foi (escolhido).** Usa o abastecimento que já existia, com custo médio e autorização de saldo.
2. Só trocar os nomes: continuariam os dois caminhos e as duas somas.
3. Dois tanques separados: não é como a fábrica funciona.

## Como ficou

- **Novo abastecimento** começa por "Para onde foi?" em botões (Barro, Fábrica, Entrega e empresa, Dono, Terceiro, Fornecedor de lenha).
  Os valores gravados em `abastecidoEm` são os mesmos de antes. O custo é o custo médio do estoque central, sem digitar preço.
- **Nova compra** pergunta "Para quem é?" e "já chegou?". Barro leva o que foi digitado para a compra do barro (orçamento continua lá).
- **Ainda não chegou:** na Fábrica a compra leva `aChegar:true` (conta a pagar lançada, sem estoque nem custo médio); no Barro fica como "Comprado".
  O quadro **A chegar** no início do setor tem "Registrar chegada". Na Fábrica entra tudo de uma vez (`chegadaData`, `chegadaHora`); no Barro aceita partes.
- **Setor do Barro:** os mesmos dois botões, já marcados em Barro; ao fechar, volta para o Barro.
- **Soma do barro** (`resumoAbast`, `abastTodos`, `resumoDslC`): lê os dois históricos. Só leitura; dezembro fica certo sem mexer em lançamento.
- **DRE:** o abastecimento novo do barro leva `custoExtracao` e fica no custo da extração, fora da DRE, como já era no "Lançar consumo" do Barro
  (regra de 09/12). Os lançados antes pelo botão vermelho continuam na linha Combustível, como foram gravados.
- **Compra do barro** continua fora do Financeiro e da DRE (V233).
- Quem não lança no Setor de Combustível, ou base sem o item do diesel, continua com o formulário antigo do Barro (`unicoAb`).

"Reabastecimento do barro" passou a se chamar "Chegada de diesel do barro".

Teste: `node scripts/testar-combustivel-dois-botoes-v342.mjs`. Sem migração. Para desfazer: reverter o commit (as compras com `aChegar` abertas
precisam ter a chegada registrada antes).
