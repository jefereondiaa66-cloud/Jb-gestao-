# V321: Relatório diário de vendas

Pedido do dono (23/12/2026): um relatório igual ao diário de lenha no Setor de Vendas, com o que de mais importante aconteceu no dia.

- Tela `#/vendasDiario` (ou `#/vendasDiario/AAAA-MM-DD`): botão no início do setor, item em Módulos e primeiro da lista de relatórios.
- Quatro números (vendeu, milheiros, recebeu, falta receber), o que aconteceu, vendas por vendedor, quanto falta receber por cliente e o mês até o dia.
- O dia é a data da venda ou do recebimento. O que foi digitado no dia com outra data sai à parte. Recebimento da própria venda do dia aparece na linha da venda.
- Vendido vem de `vendasFatV` e o saldo de `titulosReceberV` (dia passado: saldo de hoje mais o que foi recebido depois). Só leitura.
- Quem vê só as próprias vendas recebe o relatório só com elas (o filtro é do servidor) e um aviso.
- PDF em uma página num dia normal, Excel com as partes detalhadas, resumo para o WhatsApp.
- No PDF compacto, a frase logo depois do título não encosta mais na linha (vale também para o relatório da Lenha).

Código: `VENDAS_DIARIO_V321`. Teste: `node scripts/testar-vendas-diario-v321.mjs`.
