# V378 · Relatório por foto no WhatsApp (30/12/2026)

Pedido do dono: mandar os relatórios do Fluxo de caixa por foto no WhatsApp, igual ao resumido da Lenha (V363).

## Onde aparece
- **Fluxo de caixa › Registro de caixa:** botão acima da tabela e primeiro item do menu Relatório. Por dia vai o dia inteiro; por período vai o resumo, uma linha por dia.
- **Fluxo de caixa › Previsto e realizado:** no Exportar de cada tabela.
- **Resumo financeiro do dia:** no menu de enviar o relatório.

## Como funciona
- **Celular:** abre o compartilhar com a foto pronta e um texto curto (entrada, saída e restante). É só escolher a conversa.
- **Computador:** copia a foto; na conversa, Ctrl + V.
- **Relatório comprido:** vira mais de uma foto ("Foto 1 de 2"), com o título das colunas repetido, para dar para ler. No celular vão todas num envio só; no computador abre uma janela para copiar uma de cada vez.
- **Aparelho que não deixa enviar direto:** a janela mostra a foto para segurar o dedo ou baixar.
- As cores são as do relatório: entrada azul, saída vermelha, restante verde. Texto comprido quebra em linhas; nada sai cortado.

## Como usar em outro relatório
`JB_FOTO_REL.enviar(D, {titulo, sub, texto})`, em que `D` é o mesmo documento do PDF (`baseRel`/`docLista`; com `exportar(..., {devolver:1})` ele vem pronto).
No menu de tabelas (`menuExportarTabelas`), basta `foto:1` na tabela. Só leitura: a foto não calcula nem grava nada.

Teste: `node scripts/construir.mjs && node scripts/testar-foto-relatorio-v378.mjs`.
