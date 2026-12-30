# V386 · Financeiro mais simples no início (30/12/2026)

Pedido do dono: resumir os módulos do Financeiro sem apagar nada e deixar mais visível o que quem cuida do Financeiro usa: as planilhas, alguns lançamentos e os
relatórios diários. Ele viu as imagens (celular, computador, antes e depois) e mandou publicar.

## Onde fica
Início do Setor Financeiro (`#/setor-financeiro`), para todos.

## Na frente
- **Planilhas:** Fluxo de caixa (restante, entrou e saiu hoje), Controle de cheques (próximos 7 dias e atrasados) e Controle de boletos (próximos 7 dias,
  vencem hoje e atrasados). Cada cartão tem Abrir e Lançar. Os números são os das próprias telas.
- **Lançar:** Novo pagamento, Nova conta e Lançar por foto.
- **Relatórios do dia:** Caixa do dia (Fluxo de caixa de hoje), Cheques em aberto e Boletos atrasados e dos próximos 7 dias. Foto para o WhatsApp, PDF, Excel…
- **Contas a pagar:** hoje, próximos 7 dias, em atraso e total; Contas a pagar e a Agenda; e o que falta classificar ou integrar.

## Guardado, sem apagar
- **Mais funções:** os outros módulos, por assunto. Módulo novo que não estiver em `GRUPOS` aparece em "Outros": nada fica sem caminho.
- **Painel completo** (`#/setor-financeiro/completo`): a tela de antes, inteira, com os sete números, os valores por módulo, os favoritos e os quadradinhos.
- O aviso vermelho de cheques e boletos virou uma linha no cartão; na Agenda, no sininho e no painel completo continua como era.
- Módulos (alto da tela) e Funções (barra do celular) continuam com tudo.

## Voltar como era
Mais funções › **Voltar à tela completa do Financeiro** (só o administrador; vale para todos; `config/empresa` → `financeiroCompleto: true`).
No fim da tela completa há o botão para usar a simples de novo.

## Regras
- Só muda o que aparece primeiro: nenhuma conta, permissão ou dado mudou, e o bloco não grava lançamento.
- As planilhas continuam sendo só controle: não dão baixa em Contas a pagar nem entram no Resumo financeiro do dia.
- Hierarquia visual: o número principal é o restante do Fluxo de caixa.

Código: bloco `v386-fin-simples` (`FIN_SIMPLES_V386`). `CPG_FIN` passou a expor `somaS`, `janelaPagarHoje`, `abrirNumero` e `menuNovaConta`; `JB_REGCX`,
`JB_CHEQUES` e `JB_CTRLBOL` ganharam `menuDia`. Os testes antigos do painel ligam `CFG.financeiroCompleto`.
Teste: `node scripts/construir.mjs && node scripts/testar-fin-simples-v386.mjs`.
