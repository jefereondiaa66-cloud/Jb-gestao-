# V355 · Acesso total no Setor de Combustível (29/12/2026)

Pedido do Jefferson: "libera todo o acesso ao responsável do combustível no setor. Tudo que eu faço ele faz. Apagar, editar, tudo."

Vale para quem está com **Tudo** em Despesas de entrega › Configurações › Quem corrige e cancela (só o administrador muda essa
lista) e tem a permissão do módulo Compras/Combustível, com Excluir ligado.

| O quê | Antes | Agora |
|---|---|---|
| Apagar abastecimento, entrada, compra, ajuste e perda | o banco recusava | apaga |
| Despesa de entrega lançada por outra pessoa ou por motorista | só consulta | corrige e cancela, com adiantamento e acerto |
| Despesa com combustível que mora no Financeiro | só consulta | corrige e cancela (botão no comprovante) |
| Combustível de terceiros | não lançava | lança |
| Abastecimento de lenha | não pagava nem estornava | paga, estorna e cancela |
| Configurações das Despesas de entrega | só consulta | muda regras e classificação |

Continua só com o administrador: login e senha dos motoristas e a lista de quem corrige. O resto do Financeiro não abre, e um
lançamento não sai do Combustível por essa permissão.

- Programa: `podeReg` (permissão por lançamento), `combTotalV355`, `combLibV355`, `combExtrasV355`.
- Banco: `supabase/migrations/20261229120000_seg_combustivel_acesso_total.sql` (`seg.fin_comb`, `seg.comb_total`), com reversão.
- Testes: `scripts/testar-combustivel-total-v355.mjs` (tela) e `scripts/testar-combustivel-total-banco.sql` (banco, em rollback).
- Para tirar o acesso: tirar a pessoa da lista em Quem corrige e cancela e desligar Excluir em Usuários e segurança.
