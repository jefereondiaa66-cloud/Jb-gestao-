# V354: Despesas de entrega sem aprovação (28/12/2026)

Pedido do Jefferson: tirar o "Aprovar". O que o responsável do combustível lança já foi pago; os motoristas lançam e dizem como foi pago.

## O que muda para quem usa

- **Sem aprovar e sem conferir.** Saíram o botão *Aprovar*, o quadro *Aguardando conferência*, o cartão *Para conferir*, *Pedir correção* e *Rejeitar*.
  No lugar do cartão entrou *Sem foto do comprovante*.
- **Escritório:** o lançamento já vem como pago pela empresa, em dinheiro, pelo Caixa. O que não foi pago, muda em *Já foi pago?*.
- **Motorista (celular):** responde *Quem pagou?* (a empresa pagou na hora, eu paguei, adiantamento, ficou na conta) e *Pagou com o quê?*. Corrige o próprio
  lançamento por 24 horas; depois, *Pedir correção ao escritório*. O que o escritório cancelar aparece para ele, com o motivo.
- **Quem corrige e cancela:** quem lançou, no que é dele; o administrador, em tudo; os demais, conforme Configurações › *Quem corrige e cancela*.
- **Preço do litro no lugar do total:** o *Preço por litro* fica à vista na janela curta, a conta aparece na hora e total abaixo de R$ 1 por litro não salva
  (228,9 litros por R$ 6,99). Vale no escritório, na correção, no celular e no banco.
- *Corrigir* ganhou *Já foi pago?* e *Pagar até*: mudar de pago para a pagar (ou o contrário) acerta o pagamento no Financeiro.

## Como funciona

- `despEnt` já nasce com `st:'aprovado'` (o nome interno continua, porque a Controladoria, as viagens e o Financeiro usam).
- Quem não tem o Financeiro não lê nem grava lá: `public.jb_desp_ao_financeiro` cria, corrige e cancela o compromisso `ft_<lançamento>` no banco, igual ao que o
  programa monta. O celular do motorista usa a mesma função por dentro de `jb_mot_lancar`. Repetir não duplica.
- Pagamento feito ou conferido com o banco pelo Financeiro trava a mudança, e a tela avisa antes de mexer.
- Lançamento que um aparelho com a versão antiga deixar "aguardando" aparece como *Falta enviar ao Financeiro*, com o botão que resolve.

## Banco

`20261229010000_desp_sem_aprovacao.sql` (só acrescenta e substitui funções) e `.down.sql`. Voltar atrás: reverter o commit e rodar o `.down.sql`; os lançamentos ficam.

## Testes

`scripts/testar-desp-banco.sql` (64 conferências, com ROLLBACK), `node scripts/testar-sem-aprovacao-v354.mjs`, `node scripts/testar-despesas-entrega.mjs`.

## Limites

Pedágio e hospedagem continuam sem categoria no Financeiro até o administrador escolher em Configurações › Classificação financeira.
