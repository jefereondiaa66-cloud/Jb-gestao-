# V344 · Nomes no mesmo padrão nos comprovantes e relatórios (26/12/2026)

Pedido do Jeferson, continuação da V343: o que foi digitado TODO EM MAIÚSCULA sai com a escrita dos outros também nos documentos.

- **Onde vale:** janela do comprovante, cupom, folha A4, PDF, Word, Excel e tabelas dos relatórios na tela.
- **O que muda:** só o texto que alguém digitou. A lista vem dos próprios registros (`DATA`), então título, "TOTAL GERAL", situação e o que o
  sistema escreve em maiúscula continuam iguais. A escrita é a mesma das listas (`JB_LISTAS_V343.nome`).
- **O que fica de fora:** contrato, termo, advertência e outros documentos formais; razão social; documentos e códigos; observação, motivo e
  justificativa; CSV (arquivo para outro sistema); nota fiscal. No cupom, o nome de quem recebe e os itens seguem em maiúscula, que é o desenho do cupom.
- **Nada é gravado:** o documento é copiado antes de desenhar (`JB_NOMES_DOC.doc` e `.cupom`).

Onde está: bloco `v344-nomes-documentos`, chamado no começo de `htmlDoc`, `pdfDoc`, `wordDoc`, `htmlCupom`, `pdfCupom`, `htmlPapel` e `exportar`.
Documento novo que use esses desenhistas já sai no padrão. Teste: `node scripts/testar-nomes-documentos-v344.mjs`. Para desfazer: reverter o commit.
