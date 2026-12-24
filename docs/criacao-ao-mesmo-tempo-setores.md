# Dois aparelhos criando o mesmo bloco ao mesmo tempo: todos os setores — jbcore 12 (23/12/2026)

Continuação de `docs/criacao-ao-mesmo-tempo-v308.md`. Aquela versão ligou a proteção só no Almoxarifado, a pedido do
dono. Esta liga nos outros setores.

Pedido do dono em 23/12/2026. Às 13:38 ficou combinada a ordem: publicar o Almoxarifado, conferir e **"só então
passo para os outros setores: primeiro confiro os testes deles e, estando tudo certo, ligo neles a mesma proteção
contra perda de lançamento"** (o passo 3). Às 14:14 ele autorizou: **"depois você pode fazer o 3"**.

## O problema, nos outros setores

Os lançamentos de um mês (ou de um dia) ficam guardados em **blocos**. Quando o bloco ainda não existe, o programa
cria gravando o documento inteiro com o primeiro lançamento. Se dois aparelhos criavam o **mesmo** bloco no **mesmo
instante**, até hoje, fora do Almoxarifado:

| Quem fazia a segunda criação | O que acontecia |
|---|---|
| Pelo Claude (administrador), na maioria dos setores | O bloco era trocado: **o lançamento do primeiro sumia, sem aviso**, e os dois aparelhos mostravam "salvo". |
| Pelo Claude, no ponto e nas refeições | O banco recusava ("marcação de ponto já registrada…", "Lançamento de refeição não se apaga…"). O primeiro ficava; o segundo ficava com erro no aparelho. |
| Pela nuvem, administrador ou quem pode excluir | O bloco era trocado: o lançamento do primeiro sumia, sem aviso. |
| Pela nuvem, quem só pode criar | O banco recusava ("sem permissão para excluir em …"). O primeiro ficava; o segundo recebia o erro. |

O roteiro novo `scripts/testar-criacao-junta-setores.mjs` mostra isso com o programa de verdade: com o banco de
antes (`JB_BANCO_DE_ANTES=1`), em cada setor sobra 1 lançamento de 2 e os dois aparelhos respondem "ok".

**Nenhum lançamento se perdeu assim até hoje** (ver "O problema" no documento da V308: 2.341 alterações em blocos
conferidas no histórico do banco). As notas fiscais, que não entraram naquela conta, foram conferidas agora: 7
alterações desde 06/12/2026, nenhuma nota sumiu.

## O que mudou

### No banco (migração `20261223200000_jbcore_12_juntar_em_todos_os_setores.sql`)

Só a função `seg.em_blocos`, que `jbcore.aplicar` (Claude) e `public.jb_gravar` (nuvem) consultam para saber onde
a regra da jbcore 10 vale. Ela passa a responder "sim" para **27 coleções**:

- as 25 que o cadastro do banco (`seg.colecoes`) marca como agrupadas: `adicionais`, `alimentacao`, `alm`, `almoco`,
  `barro`, `compras`, `consumos`, `despEnt`, `despesas`, `diarias`, `diario`, `estoqueMov`, `fin`, `horasExtras`,
  `jorAjustes`, `jorDescontos`, `log`, `pal`, `pontoEventos`, `pontoMarcacoes`, `prodFab`, `prodGrade`, `producao`,
  `vales`, `vendas`;
- a trilha `ccAuditoria`;
- as notas fiscais (`nfe`). **Achado desta conferência:** o programa guarda as notas em blocos (hoje são 4 blocos,
  com 5 notas), mas o cadastro do banco não marca `nfe` como agrupada. Sem entrar na lista, as notas ficariam sem a
  proteção, e nelas o risco era maior: como o banco trata o bloco de notas como um documento só, qualquer mudança
  nele conta como "editar"; então, pela nuvem, bastava poder **editar** o Fiscal para a segunda criação trocar o
  bloco (nas agrupadas é preciso poder excluir).
  A marca do cadastro **não foi mexida**: ela muda como a permissão é conferida para quem não é administrador, e
  isso é decisão do dono. Efeito dela hoje: nas notas fiscais o banco não separa criar, editar e excluir dentro do
  bloco. Em 23/12/2026 há 1 usuário (não administrador) que pode editar e não pode excluir no Fiscal; para ele o
  banco não barra tirar uma nota de um bloco.

A regra é a mesma da jbcore 10 e não mudou: junta só quando **quem grava não conhecia o bloco** (pelo Claude,
`versao_base = 0`; pela nuvem, o documento que chegou não tem nenhum lançamento em comum com o do banco). Quem grava
conhecendo o bloco continua trocando o documento, como sempre. Nenhum dado é tocado pela migração.

