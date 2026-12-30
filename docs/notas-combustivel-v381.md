# V381 · Notas fiscais no Setor de Combustível (30/12/2026)

Pedido do dono: "No setor de combustível, coloque a opção de guardar as notas fiscais. Coloque lá para anexar foto ou então arquivo."

## Onde fica

- Botão **Notas fiscais** no início do setor, no menu (Gestão) e na janela Módulos. Endereço: `#/cbNota`.
- **Guardar nota fiscal** também no + do celular e na Central de lançamentos: abre a janela por cima da tela. O endereço `#/cbNota/novo` abre a lista já com a janela.
- Na tela da compra de combustível, junto da nota do fornecedor: botão "Guardar nota: foto ou arquivo" e as notas daquela compra.

## Como funciona

- **Guardar:** Tirar foto (celular) ou Escolher arquivo (PDF, foto ou XML; no computador dá para soltar ou colar). Até 10 arquivos por nota, 20 MB cada.
  Só o arquivo é obrigatório. Escolher a compra completa o posto, o número e o valor que estiverem em branco.
- **Lista:** por mês, com miniatura, pesquisa (posto, número, compra, valor, observação) e período.
- **Ver:** a foto grande ou o botão de abrir o arquivo, com os dados e quem guardou. Corrigir e Excluir ficam ali.
- O que já estava anexado numa compra, num abastecimento de lenha, numa despesa ou num abastecimento em posto aparece na mesma lista, só para ver,
  com o caminho para o lançamento. Não há segunda cópia.
- A foto do celular sobe menor (2.200 pontos no lado maior), ainda legível. Se a internet cair no envio, nada fica pela metade e a janela continua aberta.

## Decisões

1. **Um lugar próprio para as notas, com ligação opcional à compra (escolhida).** Serve para nota que ainda não tem lançamento.
2. Só dentro da compra: já existia e quase ninguém usava (2 de 36 compras); não serve para nota sem compra.
3. Coleção nova no banco: exigiria migração sem ganho. O registro usa a `clCtrl`, já liberada para o setor, com `tipo:'cbNota'`.

É arquivo de documento: **não cria conta a pagar, não mexe em estoque, Financeiro nem DRE.** Nada é apagado: excluir marca `cancelado` (quem e quando).

## Dados

`clCtrl`, `tipo:'cbNota'`: `data, fornecedorNome, fornecedorId, numero, valor, compraId, obs, arquivos:[{id,nome,tipo,tam}], criadoEm/Por, alteradoEm/Por, cancelado`.
Quem vê e guarda: os mesmos perfis do Setor de Combustível. Corrige e exclui quem guardou, o responsável do setor, o Financeiro, o gerente ou o administrador.

Arquivo guardado pela nuvem fica no armazenamento da nuvem; guardado pelo JB do Claude fica no do Claude. Um não abre o arquivo do outro (já era assim em
todos os anexos do programa).

Teste: `node scripts/construir.mjs && node scripts/testar-notas-combustivel-v381.mjs`. Desfazer: reverter o commit (os registros ficam no banco).
