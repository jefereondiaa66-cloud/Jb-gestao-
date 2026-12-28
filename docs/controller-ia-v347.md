# V347 · Controller Virtual (chat com IA na Controladoria)

Onde fica: **Controladoria › Visão geral › Controller Virtual** (`#/ctlChat`). Nenhuma outra tela muda.

## O que é
Chat que consulta o que já está no sistema e responde como controller: resultado, indicadores (fórmula, conta e leitura), comparação de
períodos, capital de giro, caixa, custos, diagnóstico e recomendações. Quem calcula é o sistema (`window.CONTROLADORIA`); a IA escolhe
as consultas e escreve a leitura.

## Só consulta
- O bloco `controller-ia-v347` não tem comando de gravação (o `verificar.mjs`, grupo `controller-ia`, barra).
- As 9 consultas: `resultado`, `comparar`, `indicadores`, `evolucao`, `composicao`, `posicao`, `fluxo_caixa`, `diagnostico`, `calcular`.
- Todo valor em R$ ou % escrito pela IA é comparado com o que saiu das consultas; o que não bate aparece em "Confira antes de usar".
- Falta de dado é dita (ex.: mês sem balanço não tem liquidez). NCG e ciclos pelos prazos das Premissas saem como estimativa.

## Peças
| Peça | Papel |
|---|---|
| `app/jb-gestao.html`, bloco `controller-ia-v347` | consultas, regras da IA, conversa e tela |
| `nuvem/jb-nuvem.js`, `controller` | leva a pergunta da nuvem para a função do servidor |
| `supabase/functions/jb-controller-ia` | confere sessão e permissão de ler a Controladoria e fala com a IA; não lê nem grava dado do sistema |
| esquema `ctlia` (`20261228140000_ctlia_01_historico.sql`) | conversas e mensagens, sem ligação com as tabelas do sistema; cada pessoa só vê as suas |

No Claude, a IA é a da conta de quem usa. Na nuvem, é a chave `ANTHROPIC_API_KEY` dos segredos das funções.
Opcionais nos segredos: `JB_CTL_MODELO` (padrão `claude-sonnet-5-6`) e `JB_CTL_ESFORCO` (padrão `medium`).
Sem IA (sem chave, sem saldo, fora do ar), as sugestões continuam mostrando os números calculados pelo sistema.

## Como desfazer
Publicar de novo a V346 tira a tela. O histórico pode ficar (não toca em nada) ou sair com o arquivo `.down.sql`.

## Testes
`node scripts/verificar.mjs controller-ia` e `node scripts/construir.mjs && node scripts/testar-controller-ia-v347.mjs`.