### O que cada setor ganha

- **Ninguém mais perde lançamento** nesse caso: ficam os dois.
- **Ponto e refeições:** o segundo aparelho deixa de receber erro. A marcação que já estava não muda (nem o número
  de sequência dela nem o elo da cadeia) e a nova recebe o número seguinte.
- **Vendas e títulos do Financeiro:** se os dois aparelhos escolheram o mesmo número, o banco já trocava o número do
  segundo pelo próximo livre; isso continua valendo com os dois lançamentos no bloco (conferido: 999999901 e
  999999902).
- **Quem só pode criar:** a segunda criação é aceita (ela só cria). Tirar um lançamento que já está no bloco
  continua recusado para quem não pode excluir.
- **Importar dados (painel JB Core da nuvem):** grava documento por documento pelo mesmo caminho. Pela regra, um
  bloco do arquivo que não tem nenhum lançamento em comum com o do banco passa a ser juntado ao que existe, em vez de
  trocar; com pelo menos um em comum, troca, como antes. (Consequência da regra; a tela de importar não foi testada.)

### No programa

Nada. A ponte do Claude (versão 6, V312) e o adaptador da nuvem (V308) já releem o documento quando a criação cai
em cima de um bloco que existia, em qualquer coleção; a tela mostra o lançamento do outro aparelho na hora.

### Nos testes

- `scripts/lib/servidor-falso.mjs`: o banco simulado passa a ter a regra nas mesmas 27 coleções.
  `opcoes.emBlocos = ['alm']` devolve o banco da jbcore 11; `[]`, o de antes da 10.
- `scripts/verificar.mjs`: os dois aparelhos criando o mesmo bloco em cada uma das 27 coleções; o banco da jbcore 11
  perdendo um lançamento fora do Almoxarifado; quem conhece o bloco continua trocando, em qualquer setor; coleção
  comum nunca junta; as três migrações.
- `scripts/testar-criacao-junta-setores.mjs` (novo): programa de verdade, dois aparelhos, as 26 coleções em blocos
  que o programa conhece. Reprova se o programa tiver uma coleção em blocos fora da lista do banco (foi assim que a
  `nfe` apareceu).

## Como foi testado

Os roteiros abrem o programa já montado (`saida/claude.html`); o programa foi montado na hora, em cada rodada.

1. **`node scripts/verificar.mjs`: 214 de 214**, sobre a main de 24/12/2026 (V323) com estas mudanças.
2. **Programa de verdade, dois aparelhos, as 26 coleções em blocos** (`testar-criacao-junta-setores.mjs`): 30 de 30,
   em 6 rodadas seguidas sobre a V325 (antes, em 4 sobre a V323). Com o banco da jbcore 11 (`JB_BANCO_DE_ANTES=1`)
   reprova: em 25 coleções sobra 1 lançamento de 2 (no Almoxarifado ficam os 2).
3. **Todos os roteiros, com a regra ligada em tudo no banco simulado**, em 24/12/2026, sobre a V323 (programa
   `9aa3c12547c4`): 142 roteiros, **139 passaram**. Os 3 que não passaram:
   - `testar-criacao-junta-setores`: defeitos do próprio roteiro novo, não do programa. (a) O prazo de 5 s da barreira
     de um bloco marcava "liberado por tempo" no bloco seguinte. (b) Visto depois, sobre a V325: o roteiro olhava a
     fila de gravações do aparelho num instante só e uma vez pegou uma gravação do próprio programa ainda a caminho.
     Nos dois casos os dois lançamentos tinham ficado no banco, em todas as coleções. Corrigidos (cada bloco tem a sua
     barreira; o roteiro espera a fila esvaziar, até 4 s); o resultado depois disso é o do item 2.
   - `testar-diesel-barro` (2 conferências: depois de receber diesel, o indicador do Combustível mostra 0 L no lugar
     de 3.000 L). **Falha igual na main sem estas mudanças** (banco simulado com a regra só no Almoxarifado), então
     não vem deste passo. Tinha passado em 23/12 sobre a V312. Causa não investigada (é do Setor de Combustível).
   - `testar-veiculo-dono` (1 conferência: a lista de "Máquina da fábrica" vem vazia). **Falha igual na main sem estas
     mudanças** e, rodando versões antigas, falha desde a V246 (10/12/2026). É antigo; causa não investigada.
   Em 23/12, antes de o dono mandar parar, a mesma rodada tinha 82 de 137 roteiros passados (46 sobre a V312 e 36
   sobre a V313) e nenhum com falha.
