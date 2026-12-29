# V360 · Hierarquia visual no programa inteiro (29/12/2026)

Pedido do dono: ver primeiro o que é mais importante em cada tela. Ele viu a explicação e a prévia (Combustível, no celular e no
computador) e mandou lançar em todas as telas.


## V375 (29/12/2026): este é o desenho que vale
O dono mandou a imagem do "antes e depois" e escreveu: "tava assim, o antes e o depois. Não tá mais o depois". O desenho aprovado é o
**"Com hierarquia"** dessa imagem: três níveis em toda tela. A V366 tinha voltado as telas ao desenho antigo e só aumentado o botão, por engano
de entendimento do pedido "todos os painéis que estavam como antigamente, mas só com essa mudança", que queria dizer: nenhum painel pode sumir,
e todos com este desenho. **Não voltar ao desenho antigo nem simplificar esta hierarquia sem pedido claro dele.**

O que a V375 acrescentou para ficar igual à imagem:
- mês curto ("nov/2026") na linha da saudação, no celular e no computador; tocar nele abre o calendário;
- cartões de número sem ícone na frente e título "Indicadores principais" sem ícone (a Lenha mantém as cores e os ícones dela);
- estoque com mais de um produto: dois números grandes lado a lado, com a unidade pequena e o nome "Diesel S10" embaixo; depois de um fio, o
  produto zerado de um lado e o alerta do outro.

Da V372 ficou: os ajustes antigos de tamanho (V178 e V298) não encolhem mais o número principal em dia com movimento.
O detalhe de cada linha de consulta (por exemplo "7 abastecimentos") continua aparecendo pequeno, embaixo do nome: a imagem não mostrava, mas
nada pode sumir.

## Os três níveis
1. **Mais importante:** um botão principal e um número principal, bem maiores.
2. **Dia a dia:** os outros botões do alto e os números do mês, em tamanho médio, sem sombra forte.
3. **Consulta:** o que é de hoje, média, o que repete outro número ou quase não muda vira linha simples (nome de um lado, valor do outro).

## Como funciona
- Bloco `v360-hierarquia` (estilo) e `v360-hierarquia-js`, logo antes do `v358-camadas`, que continua sendo o último.
- Depois de cada desenho, `JB_HIERARQUIA.marcar()` põe classes `hv-*`: `hv-p` botão principal, `hv-r` botão repetido em contorno,
  `hv-1` cartão principal, `hv-3` linha de consulta, `hv-g` grade refeita. Vale sozinho para tela nova que use `.sec-cab > .acoes`,
  `.btn.pri` e um dos painéis de números (`.hero`, `.resumo`, `.kpis`, `.v265-kpis`, `.vdp-fks*`…).
- **Botão principal:** o último `.btn.pri` do alto da tela. Exportar, imprimir e voltar nunca são o principal.
- **Número principal:** o que já era o destaque; em Vendas e Compras, o total em dinheiro; no Resumo financeiro do dia, o resultado.
- **Botão vermelho repetido em lista** (Pagar, Enfornar, Entrar no setor) fica em contorno. Em Setores, só o do último acesso é cheio.
- Início dos setores: o mês foi para a linha da saudação; Lançar perda e Relatório diário ficam junto dos outros botões do Combustível.

## Decisões
- **Nada some e nenhuma conta muda.** O teste compara cada tela com a hierarquia desligada e ligada: mesmos botões, textos e números.
- **Cor:** só o botão principal fica em vermelho cheio; o cartão principal passou a branco. A Lenha mantém as cores por função (V335):
  "Chegou lenha" continua verde e só ficou maior.
- **Lançamento de venda (`#/venda`) não muda** (pedido dele em 09/12/2026).
- Diesel S10 (estoque central) continua visível, como linha, com o detalhe Barro/Fábrica, em vez de ficar escondido atrás de um toque.
- Almoxarifado: o mês fica onde estava, porque a tela já tem ordem própria (V303).
- Janelas de lançamento: título maior e campo obrigatório mais forte que o opcional.
- Celular: o mês mostra o nome por extenso e abre tocando nele; antes, no Barro e em outras telas, ficava escondido atrás do botão de filtro.
- Páginas de fora (motorista, funcionário, JB Ponto, administração): trecho `V360 … fim V360`.

## Corrigido junto
- Tarja escura atrás do texto pequeno nos cartões vermelhos.
- "Lançamentos do setor": o acerto de maiúsculas dos nomes (V343) parava na segunda coluna, porque recebia o número da coluna no lugar
  da função.

## V361 (29/12/2026, no mesmo dia)
- Produção no celular: "Lançar" ficava pequeno, porque o grupo de dentro guardava a marca de antes de os botões se juntarem.
- A cor antiga do botão sumia aos poucos na abertura da tela; agora a tela já abre na cor certa.

## É fixa (V374, 29/12/2026)
Pedido do dono: "ela tem que ser fixa, toda atualização ela tem que se atualizar". Não há chave para desligar; o que a chave antiga guardou no
banco (`config/aparencia` → `hierarquia`) ou no aparelho (`jb_hierarquia`) não vale mais. A classe `sem-hier` só existe para o teste comparar
com o desenho de antes. O `verificar.mjs` barra a publicação sem o bloco, com chave nova ou com outro bloco mexendo nas classes `hv-*`.

## Conferência
- `scripts/testar-hierarquia.mjs`: 43 telas no computador e no celular; `TODAS=1` confere todas (325).
- `verificar.mjs`, grupo `vidro`.

## Reverter
Voltar o commit. Nenhum dado, cálculo, permissão ou navegação mudou.
