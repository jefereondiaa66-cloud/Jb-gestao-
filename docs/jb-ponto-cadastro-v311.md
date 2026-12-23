# JB Ponto: cadastro do rosto pelo aplicativo (V311, 23/12/2026)

**Pedido do dono:** liberar, para quem recolhe os pontos pelo aplicativo JB Ponto, também a opção de fazer o cadastro do
rosto das pessoas. Até a V290 o aplicativo só marcava ponto e o cadastro era só no Setor Pessoal.

## Como ficou

- A liberação é **por pessoa** e nasce desligada. Só o administrador liga ou desliga, em
  Gestão do ponto › Configurações › Aplicativo do ponto › Quem pode usar: "Liberar o cadastro de rosto" / "Tirar o cadastro de rosto".
- No aplicativo de quem está liberado aparece **Cadastrar rosto**: no Menu da câmera e na tela de entrada. Com a tela
  travada, só abre com a senha do ponto, e a tela volta a travar quando a pessoa retorna ao ponto.
- A lista mostra quem está **sem cadastro** (primeiro), quem já está **cadastrado** e quem foi **desativado no Setor
  Pessoal**, com busca por nome, matrícula ou setor. Só chegam ao celular nome, matrícula, setor e função: nada de CPF,
  salário, telefone ou folha.
- O cadastro é o **mesmo do programa** (bloco `ponto-facial-v126`): termo de ciência quando ele é exigido, as 7 etapas
  guiadas na tela e por voz, a conferência de que a cabeça virou de verdade, o aviso de rosto parecido com outro cadastro
  e a captura opcional com boné ou óculos. Quem é cadastrado já é reconhecido no ponto na mesma hora.
- **O que o aplicativo não faz:** não desativa, não reativa e não apaga cadastro, não registra termo avulso e não refaz
  o cadastro de quem o Setor Pessoal desativou. Isso continua só na Gestão do ponto.

## Quem decide é o banco

`supabase/migrations/20261223170000_ponto_app_cadastro.sql` (só acrescenta; reversão no `.down.sql`):

| O quê | Para quê |
|---|---|
| `seg.pt_usuarios.cadastra_rosto` (+ quando e por quem) | a liberação de cada pessoa; nasce `false` |
| `jb_pt_cad(código do celular)` | diz ao celular se ele pode e a situação de cada cadastro (capturas, termo, ativo, data). Sem liberação responde só `{pode:false}` |
| `jb_pt_rosto(código do celular, cadastro)` | grava o cadastro. Confere o celular, a liberação, a pessoa (ativa no DP), o formato dos códigos (5 capturas, ou a 6ª logo depois do cadastro feito pelo mesmo celular) e o termo de ciência |
| `jb_pt_cadastra(pessoa, sim/não)` | liga ou desliga a liberação; só o administrador |
| `jb_pt_painel()` | o mesmo da V290, com `cadastra` em cada pessoa |

Em `jb_pt_rosto`, **quem cadastrou, de qual celular e quando são escritos pelo banco**, não pelo celular. O termo que já
existe é mantido; sem termo, o cadastro só entra se quem cadastra confirmou que a pessoa assinou (a não ser que "Exigir
o termo" esteja desligado nas Configurações do ponto). Cada cadastro fica na aba Auditoria da Gestão do ponto ("Cadastro
facial feito: Fulano (5 capturas, pelo aplicativo JB Ponto)"), na auditoria do banco e nos eventos de segurança. Repetir
o mesmo envio (a resposta se perdeu) não regrava nem duplica o registro.

As funções da V290 (`jb_pt_dados`, `jb_pt_marcar`, `jb_pt_evento`, `jb_pt_senha`...) não foram tocadas. O aplicativo novo
funciona com o banco antigo (só não mostra o cadastro) e o aplicativo antigo funciona com o banco novo.

## Arquivos

| Arquivo | O que mudou |
|---|---|
| `nuvem/ponto.html` | pergunta ao banco se pode cadastrar; tela "Cadastrar rosto"; grava só pelo `jb_pt_rosto` (nunca a senha do ponto); avisos na tela; estilo do termo de ciência; sem internet na hora de salvar, guarda as capturas e deixa tentar de novo |
| `app/jb-gestao.html` (bloco `ponto-facial-v126`) | `podeCadastrar()` só para abrir o cadastro (o resto continua com `podeGerir()`); "Cadastrar rosto" no Menu da câmera do aplicativo; chave por pessoa na Gestão do ponto; nome das etapas do cadastro sem reticências no celular estreito |
| `scripts/construir.mjs` | o aplicativo leva também o estilo do cadastro guiado (`cadastro-facial-v299-css`) |
| `scripts/testar-ponto-app-cadastro.mjs` | teste novo (abaixo) |
| `scripts/verificar.mjs`, `.github/workflows/verificar.yml` | conferências da V311; trabalho próprio `ponto-app` no GitHub para os testes do aplicativo |

## Testes

`node scripts/testar-ponto-app-cadastro.mjs` (precisa de `playwright`, `@electric-sql/pglite` e `@vladmandic/face-api@1.7.15`):

1. **Banco** (Postgres de verdade na memória, com a migração da V290 e a da V311): sem liberação não grava; só o
   administrador libera; quem cadastrou é escrito pelo banco; termo; refazer; desativado pelo Setor Pessoal; captura a
   mais; dados errados; envio repetido; liberação tirada; celular desligado; reversão e reaplicação.
2. **Aplicativo de verdade** (`dist/ponto.html`), câmera simulada com a cabeça virando e reconhecimento rodando: sem
   liberação nada aparece; liberou, aparece sozinho; lista, busca e tamanhos de tela; termo; as 7 etapas; voz; a pessoa
   passa a ser reconhecida no ponto; falha registrada; refazer; rosto parecido; internet caindo na hora de salvar; tela
   travada; liberação tirada com a lista aberta.
3. **Como no iPhone** (identificação de iPhone, sem placa de vídeo): cadastro refeito e reconhecido no ponto.
4. **A chave no programa**, com o visual Vidro claro, no celular e no computador, falando com o mesmo banco de teste.

`SO_BANCO=1` roda só a parte 1; `SO_CHAVE=1`, as partes 1 e 4; `FOTOS=<pasta>` guarda as capturas das telas.

Também: `testar-ponto-app.mjs` e `testar-ponto-app-jornada.mjs` (aplicativo de sempre), `testar-cadastro-facial.mjs`,
`testar-ponto-facial.mjs` e `testar-ponto-iphone.mjs` (o cadastro e o ponto no programa).

## Limites

- Tudo foi testado com câmera simulada. A conferência no aparelho de verdade é de quem usa.
- O celular só recebe a versão nova quando o aplicativo é fechado e aberto de novo (ou sozinho, depois de 10 minutos parado).
- Sem internet o cadastro não é salvo (as capturas ficam na tela para tentar de novo); diferente do ponto, não há fila.
- O código do celular é o que dá acesso: celular perdido ou emprestado deve ser desligado na Gestão do ponto.

## Reverter

1. Tirar a liberação da pessoa na Gestão do ponto (para na hora, sem publicar nada).
2. Programa: GitHub › Actions › "Reverter publicação", para o commit da V310 (`bc89fbb`).
3. Banco: rodar `20261223170000_ponto_app_cadastro.down.sql`. O aplicativo volta a só marcar ponto. Nenhum cadastro de
   rosto é apagado: os feitos pelo aplicativo continuam valendo.
