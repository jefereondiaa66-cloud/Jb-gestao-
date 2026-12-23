# JB Ponto (V290, 22/12/2026)

Aplicativo só do ponto facial, para instalar em outro celular: `/ponto.html`. Pedido do dono: quem recolhe os pontos usa só isso; o controle fica no Setor Pessoal.

- **Código:** `nuvem/ponto.html` tem só a entrada, a conversa com o banco e o apoio. A câmera, o reconhecimento, o cartão e a fila sem internet são o bloco `ponto-facial-v126` do programa, colocado na construção (`montarPonto`). Mudou o ponto no programa, muda no aplicativo.
- **Acesso:** a pessoa entra uma vez com o usuário dela. O celular vira um aparelho ligado, com um código próprio (no banco fica só o hash) que serve só para as funções `jb_pt_*`. A sessão do JB ERP é encerrada na hora e não fica no celular.
- **O que o celular recebe:** nome, matrícula, setor, função e jornada dos ativos, os códigos dos rostos e as marcações dos últimos 3 dias. Não recebe CPF, salário, telefone, folha nem outro setor.
- **O que o celular faz:** marca ponto, manda a foto do momento e avisa falha. Só vale o rosto: não há registro escolhendo a pessoa pelo nome. Não corrige, não anula e não muda configuração. Desde a V311, quem o administrador liberar também **cadastra rosto** por ele (ver `docs/jb-ponto-cadastro-v311.md`); os outros continuam só com o ponto.
- **Quem controla:** Gestão do ponto › Configurações › "Aplicativo do ponto": copiar o link, desligar celular, autorizar pessoa (só administrador).
- **Foto:** função `supabase/functions/jb-ponto` (publicar com `verify_jwt = false`).
- **Banco:** `20261222200000_ponto_app.sql`; volta com o `.down.sql`. Nenhuma marcação é apagada.
- **Sem internet:** com a tela já aberta marca e envia depois; sem internet não dá para abrir o aplicativo.
- **Jornada:** o aplicativo sugere as quatro marcações pelo horário do Controle de jornada (V280) e as marcações entram na mesma conta. Teste: `node scripts/testar-ponto-app-jornada.mjs`.
- **Teste:** `node scripts/testar-ponto-app.mjs` (página real, câmera simulada, banco Postgres na memória).
