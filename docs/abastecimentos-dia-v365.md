# Combustível: Abastecimentos por dia (V365, 29/12/2026)

Pedido: ver os abastecimentos de um dia (por exemplo, dia 20) nos botões do alto do Setor de Combustível, sem abrir nem baixar relatório.

- **Botão** "Abastecimentos por dia" no início do Combustível, logo depois de "Novo abastecimento" na ordem dos botões.
- **Janela:** setas, calendário e "Hoje"; os dias do mês com os litros de cada um; o total do dia (S10 e S500 separados quando há os dois);
  um abastecimento por linha, com hora, combustível, destino, litros e custo.
- Tocar num abastecimento abre o lançamento de sempre. Ao voltar para o início, a janela reabre no mesmo dia.
- Os números são os do Relatório diário (`COMB_DIARIO_V323.dados`; `dias(mês)` é a soma de cada dia pela mesma regra). Óleo, graxa, Arla e
  combustível pago fora não entram na lista: aparecem numa frase embaixo.
- Quem vê: quem já vê os Abastecimentos. Só leitura: nada é gravado.
- "Lançar perda", nos botões do alto: o valor do mês passou para baixo do nome (no celular encostava na borda do botão).

Código: blocos `abast-dia-v365-css` e `abast-dia-v365` em `app/jb-gestao.html`. Teste: `scripts/testar-abastecimentos-dia-v365.mjs`.
Desfazer: `git revert` do commit da V365 e publicar de novo; nenhum dado muda.
