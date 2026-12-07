# V190 · Despesas de entrega — quem confere, senha por e-mail e carga da viagem

Data: 06/12/2026. Pedido do dono: deixar a aba "Despesas de entrega" (Setor de Combustível) simples, com o visual da
Controladoria, cadastro de motorista pelo dono, recuperação de senha por e-mail, conferência dividida entre o responsável
do combustível e o financeiro, e a carga de cada viagem (tijolos e paletes que saem e voltam).

## O que mudou para quem usa

- **Visual da Controladoria**: menu azul-marinho à esquerda (Painel, Lançamentos, Viagens, Relatórios, Configurações),
  indicadores em cartões, listas em cartões (padrão do programa desde 08/11/2026). As palavras não são mais partidas no meio.
- **Quem confere** (Configurações › Quem confere), por pessoa:
  - *Combustível e Arla 32*: confere só esses dois tipos (pensado para o Victor Arthur).
  - *Financeiro*: confere todos os outros tipos, mais o adiantamento e o acerto das viagens (pensado para o Gustavo).
  - *Tudo*: confere tudo. *Só acompanha*: vê, não confere.
  - Todos com acesso ao setor **veem todas as despesas**; o botão Aprovar só aparece para quem confere aquele tipo.
    O administrador sempre confere tudo. A lista antiga "quem aprova" continua valendo como "Tudo".
  - O botão "Preencher a sugestão" marca Arthur = combustível e Gustavo = financeiro pelos nomes da lista de usuários;
    nada é gravado até tocar em "Salvar quem confere".
- **Cadastro do motorista com e-mail**: obrigatório no motorista novo; no antigo sem e-mail, a lista avisa em laranja e
  dá para editar outras coisas sem travar. Ao criar o login (na nuvem, como administrador) o e-mail vai para o servidor.
- **Esqueci minha senha** (celular do motorista): ele pede o link, recebe no e-mail, cria a senha nova e já entra.
  O link vale 1 hora e uma vez só. Contas de administrador não recuperam por link (só pelo painel).
- **Carga da viagem**: ao sair, destino, tijolos (em milheiros ou unidades) e paletes; ao chegar, os paletes que voltaram.
  A conta dos que ficaram com o cliente é automática (tela da viagem, relatório e o cartão "Paletes com clientes" no
  Painel). Viagem encerrada sem os paletes que voltaram vira pendência no botão PENDÊNCIAS. "Viagem sem carga" existe
  para ir buscar o caminhão ou levar só peça. Configurações › Regras tem a chave "o motorista precisa informar a carga".
- Correções: no celular do motorista o cursor não pula mais de campo no meio da digitação; no escritório, apagar
  "paletes que voltaram" agora apaga de verdade (sem apagar o que o motorista mandou enquanto a janela estava aberta).

## Servidor (já aplicado no banco central)

| Migração | O que faz | Reversão |
|---|---|---|
| `20261206210000_desp_entrega_confere_por_tipo` | `seg.desp_escopo`, `seg.desp_pode` e a trava `seg.desp_proteger` por tipo | `.down.sql` ao lado |
| `20261206211000_recuperacao_senha_email` | `seg.recuperacao_email`, `seg.recuperacao_senha` e as funções `jb_srv_rec_*` (só a chave de serviço roda) | `.down.sql` ao lado |
| `20261206212000_desp_entrega_carga` | carga na `jb_mot_viagem` (iniciar com tijolos e paletes, encerrar com os paletes que voltaram) | `.down.sql` ao lado |

Função de borda `jb-recuperar` (`supabase/functions/jb-recuperar/index.ts`): ações `pedir`, `redefinir` (públicas, com
limite por pessoa e por IP) e `email-definir`, `email-retirar`, `email-status` (só administrador).

### Para o e-mail sair de verdade (falta fazer)

Enquanto não houver chave de e-mail, o e-mail do motorista fica guardado, mas o link não é enviado; a tela de
Configurações avisa e o administrador usa "Nova senha". Para ligar:

1. Criar conta no **Brevo** (padrão) ou no **Resend**, com plano grátis, e confirmar o e-mail remetente (ou o domínio).
2. Guardar no Supabase › Edge Functions › Secrets:
   - `EMAIL_API_KEY` = a chave do serviço;
   - `EMAIL_REMETENTE` = o e-mail confirmado (ex.: `nao-responda@seudominio.com.br`);
   - opcionais: `EMAIL_REMETENTE_NOME` (padrão "JB ERP"), `EMAIL_PROVEDOR` (`brevo` ou `resend`),
     `JB_SITE_URL` (padrão `https://jb-gestao-ceramica.netlify.app`).
3. Não precisa publicar nada de novo: a função lê as chaves na hora.

## Testes

- `node scripts/testar-despesas-entrega.mjs` (escritório + celular do motorista, banco simulado): 96 conferências,
  incluindo quem confere por pessoa, carga pelo escritório e e-mail do motorista.
- `scripts/testar-confere-recuperacao-banco.sql` (banco real, numa transação desfeita no fim): regras de quem confere
  e recuperação de senha.
- `node scripts/verificar.mjs` e `node scripts/testar-navegacao.mjs`.
