# Setor da Lenha › Pagar fornecedor e pagamento acima do saldo (V284, 22/12/2026)

Pedido do Jeferson: um lugar bem fácil para pagar os fornecedores no Setor da Lenha, e o sistema não recusar pagamento maior que o saldo.

- Tela nova `#/lenhaPagar`: cada fornecedor com o que falta pagar e o botão Pagar; quem não tem saldo aparece em “Adiantar”; embaixo, os últimos pagamentos com comprovante e estorno.
- Atalhos: alto do início do setor, cartão Contas a pagar, botão do meio da barra do celular (antes abria “Pagar com produto”), menu e Central de lançamentos.
- É a mesma baixa do Financeiro › Contas a pagar – Lenha (`CPL_LENHA`). Quem já registra pagamento nas compras da lenha (perfil gerente com o setor liberado) agora também paga pela conta do fornecedor.
- Acima do saldo: aceito, sem confirmação nem justificativa. Na lenha, quita as outras entregas do fornecedor e o resto vira crédito, que desconta sozinho das próximas. Pela compra, começa pela compra tocada; multa e juros ficam só nela. Nas compras dos outros setores, o valor inteiro fica na compra, como pago a mais (sem crédito automático). Compromisso do Financeiro pago a mais não exige motivo.
- Continua: aviso de pagamento repetido, e recebimento de venda acima do saldo não é aceito.
- Sem mudança no banco nem nas regras de acesso. Quem não tem o módulo Financeiro no servidor grava só nas compras da lenha e no adiantamento do setor (o que já podia); o registro `baixaLenha` continua só do Financeiro.
- Teste: `node scripts/testar-lenha-pagar-v284.mjs`.

## V285 (22/12/2026): forma de pagamento fora da lista
Pedido do Jeferson. A lista de formas termina em “+ Adicionar outra forma…”: abre o cadastro (nome e se sai dinheiro do Caixa ou banco) e a forma já fica
escolhida; desistir mantém a anterior. Vale em Pagar fornecedor, no pagamento da compra de lenha, em Lançar lenha e na Nova compra da lenha
(`opNovaFormaV285`, coleção `formasPag` de sempre). Quem cadastra: administrador, gerente e estoquista.

## V286 (22/12/2026): “Últimas compras” pela data
No início da Lenha e do Combustível, o quadro segue a data da compra (depois o número). Antes, uma entrega antiga lançada depois tirava as recentes da frente.
