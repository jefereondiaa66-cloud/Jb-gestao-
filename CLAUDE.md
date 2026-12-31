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
- **Hierarquia visual (pedido do dono, 29/12/2026): três níveis em toda tela, como na imagem "Com hierarquia" que ele aprovou.** Um botão
  principal grande (`.btn.pri` no `.acoes` do cabeçalho; só um por tela), um número principal grande (`.c2-kdest`, `.pri` ou o primeiro do
  painel), o dia a dia em tamanho médio e a consulta em linha simples. O bloco `v360-hierarquia` marca sozinho. Nenhum painel, botão, número ou
  texto pode sumir. **Não voltar ao desenho antigo** (a V366 fez isso por engano e ele reclamou). **É fixa
  (V374): toda atualização leva a hierarquia junto, não há chave para desligar, e o `verificar.mjs` barra a publicação que tirar.** Não vale no lançamento de venda.
  Mexeu em tela: `node scripts/testar-hierarquia.mjs`. Detalhes: `docs/hierarquia-v360.md`.
- **Modo escuro (V385, 30/12/2026):** cor fixa guardada em variável própria (`--minha-cor:#fff`) não escurece sozinha e deixa a tela metade branca.
  Use as variáveis do tema (`--branco`, `--tinta`, `--linha`...) ou ponha o par escuro no bloco `v385-escuro`. Mexeu em cor de janela:
  `node scripts/testar-escuro-v385.mjs`. Detalhes: `docs/escuro-v385.md`.
- **Compra por foto: basta a notinha (regra do dono, 31/12/2026).** O lançamento pela foto da nota não pede foto de produto, não pergunta sobre isso e
  não trava. Não trazer de volta. Detalhes: `docs/almox-consumo-direto-v384.md`.
- Repositório PÚBLICO: nunca colocar dados de pessoas, cópias do banco ou chaves secretas.
- Textos para o usuário em português do Brasil, linguagem simples.

## Outro programa: Gás Gestão (depósito de gás) — separado do JB

Pedidos sobre o Gás Gestão ("publique no Gás Gestão", "no gás", "no depósito") NÃO mexem em nada do JB.
Siga `.claude/agents/gas-core.md`. O código do Gás não entra neste repositório.
