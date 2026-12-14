# V256 · Módulo PNEUS no Setor de Combustível

Pedido do dono (14/12/2026): controle completo dos pneus da frota — cadastro, estoque, nota fiscal, instalação por veículo e
posição, retirada, manutenção e reforma, custos, histórico individual, relatórios e alertas.

## Onde fica

Setor de Combustível → **Pneus** (menu "Controle"; rota `#/pneus`). Dentro dele, uma barra com 10 telas:
Painel · Inventário · Estoque · Notas fiscais · Por veículo · Movimentações · Manutenção · Inspeções · Custos · Relatórios
(a lista de preços de referência fica no Inventário/Ficha). Atalhos também na Central de lançamentos:
"Entrada de pneus (nota fiscal)", "Instalar ou retirar pneu", "Serviço em pneu" e "Inspeção de pneu".

## Como os dados são guardados (sem mudar o banco)

Tudo fica na coleção `clCtrl`, que já existia, com um campo `tipo` que separa os registros:

| tipo | o que é |
|---|---|
| `pnPneu` | o pneu: código próprio (PN-0001…), foto, marca, modelo, medida, série/DOT, condição, valor de compra, vida útil… |
| `pnNota` | a nota fiscal de compra (número, chave, fornecedor, CNPJ, data, pagamento, arquivo) |
| `pnMov` | **livro de movimentações**: Entrada, Instalação, Retirada, Rodízio, Transferência, Envio, Retorno, Descarte |
| `pnServ` | conserto, vulcanização, recapagem, reforma, válvulas, rodízio, descarte (valor, fornecedor, comprovante, fotos) |
| `pnInsp` | inspeção (sulco, pressão, desgaste, estado) |
| `pnRef` | preço de referência de mercado registrado à mão |
| `pnCfg` | configurações dos alertas |

Por isso **não há migração**. O veículo é o cadastro de veículos que já existe (nada foi duplicado).

## Regras que o módulo garante

- A situação do pneu (em estoque, instalado, em manutenção, em reforma, descartado), a posição e os km rodados **não são digitados**:
  são calculados refazendo o livro de movimentações. Todo lançamento atualiza o estoque sozinho.
- Nenhum pneu, nota, serviço ou lançamento é apagado. Os lançamentos do livro são imutáveis. Para corrigir, administrador ou
  gerente usa **Cancelar lançamento** (só o último do pneu, com motivo de 5 letras ou mais): o lançamento fica no histórico
  marcado "cancelado" com o motivo e quem cancelou, e o pneu volta à situação anterior. A Entrada não se cancela.
- Entrada de pneu novo **exige a nota fiscal** (número, fornecedor, data e foto/PDF quando o envio de arquivos está liberado,
  chave de 44 dígitos se informada). Vários pneus por nota, cada um com código e série próprios. Nota repetida (mesmo número
  e fornecedor, ou mesma chave) é recusada.
- Pneu que já existia entra por **Saldo inicial**, sem nota retroativa, direto em estoque ou já instalado num veículo.
- Instalação e retirada pedem responsável, quem instalou/executou, data e hora, km, posição, motivo e (quando liberado) foto.
  Retirada pede destino: estoque, manutenção, reforma ou descarte.
- Serviço de manutenção/reforma entra no **custo acumulado** do pneu e **não muda o valor de compra** da nota.
- Custo total do pneu = valor de compra + serviços. Custo por km só aparece depois de 1.000 km rodados. O custo do veículo
  reparte os serviços pelos km que cada pneu rodou naquele veículo.
- Preço de referência de mercado: botões abrem a busca (Mercado Livre, Google Shopping, Google) com marca + modelo + medida e o
  usuário registra o que achou (valor, fonte, link, data); o programa mostra menor, média e maior. Serve só para comparar e **nunca**
  substitui o valor da nota. (Busca automática de preço na internet exigiria um serviço pago e não foi feita.)
- Permissões: vê quem já vê o Combustível (administrador, gerente, estoquista, financeiro); lança administrador, gerente e
  estoquista; financeiro só consulta; cancelar só administrador e gerente.

## Relatórios (13) — ver na tela, imprimir/PDF e Excel, com os filtros pedidos

