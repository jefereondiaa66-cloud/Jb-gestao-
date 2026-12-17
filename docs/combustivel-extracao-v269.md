# V269 · Combustível do barro entra sozinho no custo da extração (17/12/2026)

Pedido do Jeferson: a tabela "Quanto pesou cada item" mostrava o combustível zerado.

**Causa:** o diesel só entrava quando a máquina estava na Extração do dia. Lançamentos só com carradas ficavam sem combustível.

**Agora:** `custoPer(de,ate,jaz)` = lançamentos da extração + `combSolto(de,ate)`: abastecimentos do Setor de Combustível em
"Veículo da extração do barro" (com veículo ou avulso) e do Abastecer máquina do Barro, pela data.

- Vale no painel da Extração, Custo do barro, Máquinas e hora-máquina, relatórios e Resumo do dia.
- Não conta duas vezes: máquina já lançada na Extração da mesma data usa só o do lançamento (litros digitados: avisa para conferir).
- Ficam fora: anulados, cancelados, veículo de terceiro, fornecedor de lenha e máquinas da fábrica.
- Com filtro de jazida não entra (o abastecimento não diz a jazida).
- Só leitura: nenhum dado gravado; a DRE não muda (o diesel do barro continua na linha Combustível).

Teste: `node scripts/testar-combustivel-extracao-v269.mjs`. Para desfazer: reverter o commit.
