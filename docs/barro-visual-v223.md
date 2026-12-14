# V223 · Setor do Barro com o visual novo do dia (08/12/2026)

Pedido do Jeferson: "atualiza para as mudanças visuais que a gente fez hoje … para o setor da extração do barro, o setor do barro por completo".

## O que mudou

Hoje o programa ganhou, para os outros setores, o Vidro claro com listas em cartões (V209), o comprovante que abre primeiro (V214), os botões
Ver, Imprimir, Enviar e Editar na linha (V213), o quadro "Lançamentos do setor" (V210/V211) e a janela de lançamento nova (V218). O Setor do
Barro tem telas próprias, por isso só herdava os cartões: os botões Imprimir e Enviar da linha avisavam "não tem comprovante" e tocar numa linha
não abria nenhum comprovante. Agora:

- **Comprovante de cada lançamento do Barro**: extração, movimento do estoque de barro, pagamento a motorista (e extrato), compra, recebimento,
  abastecimento, consumo e ajuste do diesel do barro. Mesmo modelo dos outros setores (A4 e cupom saem do mesmo desenho, com "Registro no sistema").
  Comprovante interno, sem valor fiscal.
- **Tocar na linha** abre o comprovante. Embaixo ficam *Ver lançamento* e *Editar* (quem pode editar). Na extração o toque leva à página do lançamento,
  que já mostra o comprovante primeiro; ao fechar, volta para a lista (JBNAV). Depois de salvar uma extração a página aparece sem comprovante por cima.
- **Botões da linha** (Visualizar, Imprimir, Enviar, Editar) funcionam nas listas do Barro. Linhas sem comprovante (ficha de máquina…) ficam só com o ⋯.
- **Início do Barro**: quadro "Lançamentos do setor" com os 8 mais recentes (extração, estoque de barro, pagamentos, diesel do barro), filtro por tipo e pesquisa.
- **Lançar extração**: selo NOVO LANÇAMENTO / EDITANDO REGISTRO e tabelas mais compactas.
- **Arrumações**: cabeçalhos com muitos botões deixam de empilhar; painel da Extração sem buracos entre os quadros; "Motoristas a pagar" sem datas e valores quebrados no meio.

Tudo é leitura e aparência: nada é gravado nem recalculado. Os documentos são montados na hora a partir do lançamento gravado.

## Onde está

`app/jb-gestao.html`: bloco "V223" do Barro (antes das rotas do Barro), ganchos `JB_MENU_LINHA` (menu ⋯) e `JB_SEM_RAC` (botões da linha) e,
no fim do arquivo, `<script id="v223-barro-visual">` (quadro) e `<style id="v223-barro-visual-css">`. Teste: `node scripts/testar-barro-visual-v223.mjs`.

## Como desfazer

- Só o comprovante: `window.JB_SEM_COMP1 = true` (ou `localStorage.jb_sem_comp1 = '1'`), a mesma chave da V214. A extração volta a abrir direto a página.
- Tudo: reverter o commit da V223. Nenhuma migração, nenhum dado novo.
