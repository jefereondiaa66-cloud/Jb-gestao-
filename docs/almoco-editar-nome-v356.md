# V356 · Editar o nome na lista das Refeições do dia (29/12/2026)

Pedido do Jefferson, com a foto da tela: "coloque a opção de editar o nome da pessoa aqui, de jeito fácil".

- **Como usar:** Cozinha › Refeições do dia › o lápis ao lado do nome. Abre uma janela só com o nome, já escrito; corrigir e **Salvar** (ou Enter).
- **É o cadastro do Setor Pessoal:** não há lista separada. O nome muda em todas as telas que leem o cadastro. Documento já emitido e guardado com o nome antigo não muda.
- **Só o nome muda.** CPF, função, matrícula, admissão e as refeições marcadas ficam como estão.
- **Quem pode:** no Claude, os mesmos perfis do cadastro rápido; na nuvem, quem tem **Editar** na Cozinha (V357) ou no Setor Pessoal. Quem só consulta não vê o lápis.
- **Conferências:** pede nome e sobrenome; se já houver outro funcionário ativo com o mesmo nome, pergunta antes de salvar.
- **Histórico:** fica no histórico do cadastro ("corrigiu o nome (Cozinha)", com o antes e o depois) e na auditoria do banco.
- A lista passou a se refazer sozinha quando um nome muda em outro aparelho (antes, o nome antigo ficava na tela até trocar de dia ou de refeição).

Programa: `podeNome`, `modalNome` e `salvarNome`, no bloco `almoco-v160`. Banco (V357): `public.jb_almoco_renomear`
(`supabase/migrations/20261229130000_almoco_renomear.sql`, com reversão), porque quem só tem a Cozinha não grava no cadastro. Testes: `node scripts/testar-almoco.mjs` (tela) e
`scripts/testar-almoco-renomear-banco.sql` (banco, em rollback). Desfazer: reverter os commits, publicar e só então rodar o `.down.sql`.
