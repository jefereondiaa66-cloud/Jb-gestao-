# Dois aparelhos criando o mesmo bloco do mês ao mesmo tempo — V308 (23/12/2026)

> **Atualização de 24/12/2026:** a pedido do dono, a mesma proteção foi ligada em todos os setores (jbcore 12).
> Ver `docs/criacao-ao-mesmo-tempo-setores.md`. O que este documento diz sobre "só no Almoxarifado" vale até essa data.

Pedido do dono em 23/12/2026: corrigir, na função de gravação do banco, o risco de um lançamento sumir,
com cópia de segurança antes ("Sim, faça isso"). No mesmo dia, às 13:35: **"só quero do setor do
almoxarifado no momento. Não dos outros setores."** Por isso a regra nova está ligada **só no Almoxarifado**;
os outros setores gravam exatamente como antes. A ordem combinada: publicar o Almoxarifado, conferir, e só
depois passar para os outros setores.

## O problema

Os lançamentos de um mês ficam guardados em **blocos**: um documento com um mapa `items` (na trilha de
auditoria, `itens`), dividido em partes (`2026-12-s5`, por exemplo). Quando o bloco **ainda não existe**, o
programa cria gravando o documento inteiro com o primeiro lançamento.

Se dois aparelhos criavam o **mesmo** bloco no **mesmo instante** (o primeiro lançamento do mês, ou o
primeiro daquela parte do mês), a segunda gravação trocava o documento inteiro: o lançamento do primeiro
aparelho sumia do banco **sem aviso**, e os dois aparelhos mostravam "salvo".

- Achado no teste de dois aparelhos (`scripts/testar-almox-regressao-v263.mjs`, que falhava de vez em
  quando, 3 vezes em 25): as duas saídas eram aceitas e só uma ficava no banco.
- **Nenhum lançamento se perdeu assim até hoje.** O histórico de alterações do banco (`seg.auditoria`, que
  guarda o antes e o depois de cada gravação da nuvem e do Claude) tem 2.341 alterações em blocos desde
  30/10/2026; em nenhuma delas um lançamento que estava no bloco deixou de estar depois da gravação
  (conferido em 23/12/2026). O registro das gravações do Claude (`jbcore.operacoes`) diz o mesmo. As
  coleções `log` e `ccAuditoria` não entram nesse histórico (são elas mesmas registros de histórico).
- Na nuvem, quem não tem permissão de excluir já recebia "sem permissão para excluir" em vez de perder o
  lançamento do outro. Quem é administrador (ou tem permissão de excluir) trocava o bloco em silêncio.

## O que mudou

### No banco (migrações `…_jbcore_10_criacao_ao_mesmo_tempo.sql` e `…_jbcore_11_juntar_so_almoxarifado.sql`)

Só nos blocos do **Almoxarifado** (coleção `alm`, módulo `almox` de `seg.colecoes`), e só quando **quem
grava não conhecia o bloco que já está no banco**:

| Caminho | Quando junta em vez de trocar |
|---|---|
| Claude (`jbcore.aplicar`, operação `gravar`) | o aparelho mandou `versao_base = 0` (não tinha o documento) e o documento já existe |
| Nuvem (`public.jb_gravar`) | o documento que chegou não traz **nenhum** dos lançamentos que já estão no banco |

Juntar quer dizer: os lançamentos que estavam no banco continuam, os novos entram, e o que veio vale para
os campos de fora do mapa. Na nuvem a permissão passa a ser conferida sobre o resultado (criar os novos).

Duas funções novas, só de leitura: `seg.em_blocos(colecao)` (diz onde a regra está ligada) e
`seg.juntar_criacao(antes, novo, as_cegas)`. Nenhuma tabela nova, nenhum dado alterado, nenhum comando de apagar.

A migração 10 ligou a regra em todas as coleções em blocos (12:31). A migração 11 (13:40, a pedido do dono)
deixou ligada só no Almoxarifado. Nas outras 25 coleções em blocos (financeiro, vendas, produção, ponto,
folha, compras, cozinha, barro, paletes, registros de histórico) as duas funções de gravação agem como antes
da migração 10: conferido no banco de verdade (Almoxarifado junta; `despesas` troca, pelos dois caminhos).
Entre 12:31 e 13:40 a regra valeu para todas; ela só entra em ação na criação ao mesmo tempo e nunca tira
nada, então esse intervalo não tem o que desfazer.

**Para ligar em outro setor depois:** uma função só (`seg.em_blocos`): acrescentar o módulo do setor na
condição, ou aplicar a reversão da migração 11 para ligar em todos. Antes, rodar os testes do setor com
`emBlocos` incluindo a coleção dele no banco simulado (`scripts/lib/servidor-falso.mjs`).

**O que não mudou:** os outros setores; gravar por cima de um documento que o aparelho conhecia (troca,
como sempre); documentos que não são em blocos (cadastros, configurações); `atualizar` (já juntava item por
item); `apagar`; permissões; numeração; proteções de almoço, ponto e despesas; auditoria.

### No programa

- **Claude (ponte 5):** quando o banco avisa que a gravação de quem não conhecia o documento caiu em cima
  de um documento que já existia, a ponte relê esse documento. A tela mostra na hora o lançamento do outro
  aparelho. Conflito sobre versão conhecida continua sem leitura a mais.
