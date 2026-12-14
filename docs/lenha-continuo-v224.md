# V224 · Lenha do forno contínuo: 0,65 m³ por milheiro enfornado (09/12/2026)

**Pedido do Jeferson:** atualizar a lenha da queima do forno contínuo: a média é de 0,65 m³ por milheiro enfornado.
Não mexer na lenha dos fornos abóbada. As perdas continuam calculadas sozinhas, como já funcionam no sistema.

## O que mudou no programa
- **Regra por forno.** Antes, todo forno baixava 1,03 m³ por milheiro enfornado. Agora:
  - forno contínuo (cadastro com "contínuo" no nome ou marcado como contínuo): **0,65**;
  - fornos abóbada e qualquer lançamento sem forno: **1,03**, como antes.
- **Baixa automática da enforna** (Produção): cada enforna confirmada do contínuo baixa 0,65 × milheiros daquele lançamento.
  A observação da baixa diz o número usado.
- **Configurações da Produção › Lenha da queima:** o campo de cima passou a se chamar "fornos abóbada" (continua 1,03) e
  há um campo novo "forno contínuo" (0,65). Mesmo sem nada gravado nas Configurações, o contínuo já vale 0,65.
- **Setor da Lenha:** lançamento à mão com "Milheiros enfornados" calcula a lenha pelo forno escolhido; queima à mão sem os
  milheiros estima os milheiros enfornados dividindo pelo consumo do próprio forno (antes dividia sempre por 1,03).
  O texto "padrão" do custo da lenha mostra os dois números.

## O que não mudou
- Fornos abóbada: nada (1,03, cargas, desenforna em partes, perda no forno).
- Perdas: o relatório "Perda por forno" e as cargas continuam calculando sozinhos (carga fechada = enfornado − desenfornado
  bom; contínuo: primeiro a entrar, primeiro a sair, por mês). Não foi preciso mexer.
- Compras, custo médio ponderado, medição do pátio e DRE: sem mudança de regra.

## Dados
A baixa já gravada das enfornas do contínuo (novembro e dezembro de 2026, a 1,03) foi corrigida no banco para 0,65 por pedido do
Jeferson, com cópia de segurança antes e pelo `jbcore.aplicar` (origem agente). Os valores anteriores ficam na auditoria.

## Testes
- `node scripts/verificar.mjs` (inclui a conferência V224).
- `node scripts/testar-lenha-continuo.mjs` (navegador, computador e celular, dados fictícios ZZ…).

## Como voltar atrás
Mudar o campo "forno contínuo" nas Configurações da Produção para 1,03 volta a regra antiga para as enfornas novas.
