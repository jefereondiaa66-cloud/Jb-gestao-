# JB Gestão Cerâmica · JB CORE

Sistema de gestão da Cerâmica Concretiza (DP, produção, vendas, compras,
almoxarifado, financeiro, fiscal). Um único programa roda em dois lugares
e os dois usam o MESMO banco central:

- Nuvem: https://jb-gestao-ceramica.netlify.app (login próprio, todos os funcionários)
- Claude: artifact "JB Gestão" (o dono, pelo conector Supabase)

Para qualquer operação de infraestrutura, publicação, sincronização ou
recuperação, siga `.claude/agents/jb-core.md` (JB CORE AGENT). Resumo:

- Fonte única do programa: `app/jb-gestao.html`. Não edite `dist/` nem `saida/` (são gerados).
- `nuvem/`: arquivos só da versão da nuvem (adaptador `jb-nuvem.js`, `admin.html` com o painel JB Core).
- `supabase/migrations/`: só acrescentar; toda migração com reversão descrita. Cópia (`select seg.fazer_copia()`) antes.
- Antes de commit: `node scripts/verificar.mjs`. Para gerar: `node scripts/construir.mjs`.
- **Autorização do dono (30/10/2026):** alterações de código pedidas por ele podem ir direto para a
  `main` (publicação automática na nuvem) e para o artifact do Claude, desde que `verificar.mjs`
  passe inteiro. Isso não vale para dados: apagar ou sobrescrever registros continua exigindo pedido explícito.
- Navegação: toda troca de tela passa pelo `JBNAV` (bloco `jb-navegacao`): use `JBNAV.ir('#/tela')`, `JBNAV.subst(...)` e
  `JBNAV.voltar()`; nunca `location.hash = ...`, `location.replace(...)` nem `history.back()` direto. Mexeu em telas ou botões
  de retorno: `node scripts/testar-navegacao.mjs`.
- **Tipografia padrão (regra do dono, 24/12/2026): toda atualização usa a Manrope.** Tela, janela, relatório, PDF ou página nova:
  `font-family:var(--jb-fonte)` (ou `inherit`), `JB_FONTE` em gráfico e canvas, pesos só 400, 500, 600 e 700; nunca escrever nome de letra
  no módulo. No PDF, `setFont('helvetica')` já entrega a Manrope. Texto não pode sair cortado no celular nem no computador.
  Exceções e detalhes: `docs/tipografia-v322.md`. O `verificar.mjs` (grupo `tipografia`) barra o que fugir disso.
- **Visual padrão (pedido do dono, 29/12/2026): vidro em camadas no programa inteiro.** Tela nova usa as classes que já existem
  (`.painel`/`.bloco` = placa, `.kpi` = cartão, `.filtros` = faixa, `.veu>.modal` e `.veu.jan>.gaveta` = janela) e já entra no visual.
  Classe própria com fundo branco: acrescente nas listas do bloco `v358-camadas`, que fica sempre por último no arquivo.
  Mexeu em aparência: `node scripts/testar-vidro-camadas.mjs`. Detalhes: `docs/vidro-camadas-v358.md`.
- **Hierarquia visual (pedido do dono, 29/12/2026): só o botão e o número principais ficam maiores; o resto da tela não muda.** Um botão
  principal (`.btn.pri` no `.acoes` do cabeçalho) e um número principal (`.c2-kdest`, `.pri` ou o primeiro do painel) por tela; o bloco
  `v360-hierarquia` marca sozinho. **É fixa (V374): toda atualização leva a hierarquia junto, não há chave para desligar, e o
  `verificar.mjs` barra a publicação que tirar.** Tela nova: use `.sec-cab>.acoes` e um painel de números que já existe, para ela marcar. Nunca simplificar cartão, ícone, lista ou filtro em nome da hierarquia. Não vale no lançamento de venda.
  Mexeu em tela: `node scripts/testar-hierarquia.mjs`. Detalhes: `docs/hierarquia-v360.md`.
- **Barra de baixo do celular (pedido do dono, 29/12/2026): o + mostra todos os lançamentos do setor.** Criou lançamento novo num setor:
  acrescente a linha dele em `LANCA`, no bloco `v370-barra-js`, com a mesma permissão do botão. Mexeu na barra, no cabeçalho do celular ou
  em Funções: `node scripts/testar-barra-celular-v370.mjs`. Detalhes: `docs/barra-celular-v370.md`.
- **Espaços padrão (pedido do dono, 29/12/2026): grade de 8 pontos no programa inteiro.** Espaço (`padding`, `margin`, `gap`) só em
  8, 16, 24, 32, 40, 48 (4 no detalhe miúdo); botão do alto com 40 ou 48 no computador e 48 ou 56 no celular. Escreveu medida fora disso:
  `node scripts/grade-8.mjs --aplicar` acerta sozinho; o `verificar.mjs` (grupo `espacos`) barra o que ficar de fora. Impressão, PDF,
  cupom e Word guardam a medida antiga. Teste: `node scripts/testar-grade-8.mjs`. Detalhes: `docs/grade-8-v362.md`.
- **Janela do dia (pedido do dono, 29/12/2026): todo número "de hoje" abre a mesma janela, em todos os setores menos o Setor Pessoal.** Use
  `JB_HOJE.tile` (cartão) ou `JB_HOJE.marca` (quadro) e as peças `linha`, `total` e `selo`; nunca desenhar outra. Mexeu nela:
  `node scripts/testar-janela-hoje-v367.mjs`. Detalhes: `docs/janela-hoje-padrao-v238.md`.
- **Lançamento padrão (pedido do dono, 29/12/2026): cartões empilhados no programa inteiro, menos no Setor Pessoal.** Lista nova de lançamentos: acrescente a tela
  em `FIXO` no bloco `v368-cartoes-js`; quadro novo: `JB_LP.quadro(...)`. Cadastro, saldo e relatório não usam. Cores sempre claras (pedido dele, V371):
  use `--k` do grupo e `--kf`, `--kq`, `--kl`, `--kt`, nunca cor cheia no fundo. Mexeu em lista: `node scripts/testar-lancamento-cartoes-v368.mjs`. Detalhes: `docs/lancamento-cartoes-v368.md`.
- Repositório PÚBLICO: nunca colocar dados de pessoas, cópias do banco ou chaves secretas.
- Textos para o usuário em português do Brasil, linguagem simples.

## Outro programa: Gás Gestão (depósito de gás) — separado do JB

Pedidos sobre o Gás Gestão ("publique no Gás Gestão", "no gás", "no depósito") NÃO mexem em nada do JB.
Siga `.claude/agents/gas-core.md`. O código do Gás não entra neste repositório.
