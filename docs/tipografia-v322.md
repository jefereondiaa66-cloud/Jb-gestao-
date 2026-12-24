# Tipografia única do JB ERP (V322, 23/12/2026)

Pedido do dono: uma letra só, bonita e bem encaixada, em 100% do programa, sem redesign.

**Letra: Manrope** (licença OFL), pesos 400, 500, 600 e 700. Comparada com Inter e Plus Jakarta Sans no programa real:
mesma altura de letra, cerca de 8% mais estreita (corta menos sem precisar encolher) e algarismos de largura igual.

## Onde se muda
- `app/jb-gestao.html`, bloco `<style id="jb-tipografia">`: a letra (embutida), a alternativa de segurança e a variável `--jb-fonte`.
- `<script id="jb-tipografia-js">`: `JB_FONTE` (gráficos e canvas) e `JB_TIPO.pdf()` (a mesma letra dentro do PDF).
- `<style id="jb-tipografia-ajustes">`: só encaixe de texto (quebra de linha, largura, respiro).
- As páginas da nuvem (administração, motorista, funcionário e ponto) recebem o primeiro bloco em `scripts/construir.mjs`.

## Regra
Nenhum módulo escreve nome de letra: use `var(--jb-fonte)` ou `inherit`. Pesos só 400, 500, 600 e 700.
`node scripts/verificar.mjs` (grupo `tipografia`) bloqueia a publicação se isso for quebrado.

## Exceções técnicas
- Cupom de impressora térmica (`.cupom`, `.tk` e o PDF do cupom): letra de máquina, porque as colunas dependem dela.
- Word e Excel: Calibri, porque o arquivo usa a letra instalada no computador de quem abre.
- PDF e e-mail gerados no servidor (`supabase/functions`): seguem com a letra padrão do PDF e do e-mail.

## Reverter
Voltar o commit da V322. Nada de dado, cálculo ou regra mudou.
