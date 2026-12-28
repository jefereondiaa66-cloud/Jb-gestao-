# V348: Despesas de entrega com a cara do Combustível e lançamento novo (28/12/2026)

Pedido do Jefferson: deixar o módulo com a cara do Setor de Combustível, pôr no lançamento o descarrego e as diárias do motorista, digitar o
nome do motorista (no padrão, sem lista) e lançar igual ao Novo abastecimento. Com foto: a janela do lançamento ficava presa no celular.

## O que mudou para quem usa

- **Visual:** saiu a moldura da Controladoria (V190). O módulo usa o cabeçalho, os cartões, os blocos e as linhas do Combustível; as telas ficam em
  botões abaixo do título. O painel ganhou *Lançar direto*, *Lançamentos do dia*, *Descarrego*, *Diárias* e *Por motorista*.
- **Lançamento** (`#/deDesp/novo`, `MODS.deDesp`): a janela padrão do sistema (rola, minimiza, guarda rascunho, avisa o que falta).
  - *Motorista* é digitado. Quem já existe aparece embaixo (motoristas das entregas, responsáveis dos caminhões de entrega, quem já abasteceu para a
    entrega, despesas de entrega e funcionários motoristas). O nome sai no padrão; nome novo entra no cadastro sozinho, sem acesso ao sistema.
  - *Descarrego*: valor e quem descarregou. *Diária*: quantas × valor. O valor vem da última diária dele, ou de Configurações › Regras.
  - *Já conferi* (só para quem confere aquele tipo) aprova ao salvar e segue para o Financeiro. *Salvar e lançar outra* mantém motorista, caminhão e viagem.
  - Avisa lançamento repetido, nome parecido e despesa igual que já esteja no Financeiro.
- O motivo da despesa sem viagem deixou de ser obrigatório **para o escritório** (a regra continua valendo no celular do motorista).
- O botão redondo do celular, dentro do módulo, abre a despesa de entrega. A Central de lançamentos do Combustível também tem o atalho.
- **Janelas pequenas** (`.fi-modal`, todos os setores): rolam por dentro quando passam da tela. No iPhone, data e hora não passam mais da borda.

## Dados

O registro continua o mesmo (`despEnt`, `tipo:'desp'`). Campos novos: `qtdDiarias`, `valorDiaria`, `descarregou`. Tipos novos: `descarrego` e `diaria`,
categoria **Fretes** (Despesas pagas gerais): na Controladoria entram em fretes, não em mão de obra da produção. Dá para trocar em Classificação financeira.
A diária nunca é reembolso: ou a empresa paga ao motorista, ou sai do adiantamento.

## O que ficou de fora

O motorista ainda não lança descarrego pelo celular: o servidor (`seg.desp_validar`) só aceita os tipos antigos, e mudar isso pede uma migração.
Até lá, descarrego e diária são lançados e corrigidos pelo escritório; no celular o motorista só vê.

## Testes

`node scripts/testar-entrega-lancamento-v348.mjs` (celular e computador), `node scripts/testar-despesas-entrega.mjs`. Para desfazer: reverter o commit.