4. **Ensaios no banco de verdade**, cada um numa transação desfeita no fim (conferido depois: nenhum documento,
   operação, sessão ou linha de auditoria de ensaio ficou; a sequência do ponto continuou em 24):
   - 23/12, com a função candidata ligada só dentro da transação: as 27 coleções, pelo Claude e pela nuvem, como
     administrador. Em todas ficaram os 2 lançamentos, o primeiro intacto. `fin` e `vendas`: os dois chegaram com o
     número 999999901 e o banco deu 999999902 ao segundo. `pontoMarcacoes`: a nova marcação recebeu o número
     seguinte da sequência.
   - 23/12, pela nuvem, com quem só pode criar (existe usuário assim em vendas, compras, paletes e produção): antes,
     a segunda criação era recusada ("sem permissão para excluir"); com a regra é aceita e ficam 2 de 2; mandar o
     bloco sem um lançamento que já estava continua recusado.
   - 23/12, notas fiscais, pela nuvem, com usuário do Fiscal que edita e não exclui: antes, a segunda criação era
     aceita e sobrava 1 de 2; com a regra, 2 de 2.
   - 23/12, refeições: antes recusava (JB409); com a regra, 2 de 2, e tirar um lançamento continua recusado.
   - 24/12, **depois de aplicar, com a função de verdade**: `despesas`, `diario`, `fin`, `vendas`, `nfe`, `almoco`,
     `ccAuditoria` e `pontoMarcacoes`, pelos dois caminhos: 2 de 2 em todas. Quem conhece a versão continua trocando
     o bloco (`despesas` e `nfe`: ficou 1). Coleção comum (`locais`) continua trocando, sem juntar.

5. Enquanto a rodada corria, outra conversa publicou a V324 e a V325 (Combustível). Sobre a V325, com estas
   mudanças: `verificar.mjs` 214 de 214 e o roteiro dos dois aparelhos (item 2). Dos dois roteiros do Combustível
   que tinham falhado na V323, rodados de novo sobre a V325: `testar-diesel-barro` voltou a passar (184 de 184) e
   `testar-veiculo-dono` continua com a mesma conferência falhando. Os outros roteiros não foram repetidos sobre a V325.

**Não foi testado:** a tela de importar dados do painel JB Core; quem só pode criar nos módulos em que hoje não há
usuário assim (barro, cozinha, pessoal, financeiro e folha); dois aparelhos físicos ao mesmo tempo na produção (o
caso foi reproduzido com o programa de verdade no banco simulado e com transações no banco de verdade).

## O que continua como era (limites conhecidos)

- Duas pessoas alterando o **mesmo** lançamento: vale a última que salvou. Duas saídas do mesmo produto no mesmo
  instante podem deixar o saldo negativo. Mexem em regra de gravação; só com pedido do dono.
- A regra olha o bloco inteiro: se o segundo aparelho mandar um lançamento com o **mesmo código** de um que já está
  lá, vale o que chegou (é o mesmo lançamento gravado de novo).
- `nfe` continua fora das "agrupadas" no cadastro do banco (ver o achado acima).

## Como desfazer

É só uma função; desfazer não mexe em nenhum lançamento.

- Voltar para "só o Almoxarifado": aplicar `20261223200000_jbcore_12_juntar_em_todos_os_setores.down.sql`.
- Desligar a regra de vez: a reversão da jbcore 10 (`20261223150000_jbcore_10_criacao_ao_mesmo_tempo.down.sql`).
- Nos testes: `criarServidorFalso({ emBlocos: ['alm'] })` é o banco da jbcore 11.

## Cópia de segurança e aplicação

- Cópia nº 178, de 24/12/2026 às 08:07:48, com 1.080 registros, conferida em `seg.copias` antes de aplicar.
- Migração aplicada em 24/12/2026 às 08:11 (no banco: `20261224111106 jbcore_12_juntar_em_todos_os_setores`).
- Conferido no banco: o texto da função é o do arquivo (md5 do corpo `991a64ea99d85c5f733396cb1fdca884`), ela só
  pode ser executada pelo dono do banco (as duas funções de gravação a chamam por dentro), está ligada nas 27
  coleções e desligada nas comuns. `jbcore.aplicar`, `public.jb_gravar` e `seg.juntar_criacao` não mudaram.
- O programa não mudou: nada foi publicado na nuvem nem no Claude por causa deste passo.
