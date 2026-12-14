# V206 · Produção no visual "Vidro claro", parte 3 (08/12/2026)

Pedido do dono: seguir o redesenho completo na Produção, com atenção à janela de lançamento ("o lançamento abre
o fundo, fica todo feio"). Vale só com a chave "Vidro claro" ligada (dono e testadores, V154/V203) e só nas
telas da Produção (classe `vc-prod`, V155). Os outros usuários continuam no visual de sempre.

Código: `<style id="v206-vidro-producao">` + `<script id="v206-vidro-producao">` no fim de `app/jb-gestao.html`.
Testes: parte "V206" de `scripts/testar-vidro-producao.mjs` e a conferência `[vidro]` (V206) do `scripts/verificar.mjs`.

## O que muda

- **Janela de lançamento** (todos os formulários da Produção):
  - o fundo atrás da janela fica limpo, no tom do visual novo; a tela de trás não aparece mais;
  - no computador, as partes do formulário (1 · Turno, 2 · Produção…) viram um trilho à esquerda, com a situação de
    cada parte: ✓ completa, número de obrigatórios faltando, ou "opcional";
  - quadro de andamento no trilho ("1 de 2 partes com o obrigatório completo", campos faltando, "Pronto para salvar");
  - a parte em que a pessoa está digitando fica marcada no formulário e no trilho;
  - formulários curtos (sem trilho) abrem numa janela mais estreita;
  - no celular, título menor e as etapas continuam na fileira do alto (o quadro de andamento não aparece).
- **Números do mês** nas telas que ainda não tinham cartões: Secador (entradas, saídas e perdas), Tijolo pronto
  (movimentações), Máquinas (ativas, preventiva vencida, preventiva nos próximos 7 dias, custo de manutenção no
  ano), Boquilhas (cadastradas, em uso, mais usada no mês) e Manutenção (custo do mês, corretivas, preventivas,
  programadas). Telas que já têm números próprios (Maromba, Paradas, Fornos, Desenforna) ficam como estão.
- **Lançar**: o cartão "Manutenção de máquina" mostra quantas foram lançadas hoje, como os outros.
- **Resumo do lançamento** (V201) com os cantos e o fundo do visual novo.

## O que não muda

Nenhum campo, botão, aba, coluna, filtro, cálculo, permissão ou endereço de tela. O trilho é a mesma fileira de
partes de sempre (V82), só desenhada na vertical. Nada é gravado: os números só leem os lançamentos existentes.

## Como desfazer

Desmarcar a chave (volta na hora). No código: apagar os dois blocos `v206-vidro-producao`, a conferência V206 e a
parte V206 do teste.
