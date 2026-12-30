# Ponto fixo e leitura mais rápida (V376 · 30/12/2026)

Pedidos do dono: "deixe o ponto fixo lá, só pode sair com a senha" e "deixar mais rápido para ler o rosto; só acrescentar, não
mudar nada". Vale no aplicativo JB Ponto (`/ponto.html`) e no Ponto facial do JB ERP: é o mesmo bloco `ponto-facial-v126`.

## 1. A tela trava sozinha

- Abriu a câmera para marcar, a tela já fica travada. Antes era preciso ir em Menu › Travar a tela todo dia.
- Sair, destravar, abrir a gestão, cadastrar rosto e "Sair deste celular" pedem a senha do ponto (a mesma de sempre: fica embaralhada
  no banco, nunca em texto nem no código). Recarregar ou fechar e abrir de novo não destrava.
- No JB Ponto, o botão Voltar do celular não fecha mais a tela travada.
- Destravou com a senha e deixou a câmera aberta: trava de novo sozinha em 5 minutos.
- Não trava: o "Testar o reconhecimento", aparelho em que a câmera não abriu e sistema sem senha do ponto criada (ninguém fica preso).
- Gestão do ponto › Configurações › "Trava da tela do ponto": *Sempre travada* (padrão) ou *Só pelo Menu* (como era).
- **Limite:** uma página não segura o botão Início nem a troca de aplicativos do aparelho. Para isso, a "Fixação de app" do Android ou
  o "Acesso Guiado" do iPhone.
- No JB Ponto a senha é conferida no servidor: sem internet não dá para destravar.

## 2. Leitura mais rápida

| O que | Antes | Agora |
|---|---|---|
| Achar o rosto e calcular o código | duas olhadas, em duas imagens | uma olhada, na mesma imagem (`rapido`) |
| Fila atrás da pessoa | calculava o código de todos os rostos da imagem | só o da pessoa da frente |
| Alguém chega na frente da câmera parada | esperava a próxima olhada (0,4 s ou mais) | percebe o movimento e olha na hora |
| Aviso da pessoa anterior na tela | ninguém era lido até o aviso sumir (2,2 a 7 s) | já lê a próxima; o aviso fica pelo menos 1,1 s |

**Não mudou:** os limites de semelhança, a folga para o segundo mais parecido, as 2 ou 3 olhadas seguidas da mesma pessoa, a prova de vida
e o toque em CONFIRMAR MARCAÇÃO. O código do rosto é o mesmo (diferença medida: 0,0000), por isso ninguém precisa recadastrar.

Medição (`scripts/medir-ponto-facial.mjs`, mesmo computador de teste, sem placa de vídeo, câmera simulada):

| | V375 | V376 |
|---|---|---|
| Da pessoa chegar até o nome aparecer | 1,74 s | 1,14 s |
| Da confirmação de um até o nome do próximo | 4,0 s | 1,8 s |
| Pessoa trocada, marcação repetida ou perdida | 0 | 0 |

São tempos do computador de teste: o ganho no celular da portaria só se mede nele.

## 3. Testes e volta

- `testar-ponto-facial.mjs`, `testar-ponto-app.mjs`, `testar-ponto-app-cadastro.mjs`, `testar-ponto-iphone.mjs`, `testar-ponto-sem-internet.mjs`.
- Nenhuma migração e nenhum dado mudado pelo código. Voltar só a trava: a opção nas Configurações. Voltar tudo: "Reverter publicação".
