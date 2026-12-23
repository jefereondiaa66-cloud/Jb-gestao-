# V312 · Acertos no Almoxarifado e roteiros de teste que tinham ficado para trás (23/12/2026)

Pedido do dono em 23/12/2026: "você encontrou alguns erros, coisas antigas, não vieram na mudança de hoje: corrija"
e "me diga se o Almoxarifado está funcionando 100%, sem erro".

## 1. O que era defeito do programa (corrigido)

### Ficha da entrada: a aba voltava sozinha para a Conferência
Na ficha da entrada (V291) a aba escolhida (Leitura por IA, Controle antigo, Histórico) não ficava guardada. Quando a
tela se redesenhava sozinha (chegou um dado de outro aparelho), a ficha voltava para a Conferência no meio da leitura.

- Agora a aba fica guardada enquanto a tela é a ficha da **mesma** entrada (`EN_ABA`, em `detalheE`).
- Sair da ficha ou abrir outra entrada começa de novo na Conferência, como a V291 definiu.
- Teste: `scripts/testar-almox-entradas-v263.mjs` (redesenha a tela duas vezes e a aba continua; outra entrada abre na
  Conferência). No programa de antes esse teste falha.

### Listas do Almoxarifado no celular: vírgula solta
Na lista empilhada (celular, ou lista estreita no computador), a primeira linha de detalhe junta a categoria com o
resumo da linha (", Saldo 7 kg, Mínimo 15"). Quando a categoria tinha o grupo embaixo, o resumo caía em outra linha e
começava com uma vírgula solta. E o "sem histórico suficiente" quebrava em duas linhas ao lado do rótulo.

- Agora: "Cozinha · Mantimentos, Saldo 7 kg, Mínimo 15", e o rótulo do consumo numa linha só.
- Bloco de estilo `alm-lista-celular-v312`: só nas telas do Almoxarifado (`alm-ui`), só na lista empilhada, com ou sem
  a chave Vidro claro. Nenhum dado, coluna ou botão muda. Na lista em colunas (computador) nada muda.
- Teste novo: `scripts/testar-almox-lista-celular-v312.mjs` (27 conferências; no programa de antes ele falha).

### Sincronização do Claude (ponte 6)
A V308 fazia a ponte reler o documento quando a criação "às cegas" caía em cima de um documento que já existia. Essa
releitura redesenhava a tela mesmo quando o banco devolvia o mesmo documento. Agora só redesenha se o banco tiver algo
diferente (no Almoxarifado, o lançamento do outro aparelho). Fora do Almoxarifado, onde o banco não junta, nada é
redesenhado a mais. Teste em `scripts/verificar.mjs` (grupo `ponte`, "V312").

## 2. O que era o roteiro de teste que tinha ficado para trás (o programa estava certo)

Em todos estes o programa foi conferido antes de mexer no roteiro, e nenhum teste foi desligado.

| Roteiro | Por que falhava | O que foi feito |
|---|---|---|
| `testar-almox-relatorios-v263` | A janela de datas era contada do dia 1º do mês e o saldo inicial de exemplo, de hoje. Do dia 22 em diante o exemplo ficava fora da janela. | Janela contada a partir de hoje. |
| `testar-vidro-claro` | O desenho do Setor Pessoal guarda botões nos menus "Exportar", "Mais" e "Telas de…"; no Início do Almoxarifado os atalhos repetidos saíram (as telas estão na faixa do alto). | O roteiro abre cada menu e exige o botão de antes lá dentro; aceita o link visível de mesmo nome. Continua falhando se um botão sumir de verdade. |
| `testar-lenha-continuo`, `testar-fornos-saldo` | A V265 passou a exigir o responsável na enforna e na desenforna; a lista de desenfornas abre no mês atual e o exemplo é de out./nov. | O exemplo informa o responsável; o roteiro tira o filtro de período antes de olhar. |
| `testar-controle-grade` | A V283 reorganizou os módulos da Produção pela planilha diária e acrescentou Embarque e Contagem de paletes. | Ordem esperada atualizada para a da V283. |
| `testar-estoque-integrado`, `testar-estoque-busca` | O Estoque do Combustível foi reorganizado em 06/12/2026 (abas e cartões no lugar da tabela); a V226 exige a foto do produto no Almoxarifado. | Seletores do cartão e das abas; o produto de exemplo já nasce com a foto. As mesmas informações são conferidas. |
| `testar-lancamento-janela-v218` | A V245 (janelas compactas do Setor Pessoal) guarda campos em "Mais campos", mostra a Nova admissão em 4 passos e troca escolhas curtas por uma fileira de botões. | O roteiro abre o "Mais campos", confere passo a passo e exige um botão para cada opção; confere que o botão grava no campo de sempre. |

Roteiros que não rodavam aqui por falta de biblioteca (instaladas só para o teste, sem entrar no repositório):
`testar-despesas-entrega`, `testar-portal-funcionario`, `testar-ponto-app`, `testar-ponto-facial`,
`testar-ponto-sem-internet` e `testar-cadastro-facial`. Todos passaram, numa montagem do programa anterior à ponte 6.
O do cadastro facial tem uma conferência de voz sensível ao tempo ("a voz orientou uma vez só"): falhou na primeira
de três rodadas e passou nas outras duas; no programa da V307 passou nas duas rodadas feitas. Não foi achada causa;
fica anotado para olhar no Setor Pessoal.

## 3. O que continua como era (conhecido)

- Duas pessoas dando saída do mesmo produto no mesmo instante podem deixar o saldo negativo (cada tela confere só o
  que ela vê). Duas pessoas editando o mesmo cadastro: vale a última que salvou. Mexe em regra de gravação; só com
  pedido do dono.

## 4. Como foi testado

Os roteiros abrem o programa já montado (`saida/claude.html`). Uma primeira rodada de 41 roteiros usou, por engano,
uma montagem feita antes da ponte 6: ela **não** vale como teste desta versão e foi refeita.

1. `node scripts/verificar.mjs`: 209 de 209 (no pacote da nuvem, as que não dependem de `docs/` e `supabase/`).
2. Programa com estes acertos por cima da V310 da Lenha, montado na hora: **44 roteiros, todos passaram**. São os 27 do
   Almoxarifado (com o de dois aparelhos, 135 de 135), os 3 do Vidro claro do Almoxarifado, almoço, navegação nos três
   ambientes, navegador, os 4 da Lenha e os roteiros acertados na tabela acima.
3. Enquanto essa rodada corria, outras duas conversas publicaram a V311 (JB Ponto e Lenha). Com elas por baixo, e o
   programa montado de novo, rodaram **12 roteiros, todos passaram**: os 3 destes acertos (ficha da entrada, lista no
   celular, dois aparelhos), relatórios, saídas, histórico e Vidro claro do Almoxarifado, navegador, 3 da Lenha e o
   cadastro de rosto do JB Ponto. A rodada completa sobre esta versão é a do passo seguinte (os outros setores).

## 5. Como desfazer

Tudo é código (nenhuma mudança no banco nesta versão): desfazer o commit da V312 devolve a ficha, as listas e a ponte
como estavam na V308.
