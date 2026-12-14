# V233 · Extração nova separada da última, diesel do barro fora do Financeiro (09/12/2026)

Pedido do Jeferson. A última extração e a extração nova são coisas separadas: a nova não mexe na passada.

## O que vale

- **Custo por tonelada do Setor do Barro** (consumo, estoque e tela Custo do barro): continua sendo o da ÚLTIMA extração,
  R$ 6,1663/t (valor de referência). Só depois que a extração de dezembro fechar o custo é calculado de novo.
- **Tela Extração do barro:** não mostra custo por tonelada. O custo por carrada fica "—" e só aparece calculado depois dos
  lançamentos da extração (combustível, hora-máquina, frete...). Nunca se usa o R$ 104 do ano passado.
- **Diesel comprado para o tanque do barro:** fica só no Setor do Barro. Não entra em "Despesa com combustível" do setor
  Combustível, não gera conta a pagar no Financeiro e, por isso, não entra na DRE.
- **Card "Abastecido hoje"** ao lado do estoque do tanque na Extração do barro (igual ao do Combustível).
- Nenhum dado da extração passada foi alterado.

## Técnico

- `custoTonB` foi removida; `custoTonRef(de,ate)` devolve a referência (`refPer`) para a tela Custo do barro.
- `custoCarB` só calcula com carradas e custo lançados; sem isso devolve "—".
- `efetivarCB` não cria mais título (`tituloCB` removida). `ehTitDslBarro(t)` continua filtrando títulos antigos `tbc-…`
  (compraBarroId) da despesa de combustível.
- Verificação: `node scripts/verificar.mjs` (156). Navegador: `testar-diesel-barro`, `testar-barro-paineis`, `testar-barro-valor`.
