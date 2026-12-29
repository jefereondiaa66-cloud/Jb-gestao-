# V370 · Barra de baixo do celular (29/12/2026)

Pedido do dono, a partir de um vídeo com 10 ideias de barra de menu. Ele viu a prévia no Setor de Combustível e mandou fazer depois
da grade de 8 pontos (V362) e da hierarquia visual (V366).

## O que mudou no celular
1. **O + abre todos os lançamentos do setor** na folha "O que você quer lançar?", o mesmo jeito que o Setor Pessoal já tinha. Antes ele
   abria um lançamento só. O primeiro é o principal. Cada um vê só o que pode lançar (mesma permissão do botão no início do setor).
   - Lenha: o botão do meio era "Pagar"; Pagar fornecedor agora está dentro do +.
   - Financeiro: não tinha +; ganhou um, e Agenda e Central continuam na barra.
   - Despesas de entrega: o principal do + é a despesa de entrega (V348).
   - Barro, Controladoria, Fichas e Controle Central não têm lançamento direto e continuam sem o +.
2. **Encolhe ao rolar:** descendo, as abas saem, o cabeçalho vai de 60 para 44 e a barra de 68 para 48, sem os nomes; subindo, voltam. O
   que sai do cabeçalho vira margem, para o texto não pular. Não vale no lançamento de venda nem na câmera do ponto.
3. **Funções sobe de baixo**, com a busca perto do dedo. Com o teclado aberto, a folha sobe junto. Vale também no Menu do Setor Pessoal.
4. **Resposta do toque:** o + vira X, o ícone tocado pula. Quem pede menos movimento no aparelho não vê animação.

## O que ficou de fora, combinado com ele
Deslizar para trocar de aba (atrapalha lista que rola para o lado), menu lateral (ele mandou tirar em 08/11/2026) e segurar o botão
(fica escondido para quem é leigo). Voltar deslizando já é do aparelho e segue o histórico do JBNAV.

## Como funciona
Bloco `v370-barra` e `v370-barra-js`, antes do `v360-hierarquia`. A lista está em `LANCA`: `[pode?, tela ou função, ícone, nome]`, por
setor. Lançamento novo num setor: acrescente uma linha ali. `montarMob` pergunta `JB_BARRA.opcoes(itens)`: com mais de um, o + vira
botão; com um só, continua levando direto. No JBNAV, Funções aberta no celular é camada: Voltar fecha ela primeiro.

## Ligar e desligar
Configurações › Aparência › **Barra de baixo do celular** (só o dono vê). Grava `config/aparencia` → `barraNova:false` e vale para todos na
hora (classe `sem-barra` no `<html>`).

## Conferência
`scripts/testar-barra-celular-v370.mjs`: abre cada lançamento de cada setor, com seis tipos de usuário; rolagem, Funções, Voltar,
formulário não salvo, chave, três larguras, modo escuro e computador. `verificar.mjs`, grupo `vidro`.

## Reverter
Desmarcar a chave, ou voltar o commit da V370. Nenhum dado, cálculo ou permissão mudou.
