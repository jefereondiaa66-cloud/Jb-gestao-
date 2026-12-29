# V356 · Editar o nome na lista das Refeições do dia (29/12/2026)

Pedido do Jefferson, com a foto da tela: "coloque a opção de editar o nome da pessoa aqui, de jeito fácil".

- **Como usar:** Cozinha › Refeições do dia › o lápis ao lado do nome. Abre uma janela só com o nome, já escrito; corrigir e **Salvar** (ou Enter).
- **É o cadastro do Setor Pessoal:** não há lista separada. O nome muda em todas as telas que leem o cadastro. Documento já emitido e guardado com o nome antigo não muda.
- **Só o nome muda.** CPF, função, matrícula, admissão e as refeições marcadas ficam como estão.
- **Quem pode:** no Claude, os mesmos perfis do cadastro rápido; na nuvem, quem tem **Editar** no Setor Pessoal (a regra que o banco já
  confere no cadastro). Quem só tem a Cozinha não vê o lápis: para isso, falta uma função no banco (ramo `v357-nome-cozinha`), que depende da autorização do dono.
- **Conferências:** pede nome e sobrenome; se já houver outro funcionário ativo com o mesmo nome, pergunta antes de salvar.
- **Histórico:** fica no histórico do cadastro ("corrigiu o nome (Cozinha)", com o antes e o depois) e na auditoria do banco.
- A lista passou a se refazer sozinha quando um nome muda em outro aparelho (antes, o nome antigo ficava na tela até trocar de dia ou de refeição).

Programa: `podeNome`, `modalNome` e `salvarNome`, no bloco `almoco-v160`. Não há migração. Teste: `node scripts/testar-almoco.mjs`. Desfazer: reverter o commit.