- **Nuvem (`nuvem/jb-nuvem.js`):** quando o aparelho achava que estava criando e o banco responde com
  versão maior que 1, relê o documento (não depende só do aviso em tempo real).
- Essas duas releituras são da sincronização, não de um setor: fora do Almoxarifado elas só acontecem no
  mesmo caso raro e trazem de volta o mesmo documento que foi gravado (nada muda no que fica salvo).
- Nenhuma tela, botão, cálculo ou regra de negócio foi alterado.

## Como foi testado

Tudo com dados de teste. Nada de teste ficou no banco de verdade.

1. **No banco de verdade, antes de aplicar:** dois ensaios dentro de uma transação desfeita no fim
   (documentos `zz-ensaio-v308-…`): 12 casos da função de juntar, 5 da nuvem como administrador, 2 como
   usuário comum (cria sem conhecer: aceito; tirar lançamento sem permissão: recusado), 10 do Claude.
2. **No banco de verdade, depois de aplicar:** as quatro funções conferidas pela impressão digital do
   texto; permissões de execução iguais às de antes; uma prova final, também desfeita, chamando as funções
   como o Claude e como o site chamam (papel `authenticated`). Depois da migração 11, outra prova desfeita:
   no Almoxarifado ficam os dois lançamentos; em outro setor (`despesas`) fica só o último, como era.
3. **Ponte e nuvem** (`node scripts/verificar.mjs`): dois aparelhos criando o mesmo bloco (ficam os dois);
   o mesmo roteiro com a regra de antes (sobra um, para provar que o teste enxerga o defeito); quem criou
   por último vê o do outro na hora; versão conhecida continua trocando e sem leitura a mais; os 12 casos
   iguais aos do banco; a função `set` de verdade do adaptador da nuvem com banco simulado.
4. **Dois navegadores de verdade** (`scripts/testar-almox-regressao-v263.mjs`, parte 17): os dois são
   segurados até os dois terem lido "o bloco não existe" e só então criam. Ficam os 2 registros, cada um
   como foi digitado, e os dois aparelhos mostram os dois sem recarregar. Com `JB_BANCO_DE_ANTES=1` o mesmo
   roteiro falha (fica 1 de 2).
5. **Todos os roteiros do Almoxarifado** (25 `testar-almox-*`, 3 `testar-vidro-almox*`, almoço, navegação e
   navegador): passam, menos a conferência antiga de Relatórios ("saldo inicial sem preço"), que já falhava.

**Não foi testado:** dois aparelhos de verdade (celular e computador) gravando no banco de verdade no
mesmo instante; o aviso em tempo real do Supabase de verdade.

## O que continua como era (limites conhecidos)

- **Os outros setores** continuam com o risco de antes (dois aparelhos criando o mesmo bloco no mesmo
  instante): a regra só está ligada no Almoxarifado. A Cozinha (`almoco`) já tinha proteção própria (o banco
  recusa a troca e o programa grava de novo juntando). O ponto e as despesas de entrega têm funções próprias
  no banco (`seg.pt_acrescentar`, `seg.desp_gravar_item`) que acrescentam item por item.
- Dois aparelhos alterando o **mesmo** registro: vale o último que salvou (a tela grava o registro inteiro).
- Saldo de estoque conferido só na tela: duas saídas ao mesmo tempo podem deixar o saldo negativo.
- Gravação do bloco inteiro por quem **conhecia** uma versão antiga do bloco (hoje só a importação de
  planilha/arquivo faz isso): troca o bloco, como sempre.
- Na nuvem, criação às cegas que traz um lançamento com o **mesmo código** de um que já está no banco é
  tratada como "conhecia o bloco" (troca). Os códigos são sorteados; não acontece no uso normal.
- Importar arquivo de migração (página de administração): um bloco sem nenhum lançamento em comum com o
  do banco agora é juntado (antes era trocado). A página já dizia "nada é apagado".
- Aparelho do Claude aberto com a versão anterior do programa (ponte 4): o banco já junta, mas a tela dele
  só mostra o lançamento do outro depois de recarregar a página.

## Como desfazer

Cópias de segurança feitas antes: **nº 167**, 23/12/2026 12:30 (antes da migração 10) e **nº 168**,
13:39 (antes da migração 11), 1.066 registros cada.

1. **Jeito rápido (dá para aplicar pelo celular):** trocar `seg.em_blocos` por uma função que responde
   "falso". Desliga a regra nas duas funções de uma vez, inclusive no Almoxarifado; o comando está no
   cabeçalho de `supabase/migrations/20261223150000_jbcore_10_criacao_ao_mesmo_tempo.down.sql`.
2. **Completo:** aplicar o arquivo `.down.sql`, que devolve `jbcore.aplicar` e `public.jb_gravar` letra por
   letra como estavam. O texto de `jbcore.aplicar` tem um comando de apagar dentro da função; se o conector
   pedir confirmação, ela só aparece no computador.
3. O programa (ponte 5 e adaptador) funciona igual com a regra ligada ou desligada: só faz uma leitura a
   mais no caso raro. Não precisa voltar a versão do programa.
