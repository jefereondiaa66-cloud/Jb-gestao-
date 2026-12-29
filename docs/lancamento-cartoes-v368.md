# V368 · O lançamento padrão: cartões empilhados (29/12/2026)

Pedido do dono: um lançamento padrão, profissional, para o sistema todo, menos o Setor Pessoal. Ele viu cinco modelos, escolheu o dos cartões
empilhados, pediu para melhorar, viu as imagens de cada setor e mandou publicar "do jeito que tá", com as cores fortes, para ver no programa e decidir
depois se muda.

## Como é
- **Cartão:** ícone, nome, tipo, detalhe, valor, quantidade e hora sempre no mesmo lugar. A cor diz o grupo.
- **Celular:** tocar abre a ficha embaixo do cartão, um de cada vez, com Ver, Imprimir, Enviar, Editar e Mais. Tocar de novo fecha.
- **Computador:** no quadro do setor, a pilha fica à esquerda e a ficha do escolhido ao lado. Nas listas, todas as colunas continuam e a linha
  ganha o quadro da cor na frente.

| Classe | Cor | O que é |
|---|---|---|
| `jlp-entr` | verde | entrou: compra, entrada, venda, desenforna |
| `jlp-fabr` | azul | uso e saída: abastecimento, requisição, maromba |
| `jlp-lenh` | laranja | lenha, forno, extração de barro |
| `jlp-comb` | vermelho | combustível de fora, saída do caixa |
| `jlp-perd` | vermelho, com o sinal de aviso | perda, quebra, parada, nota cancelada |
| `jlp-viag` | verde-água | viagem, secador, pessoal no Financeiro |
| `jlp-ofic` | cinza | oficina, manutenção, acerto, orçamento |
| `jlp-outr` | roxo | pagamento e o que não tem grupo |

**V371 · cores claras.** A primeira versão no ar tinha o cartão em cor cheia, com texto branco. O dono viu no programa e pediu as claras ("tipo um
branco, um verdezinho, igual às cores de antigamente"). Hoje o fundo é quase branco com um toque da cor do grupo, o texto é escuro e a cor aparece no
ícone e no tipo: são as mesmas cores das linhas da V341. Tudo sai de `--k` (a cor do grupo, na primeira linha do estilo `v368-cartoes`): `--kf` é o
fundo, `--kq` o quadro do ícone e o cartão aberto, `--kl` o contorno e `--kt` o texto colorido. No escuro, `--k` tem um tom próprio.

## Onde vale
- Quadro "Lançamentos do setor": Produção, Vendas, Lenha, Almoxarifado, Combustível e Barro.
- Lançamentos do dia: Despesa com combustível e Despesas de entrega.
- Listas (tabelas `table.lc`): as telas de `MOVS`, `FIXO`, `CONTAS`, `CAIXA` e `VARIA` no bloco `v368-cartoes-js`.
- Boletos e contas a pagar (`.bol-card`) e os quadros "Últimos lançamentos" dos painéis.
- Os outros quadrinhos de lançamentos dos painéis (V373): Últimas compras, vendas, pedidos, entradas, requisições, movimentações, abastecimentos, consumos e notas, Pedidos em aberto, Enforna e desenforna de hoje, Produção e Paradas de hoje, Saídas de hoje, Despesa com combustível, Combustível do barro e Histórico de movimentações do tijolo pronto. A lista de títulos fica em `QUADRINHO` e a cor em `corQuadrinho`: a mesma que o lançamento tem na lista dele. Contas em aberto, saldos, "mais vendidos" e comparações não usam.

Ficam como estavam, de propósito: Setor Pessoal, cadastros, saldos de estoque, relatórios, auditoria, contas por fornecedor (são resumo) e a janela
do dia (V367, com desenho próprio aprovado pelo dono).

## Lista nova
Acrescente a tela em `FIXO` (`tela:['grupo','ícone','Nome do lançamento']`). Quadro novo: `JB_LP.quadro(linhas, todas, {set, podeIr})`.

## Garantias
- A tela se redesenha sozinha quando chega lançamento de outra pessoa: a ficha que estava aberta continua aberta (V371).
- Só aparência: nada é gravado, somado, escondido ou apagado. As células continuam na linha; no celular o cartão é escrito a partir delas.
- As linhas da Lenha (V339) e do Almoxarifado (alm11, V306/V307) continuam no código e voltam quando a chave é desligada.
- **Chave do dono:** Configurações › Aparência › "Lançamentos em cartões" (`config/aparencia` → `cartoes: false`; classe `sem-jlp`). Desligada, volta
  tudo como era, para todos. É essa a reversão.

## Teste
`node scripts/construir.mjs && node scripts/testar-lancamento-cartoes-v368.mjs`. Compara as listas com e sem os cartões, mede 27 telas em cinco
larguras, abre fichas, menus e comprovantes, e confere que nada é gravado.
