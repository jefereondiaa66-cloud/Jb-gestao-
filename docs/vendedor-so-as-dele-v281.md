# V281 · Vendedor vê só as vendas dele (22/12/2026)

Quem tem o perfil **Vendedor**, e os vendedores listados em `seg.config` (`vendedores_so_proprias`), só recebem as
próprias vendas e orçamentos. O filtro é no servidor: as vendas dos outros nem chegam ao navegador.

- Leitura: `vendas` e `orcamentos` saem de `seg.raizes_legiveis()` e chegam filtradas por `jb_compartilhados()`.
- De quem é a venda: código do acesso ou, nas vendas anteriores ao acesso, o nome do vendedor ("Luis" = "Luiz").
- Gravação: só venda no próprio nome (`seg.verificar_escrita`); na Nova venda o campo Vendedor só traz o nome da pessoa.
- Número: `jb_venda_numero()` dá o último número usado; o gatilho `docs_venda_numero` impede número repetido.
- Clientes, produtos e preços continuam compartilhados.
- Testes: `scripts/testar-acesso-setores.mjs` (parte D) e `verificar.mjs`.
- Reverter: `supabase/migrations/20261222150000_seg_vendedor_so_as_dele.down.sql`.
