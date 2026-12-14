# V222 — Veículo do dono (SW4 e Hilux): Trabalho ou Passeio no abastecimento

Pedido do Jeferson (08/12/2026): tirar a SW4 e a Hilux de "Veículo de terceiro" e criar o cadastro
"Veículo do dono". Ao abastecer esses veículos, marcar se foi para **trabalho** (ex.: a Hilux foi buscar
produtos fora — entra no custo de produção) ou só para **passeio** (fica fora do custo).

## O que mudou no programa
- **Cadastro** (Combustível › Veículos e máquinas): campo novo "Veículo do dono" (Sim/Não), coluna e filtro na lista.
- **Abastecimento**: nova opção em "Abastecido em": **Veículo do dono**. Ela lista só os veículos marcados como do dono
  e pede "Foi para quê?" (Trabalho ou Passeio, obrigatório) e, se quiser, "O que foi fazer".
  "Máquina da fábrica" e "Veículo da empresa" não listam mais os veículos do dono.
- **DRE / Controladoria**: Trabalho entra em Combustível (custo de produção, mesmo custo por litro de sempre: média + custo de buscar).
  Passeio fica fora da DRE (aparece em "fora da DRE": passeio do dono). Óleo e graxa no trabalho vão para manutenção.
- **Bomba**: os dois continuam saindo do estoque e contando no totalizador.
- **Lançar vários / foto da bomba**: a linha de um veículo do dono mostra a escolha Trabalho ou Passeio e não salva sem ela.
- Lista de abastecimentos: etiqueta "dono · trabalho" ou "dono · passeio" e filtro "Trabalho ou passeio".

## Dados (feitos pela ponte do banco, com registro de auditoria)
- Locais "Toyota Hilux – Abner" e "Toyota SW4 – Abner": `veiculoDono = 'Sim'`.
- Cadastros de terceiro "Hilux Abner" e "Sw4": situação Inativo (somem das opções de novos lançamentos; nada foi apagado).
- Lançamentos antigos (como terceiro ou observação) **não foram alterados**.

## Como reverter
- Programa: reverter o commit da V222 (a nuvem e o Claude voltam à V220).
- Dados: `veiculoDono` pode ser tirado dos dois locais e a situação dos dois terceiros voltar para Ativo (`jbcore.aplicar`).

## Conferência
`node scripts/verificar.mjs` (grupo `veiculo-dono`) e `node scripts/testar-veiculo-dono.mjs` (navegador).
