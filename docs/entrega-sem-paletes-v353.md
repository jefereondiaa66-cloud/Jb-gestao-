# V353 · Despesas de entrega: sem paletes e com os filtros recolhidos no celular (28/12/2026)

Pedidos do Jefferson: "deixar os paletes só no Setor de Paletes" e o item 5 da revisão das telas (no celular, os filtros
tomavam a primeira tela inteira).

## Paletes

- Saíram do painel (cartão "Paletes com clientes" e aviso), das viagens (formulário, conclusão, ficha, lista, filtro, exportação e
  relatório), das pendências, da regra nas Configurações e do aplicativo do motorista.
- A carga da viagem passa a ser só `{semCarga, tijolos}`. O **Setor de Paletes não mudou**.
- Banco: `20261228190000_desp_entrega_sem_paletes.sql` troca `seg.desp_carga` e `jb_mot_viagem`. Nenhum dado muda. O aplicativo
  antigo, ainda aberto num celular, continua funcionando: os paletes que ele mandar são ignorados.
- Reversão: `git revert` do programa e o `.down.sql` da migração.

## Filtros no celular (até 900 px)

- Lançamentos, Viagens e Relatórios de entrega mostram só a pesquisa e o botão **Filtros**, com quantos estão ligados.
- Embaixo aparece o que está filtrado; tocar no × tira aquele filtro, e "Limpar filtros" tira todos.
- Os totais ficam numa linha só, que corre para o lado. A lista começa na primeira tela.
- No computador nada muda.

Teste: `node scripts/testar-entrega-filtros-v353.mjs`.
