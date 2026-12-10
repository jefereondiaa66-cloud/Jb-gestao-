# V227 · Setor do Barro: lançar carrada por carrada, outras despesas e as telas do diesel dentro do setor (09/12/2026)

Pedido do Jeferson: um lançamento padrão por carrada de barro (motorista com a sua caçamba), poder lançar tudo junto no fim, cada abastecimento
lançado sozinho e com ticket, quem lança é o responsável pelo setor, os módulos abrindo dentro do próprio Setor do Barro (a ligação de dados com o
Combustível continua), "outras despesas" lançadas dentro do setor e, nas escolhas de lançamento, só os veículos cadastrados no setor, com cadastro completo.

## O que mudou

- **Central de lançamentos** (aba nova, logo depois do Início): um lugar com todos os lançamentos do setor. Cada botão abre a tela dentro do Barro.
- **Lançar carrada**: escolhe a caçamba, o motorista, as toneladas e o valor vêm do cadastro do setor. "Quantas carradas" = 1 grava um lançamento e
  abre o ticket na hora; maior que 1 grava um lançamento por carrada (cada um com o seu ticket) e abre a lista de lançamentos.
  Cada carrada entra no estoque de barro, no custo e em Motoristas a pagar (terceirizado), como na Extração do dia.
  Motorista **por diária** não lança carrada solta: a diária seria contada em dobro. Para ele, use a Extração do dia.
- **Extração do dia** continua igual, para lançar tudo junto no fim do dia (e é onde entram máquinas e mão de obra).
- **Abastecer máquina**, **Receber diesel** e **Comprar diesel** abrem dentro do Barro (rotas `barroAbast`, `barroReb`, `barroCompra`). Os atalhos que
  apontavam para o Setor de Combustível são trocados no toque quando se está no Barro. O Combustível mantém as suas próprias telas. Cada abastecimento abre o ticket.
- **Outras despesas**: lança tipo, descrição e valor de uma despesa da extração (peças, frete, taxa…). Vira um lançamento com ticket e entra nos outros
  custos da extração. Não mexe no estoque de barro.
- **Caçambas**: cadastro completo (placa, tipo do veículo, marca, modelo, ano, de quem é, nome do dono, motorista padrão, capacidade em m³ e toneladas
  por carrada). O vínculo com veículo só lista os cadastrados para o Barro. Nas telas de lançamento só aparecem as caçambas e os motoristas do setor.
- **Aviso de duplicado**: a Extração do dia deixa de avisar "já existe lançamento no dia" quando os outros lançamentos do dia são carradas ou despesas
  lançadas uma a uma (vários no mesmo dia são o normal).
- **Toque perdido**: depois de digitar um campo, o primeiro toque em "Lançar" podia se perder porque o resumo era redesenhado e trocava o botão. O resumo
  agora só é redesenhado quando muda.

## Dados

Nada novo no banco. A carrada solta é um registro `barroExt` com `origem:'carrada'` (uma linha de carrada, sem máquinas, para não repetir mão de obra);
a despesa é um `barroExt` com `origem:'despesa'` e `soDespesa:true`. Os dois seguem o mesmo cálculo de custo, estoque e pagamento da Extração do dia.

## Onde está

`app/jb-gestao.html`: bloco "V227" (depois do `barroResp`), abas em `ABAS()`, permissões `barroCentral/barroCarrada/barroOutras`, `MODS.barroCac`.
Teste: `node scripts/testar-barro-lancamento-v227.mjs`.

## Como desfazer

- Só o ticket do abastecimento: `window.JB_SEM_COMP1 = true` (ou `localStorage.jb_sem_comp1 = '1'`), a mesma chave da V214.
- Os registros lançados são lançamentos comuns: podem ser editados ou excluídos como qualquer extração (com registro no histórico).
- Voltar a versão: republicar a V223 pelo JB CORE (`jb-core.md`).

## Pendência conhecida

"Nova máquina" (cadastro de máquina/veículo do diesel) ainda abre pela tela do Setor de Combustível, e as permissões das telas do diesel seguem as do Combustível.
