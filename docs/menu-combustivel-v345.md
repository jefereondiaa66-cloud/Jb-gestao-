# V345: menu do Combustível só com o que se usa (26/12/2026)

Pedido do dono: conferir cada módulo do menu do Setor de Combustível (entra, tem conteúdo, pesquisa, comprovante, informações) e tirar os que
estavam "por estar", como os três do barro.

## O que saiu do menu do Combustível

| Módulo | Por quê | Onde está agora |
|---|---|---|
| Consumo de combustível do barro | mesma tela que já existe no Setor do Barro | Abastecimentos › Barro (e Setor do Barro) |
| Compra de combustível do barro | idem | Compras › Barro (e Setor do Barro) |
| Chegada de diesel do barro | idem | Compras › Barro › Chegadas; "A chegar" no início (e Setor do Barro) |
| Programações | nenhum lançamento desde que foi criada | volta sozinha ao menu, à Central, ao início e aos relatórios se houver alguma |

## Como ficou

- **Abastecimentos**: botões "Para onde foi" (Tudo, Barro, Fábrica, Entrega, Dono, Terceiros, Fornecedor de lenha). Os abastecimentos lançados
  pelo botão antigo do barro aparecem na mesma lista (`MODS.consumos.extra`, só leitura; anulado fica fora), com comprovante e Anular. No
  mesmo dia, a hora decide a ordem.
- **Compras**: Fábrica (a lista de sempre) ou Barro (compras e chegadas, com Registrar chegada, Comprar, Editar, Cancelar e Estornar).
- **Nova compra › Barro** no Combustível mostra só o formulário; ao terminar, cai em Compras › Barro.
- Endereços antigos: `#/abastBarro` leva a Abastecimentos já em Barro; `#/rebBarro` leva a Compras › Barro. `#/compraBarro` é o formulário.
- No celular, o saldo do estoque central aparece em Abastecimentos (antes o número ficava escondido) e a barra do mês não vira mais um
  quadro vazio nas telas do Combustível.
- No consumo do barro (Setor do Barro), tocar em qualquer linha abre o comprovante.

## V346: relatórios de contas em aberto

"Contas a pagar", "Contas a pagar por fornecedor" e "Contas a pagar vencidas" do Combustível abriam só com as compras do mês, então uma conta
de mês anterior já vencida não aparecia. Agora abrem em Todo o período (o mesmo que a Lenha já fazia); os outros continuam no mês.

## O que não mudou

Nenhum dado, cálculo, estoque, Financeiro ou DRE. O Setor do Barro continua com as três telas inteiras. Quem não lança no Setor de
Combustível (`unicoAb()` falso) continua com o menu e os formulários antigos. O menu da Lenha não mudou.

Para voltar atrás: reverter o commit da V345. Não há migração.

Teste: `node scripts/testar-menu-combustivel-v345.mjs`.
