# V360 · Hierarquia visual no programa inteiro (29/12/2026)

Pedido do dono: ver primeiro o que é mais importante em cada tela. Ele viu a explicação e a prévia (Combustível, no celular e no
computador) e mandou lançar em todas as telas.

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

## Ligar e desligar
Configurações › Aparência › **Hierarquia visual** (só o dono vê). Grava `config/aparencia` → `hierarquia:false` e vale para todos na hora.

## Conferência
- `scripts/testar-hierarquia.mjs`: 43 telas no computador e no celular; `TODAS=1` confere todas (325).
- `verificar.mjs`, grupo `vidro`.

## Reverter
Desmarcar a chave, ou voltar o commit da V360. Nenhum dado, cálculo, permissão ou navegação mudou.
