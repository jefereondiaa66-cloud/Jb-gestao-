# V325: Custo médio ponderado do Diesel S10

Pedido do dono (24/12/2026): a compra de 5.000 L de S10 a R$ 6,39 (Setor do Barro, 08/12/2026) tem de entrar na média.

- O estoque de S10 é um só (V235), mas `custoMedioNota` só lia as compras do Setor de Combustível.
- `mediaMovelV(pid)`: da primeira chegada com preço no Barro em diante, cada chegada (Barro, Combustível ou Almoxarifado) refaz a média com o que há no estoque. A saída não muda a média. Antes disso, vale a média das compras até ali.
- V327 (24/12/2026): o frete acompanha cada chegada. A do Barro (os 5.000 L a R$ 6,39) não teve frete, por isso o custo do S10 é só a média; compra do Combustível entra com o acréscimo dela ou os R$ 0,30 do cadastro, só nos litros dela.
- S500 e gasolina, sem compra no Barro, continuam com a média de todas as compras.
- Abastecimentos já gravados guardam o custo com que foram gravados.
- O preço sugerido em "Abastecer máquina" do Barro continua próprio.

Teste: `node scripts/testar-custo-medio-s10-v325.mjs`.
