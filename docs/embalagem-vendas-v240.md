# V240–V241 · Embalagem das vendas: filme, fita PET e selos viram custo na venda (09/12/2026)

**V241 (mesmo dia):** o Jeferson achou a linha única comprida e pouco profissional. Agora a DRE
detalhada mostra, dentro de Insumos, uma linha separada por material — **Papel filme**, **Fita PET**
e **Selos**, cada uma com o próprio valor — e o grupo dos paletes passou a se chamar só **Paletes**.
A composição de cada linha ficou curta: "474,00 milheiro(s) vendido(s) × 2 paletes × R$ 3,95".

**Pedido do Jeferson:** o custo da embalagem só acontece quando o tijolo está pronto para a venda;
quando o milheiro é vendido, acontece o custo desses insumos, e isso vai direto para a DRE.
Os valores vêm do Relatório de Papel Filme e Fita PET 2026 (08/10/2026), enviado por ele.

## Regra

- Em cada mês, a Controladoria soma: **milheiros vendidos (vendas faturadas) × 2 paletes × (filme + fita PET + selos por palete)**.
- O valor entra no campo **Insumos** (custo variável de produção), origem "Setor de Vendas",
  subgrupo **"Embalagem das vendas (filme, fita PET e selos)"** na DRE detalhada.
- Valores por palete de 500 tijolos, editáveis em Controladoria › Premissas (fieldset "Embalagem das vendas"):
  - Papel filme: **R$ 3,95** (13,26 m · 152 g — 2 voltas em cima e 1 embaixo)
  - Fita PET: **R$ 4,67** (3 fitas de 4,33 m · 229 g)
  - Selos: **R$ 0,56** (3 selos, 1 por fita)
  - Total: R$ 9,18 por palete · R$ 18,36 por milheiro
- Para não contar duas vezes, as **requisições de saída do almoxarifado** de filme stretch, fita de
  arquear e selos PET (categoria Material de produção, nome com stretch/arquear/fita PET/selo PET)
  **ficam fora** da Controladoria, listadas em "fora" com a explicação. Devoluções idem.
  A requisição nº 12 de 07/12 (6 rolos de filme, R$ 390) é o primeiro caso.
- O palete de madeira continua como estava: compra e conserto diluídos pela vida útil (12 meses, Premissas).
- Meses fechados (ex.: outubro) não mudam: usam o retrato congelado (`fix`). Novembro e dezembro,
  abertos, passam a ter a embalagem pelas vendas faturadas lançadas.

## Código

- `PADRAO` das premissas: `embFilmePal:3.95,embFitaPal:4.67,embSeloPal:0.56`.
- Bloco Vendas de `setoresMes`: `add('insumos', r2(milv*2*embP), …)`.
- Bloco Almoxarifado: `ehEmb(it)` manda a saída para `fora` e pula a devolução.
- Tela Premissas: fieldset novo + salvamento dos três campos; tabela "De onde vêm os números" atualizada.
- Verificação: grupo `[embalagem-vendas]` em `scripts/verificar.mjs` (163 de 163 passaram).

## Para desfazer

`git revert` do commit da V240 e publicar de novo. Nenhum dado do banco foi alterado; as premissas
gravadas pelo usuário (coleção `ctl`, doc `config`) só passam a ter os três campos quando ele salvar.