Inventário completo · Por caminhão · Em estoque · Instalados · Em manutenção ou reforma · Compras por período · Compras por fornecedor ·
Gastos por veículo · Histórico de cada pneu · Movimentações no período · Próximos do limite · Descartados · Custo total da frota.

## Alertas

Estoque baixo (mínimo por medida), desgaste elevado, manutenção necessária, fim da vida útil, inspeção pendente por veículo,
nota fiscal sem arquivo, comprovante de serviço pendente, pneu parado na reforma. Aparecem no Painel e em PENDÊNCIAS.

## Como foi feito (e por que não mexe no resto)

- Dois blocos novos no `app/jb-gestao.html`: `<style id="pneus-v256-css">` e `<script id="pneus-v256">` (antes do bloco `almoco-v160-css`).
- No menu: um item "Pneus" no grupo Controle e nos fixos do Combustível; quatro atalhos na Central de lançamentos.
- **Única linha de código antigo alterada**: o tratador de digitação do formulário genérico (`refrescar(k); const w = e.target.closest('.cmp') ...`)
  ganhou uma proteção contra elemento nulo, porque campos dependentes (veículo → posição) recriam o campo digitado. Não muda nenhum comportamento existente.
- Navegação só pelo `JBNAV`. Sem dados de pessoas no repositório.

## Como conferir

- `node scripts/verificar.mjs` (grupo `pneus`).
- `node scripts/construir.mjs && node scripts/testar-pneus.mjs`: no navegador, com banco fictício, cobre cadastro, saldo inicial, nota fiscal
  (com e sem arquivo), instalação, rodízio, retirada, manutenção, reforma, transferência, descarte, estoque, custos, alertas, inspeção, 13 relatórios,
  cancelamento, permissões por perfil, celular sem rolagem lateral e que nada foi apagado ou teve o valor de compra alterado.
- Antes de publicar foi feita a cópia de segurança nº 137 do banco (`select seg.fazer_copia()`).

## Reversão

Remover os dois blocos `pneus-v256` (script e estilo), o item `Pneus` do menu e os quatro atalhos, e a proteção no tratador do formulário genérico (opcional).
Os registros gravados em `clCtrl` com tipo `pn*` ficam no banco (não são lidos por mais nada) e podem ser apagados depois, se o dono quiser, só com pedido explícito.

## V258 · tudo na janela padrão e nada que prenda a tela no celular

Pedido do dono (14/12/2026, pelo celular): "o lançamento tem que ser padrão, igual o lançamento bonitinho" e "não consigo rolar
pra baixo / não consigo voltar".

- **Entrada com nota fiscal** agora é o lançamento padrão do programa (`#/pnNota/novo`, janela Vidro claro com partes numeradas,
  rodapé fixo com Cancelar e Salvar, X no topo, minimizar, desfazer). Os pneus da nota ficam na parte "Pneus da nota", um cartão
  por modelo, com foto obrigatória, série/DOT e preços de referência. As mesmas conferências de antes valem (marca, modelo, medida,
  quantidade, valor, séries sem repetir, foto). Ao salvar, a nota é gravada e cada pneu ganha código, foto, valor da nota e o
  lançamento de Entrada.
- **Preço de referência** (da ficha) também abre pelo lançamento padrão (`novoLanc('pnRef', …)`), voltando para a ficha.
- **Janelinhas do módulo** (posição do veículo, desenho dos pneus, alertas, motivo de cancelamento, preço dentro da nota) passam por
  `modalP`, que limita a altura à tela, rola por dentro e deixa a linha de botões colada no rodapé: antes a janela crescia além
  da tela, não rolava e o botão Voltar ficava fora de alcance.
- Os campos que dependem de outro (Pneu, Posição…) deixaram de aparecer dentro de uma caixa extra no Vidro claro.
- Em `salvarRegistro` o texto de erro virou à prova de campo sem `.msg` (campos internos de um bloco próprio).
- Testes: `scripts/testar-pneus.mjs` (81 conferências) abre a nota na janela padrão no tamanho do celular, rola até o fim com Salvar
  e Cancelar à vista, e confere que cada janelinha cabe na tela, tem o Voltar à vista e fecha.
