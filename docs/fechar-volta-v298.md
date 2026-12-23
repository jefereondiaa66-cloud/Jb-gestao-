# V298 · Fechar o comprovante volta para onde a pessoa estava

- **Problema:** aberto pelo painel do setor (Vendas, Lenha, Combustível) ou pela janela "Vendas de hoje", o comprovante, ao ser fechado, levava à lista completa.
- **Correção:** `JBNAV.fecharOrigem(lista, registro)` volta uma posição (a tela de origem). Sem tela anterior, ou se a anterior é formulário ou documento, vai para a lista. Comprovante aberto por cima (menu ⋮ › Visualizar) não muda de tela.
- **Janela "Vendas de hoje":** mostra o nome do cliente (antes saía "Consumidor final").
- **Cartões de número:** o valor fica numa linha só; a letra diminui quando não cabe.
- Só tela: nenhum registro é alterado. Reversão: `git revert` deste commit.
- Teste: `node scripts/testar-fechar-volta-v298.mjs`.

**V301:** registro com página própria (entrada, saída e inventário do Almoxarifado) aberto pelo endereço da lista (Resumo do dia) abre a página direto; antes o comprovante ficava por cima e, ao fechar, a pessoa continuava na ficha. O teste passou a percorrer todos os tipos de lançamento.
