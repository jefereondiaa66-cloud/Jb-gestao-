# Ponto facial · visual novo e auditoria (V273 · 21/12/2026)

Pedido do dono: auditoria completa do Ponto Facial e evolução da experiência, com a fluidez do Face ID da Apple
como referência, sem prometer o que a câmera comum não faz. Este documento é o relatório da entrega.

**Situação:** está na branch `claude/zealous-curie-igaa1x`. **Não foi publicado** na nuvem nem no Claude. Nenhum dado
do banco foi alterado (só consultas de contagem).

## 1. Diagnóstico inicial (comprovado no código e no banco)

O módulo já era completo (V126, V127, V163 e V260; ver `docs/ponto-facial-v126.md`):

| Item | O que existe |
|---|---|
| Arquivos | `app/jb-gestao.html` (blocos `ponto-facial-v126-css` e `ponto-facial-v126`, mais as camadas `vidro-dp*`), `nuvem/jb-nuvem.js`, `nuvem/_headers`, migrações `seg_rostos`, `seg_ponto_marcacoes` e `seg_ponto_privilegios`, `scripts/testar-ponto-facial.mjs` |
| Telas | `#/pontoFacial` (câmera do funcionário e modo teste) e `#/pontoGestao` (Controle do dia, Pontos do funcionário, Cadastro facial, Histórico, Relatórios, Implantação, Configurações, Auditoria) |
| Biblioteca | face-api 1.7.15 (modelos abertos), baixada do jsDelivr; roda no aparelho, fora da tela (Web Worker), com a placa de vídeo |
| Câmera | abre só com toque, 1280 × 720, traseira por padrão; reabre sozinha se cair; solta ao sair |
| Identificação | código de 128 números por rosto; aceita só dentro do limite (0,48 ou 0,44) e com folga de 0,07 para o segundo mais parecido, em 2 ou 3 olhadas seguidas |
| Marcação | só com o toque em CONFIRMAR MARCAÇÃO; código fixo por pessoa, dia e tipo; o banco recusa repetição, alteração e exclusão; NSR, hora do servidor e encadeamento |
| DP | no registro definitivo, lança no Diário (só campo vazio); na fase de testes, fica só no ponto |
| Nuvem | precisa de internet para gravar; sem internet avisa e não grava (não há fila local) |
| Permissões | celular do ponto (só câmera), responsável pelo ponto, administrador/RH/DP/gestor |

Números do banco em 21/12/2026 (contagens, sem dados de pessoas): 38 cadastros faciais ativos, todos com 5 capturas;
**só 2 com termo de ciência registrado**; senha do ponto criada; **7 marcações ao todo** (3 pessoas, 3 dias, de 24 a
27/11/2026, todas na fase de testes; 6 pela câmera da frente); nenhum teste de reconhecimento e nenhuma falha
registrados. Configuração no padrão (fase de testes).

Problemas encontrados:

1. A tela do funcionário não tinha a identidade pedida (logotipo, situação do terminal, rodapé com câmera e
   internet) e o aro só tinha três estados (branco, amarelo, verde).
2. O cartão do nome cobria o rosto na tela deitada.
3. Um som só para erro e para aviso; sem controle de volume.
4. Sem internet, a pessoa só descobria ao tentar confirmar.
5. Depois da confirmação, a tela ficava 3,5 s parada antes de aceitar a próxima pessoa.
6. O medidor de desempenho antigo não existia mais na `main`, e os tempos do aparelho real não apareciam em lugar nenhum.
7. Hipótese (não comprovada, depende do aparelho): a lentidão relatada na abertura vem da primeira carga do
   reconhecimento (biblioteca e modelos, cerca de 8 MB, mais a preparação da placa de vídeo) e de aparelho que não
   consegue rodar o reconhecimento fora da tela. No teste automático **não houve travada nem aumento de memória** em 100
   leituras seguidas, nem antes nem depois.

## 2. O que mudou (só aparência, frases, sons e medição)

| Mudança | Detalhe |
|---|---|
| Visual novo da tela do ponto | Fundo escuro, azul-petróleo, logotipo da Concretiza, título, relógio, dia da semana e data; situação do terminal (Pronto, Lendo, Registrando, Atenção, Sem internet, Câmera indisponível); rodapé com câmera, internet e código do terminal |
| Aro com etapas | espera (pulso leve), rosto detectado (amarelo), analisando (arco girando), identificado (verde), ponto registrado (círculo verde com o ✓ e a hora), atenção (amarelo, com !), erro e câmera indisponível (vermelho, com ✕). Sempre com ícone e texto, nunca só a cor |
| Cartão do nome | Na tela deitada vai para a direita e o rosto com o aro vão para a esquerda; em pé, o rosto sobe. O rosto não fica mais coberto |
| Frases | "Posicione seu rosto", "Centralize seu rosto", "Aproxime-se um pouco", "Afaste-se um pouco da câmera", "Melhore a iluminação", "Analisando…", "Leitura não concluída", "Ponto registrado com sucesso", "Pronto para o próximo." |
| Registro não confirmado | Selo "Não confirmado", "Sua marcação ainda não foi registrada." e a orientação do registro sem reconhecimento. Faixa fixa de "Sem internet" antes mesmo de tentar |
| Sons | Confirmado (duas notas subindo, só depois de gravado), atenção (uma nota suave) e erro (duas notas descendo). Volume em Configurações: sem som, baixo, médio, alto |
| Fila | A confirmação comum fica 2,2 s na tela (era 3,5 s). Registro sem reconhecimento e marcação de outro dia continuam 3,5 s |
| Cadastro facial | Mesmo visual, com "Captura 2 de 5" |
| Implantação | Quadro "Desempenho neste aparelho": abertura da câmera, do rosto até o nome, cada olhada, onde roda o reconhecimento e quedas. Nada é gravado |
| Volta fácil | Configurações › "Visual da tela do ponto" = Anterior devolve a tela exatamente como era |

O que **não** mudou: reconhecimento (biblioteca, limites, folga, olhadas), quem é identificado, o toque em CONFIRMAR
MARCAÇÃO, o que é gravado, o Diário do DP, jornadas, horas extras, faltas, banco de horas, relatórios, permissões,
cadastros faciais e marcações já feitas. Nenhuma migração de banco.

O código do terminal (por exemplo `T-P4YF`) é sorteado e guardado no próprio aparelho; aparece só na tela e ainda
não é gravado na marcação (isso depende de autorização, ver pendências).

## 3. Arquivos alterados

| Arquivo | Motivo |
|---|---|
| `app/jb-gestao.html` | Bloco novo `ponto-facial-v273-css` e ajustes no bloco `ponto-facial-v126` (tela, frases, sons, situação do terminal, configurações de volume e visual, quadro de desempenho) |
| `scripts/testar-ponto-facial.mjs` | Frases novas e espera de 0,8 s antes de cada foto de tela (as animações terminam) |
| `scripts/medir-ponto-facial.mjs` | Novo: medição de desempenho e de uso seguido |
| `.gitignore` | Arquivo temporário do medidor |
| `docs/ponto-facial-v273.md` | Este relatório |

## 4. Testes feitos e resultados

Ambiente: Chromium sem tela, **sem placa de vídeo e com câmera simulada** mostrando fotos de rostos de exemplo; banco
simulado. Não é o aparelho da portaria.

| Teste | Resultado |
|---|---|
| `node scripts/verificar.mjs` | 184 de 184 |
| `node scripts/testar-ponto-facial.mjs` (ponta a ponta: câmera, cadastro, identificação, rejeição, confirmação, sequência, duplicidade, relatórios, permissões, MEI, celular, tablet e computador) | 116 conferências, nenhuma falha, antes e depois |
| `node scripts/medir-ponto-facial.mjs` (100 leituras seguidas + 12 marcações) | Sem pessoa trocada, sem marcação repetida ou perdida, câmera solta ao sair, nenhum erro de programa |

| Indicador (neste computador de teste) | Antes | Depois | Resultado |
|---|---|---|---|
| Abertura da câmera (câmera simulada) | 84 ms | 78 ms | Igual. **Não vale como medida do aparelho real** |
| Primeira carga do reconhecimento | 8,1 s | 8,8 s | Igual (é o que mais pesa na primeira abertura) |
| Identificação (rosto aparece até o nome), média de 100 | 1,58 s | 1,65 s | Igual, dentro da variação. Meta de 1 s **não atingida sem placa de vídeo** |
| Identificação, pior caso | 2,55 s | 2,57 s | Igual |
| Confirmação (toque até "registrado") | 67 ms | 71 ms | Igual (banco simulado; no real depende da internet) |
| Troca de funcionário (confirmado até o nome do próximo) | 5,0 s | 4,2 s | Melhorou 0,8 s. Meta de 2 s **não atingida** |
| Memória da tela no início / depois de 100 | 20,0 / 17,0 MB | 19,4 / 17,0 MB | Estável, sem vazamento |
| Travadas da tela (tarefas longas) em 100 leituras | 0 | 0 | Nenhuma |
| Câmeras ligadas ao sair | 0 | 0 | Certo |

Por que a troca não chega a 2 s: a tela de confirmado (2,2 s) e a leitura do próximo rosto (cerca de 1,6 s aqui)
acontecem uma depois da outra, e ainda há o toque em CONFIRMAR. Chegar perto de 2 s exige mudança de funcionamento
(pendência 2).

Não foi testado (precisa do aparelho e de pessoas de verdade): pouca luz real, boné, EPI, barba, óculos, alturas
diferentes, duas pessoas, internet instável de verdade, uso de um turno inteiro, som no alto-falante do aparelho.

## 5. Referência do Face ID (o que dá e o que não dá)

Princípios aproveitados: orientar pelo aro, uma instrução curta por vez, retorno imediato com imagem, som e vibração,
cadastro guiado em vários ângulos, modelo guardado só como números, alternativa quando o rosto não funciona.

Fora do alcance de uma câmera comum: mapa de profundidade por infravermelho (TrueDepth), leitura no escuro,
resistência a fotografia e a tela de celular, a taxa de "1 em 1.000.000" que a Apple declara e a adaptação automática a
mudanças de aparência. Aqui a prova de vida é só o piscar, e o próprio sistema diz que não é infalível.

Fontes: páginas de suporte da Apple 102381 e 108411 (lidas por resumo de busca em 21/12/2026; o acesso direto ao
site da Apple não estava liberado neste ambiente).

## 6. Pendências (dependem de autorização, equipamento ou validação)

1. **Publicar** na nuvem e no Claude.
2. **Fila mais rápida**: ler o próximo rosto enquanto a confirmação ainda está na tela, e/ou registrar sem o toque
   em CONFIRMAR. A segunda muda a regra "nada automático" e o item "marcação só com a confirmação do trabalhador" do
   quadro legal: precisa de decisão do dono e, antes, do contador ou advogado.
3. **Gravar o terminal na marcação** e mostrar terminais e falhas por terminal no painel do DP (muda o que é guardado).
4. **Guardar a biblioteca e os modelos no próprio site**, em vez do jsDelivr, e aquecer antes de abrir a câmera:
   reduz a espera da primeira abertura e tira a dependência de um serviço externo.
5. **Fila local para falta de internet**: hoje sem internet não grava. Guardar no aparelho e enviar depois muda a
   arquitetura de sincronização: só com plano aprovado.
6. **Termo de ciência (LGPD)**: 36 dos 38 cadastros estão sem termo registrado. É o item mais urgente de conformidade.
7. **Biblioteca mais nova** (Human, do mesmo autor, com detecção de fotografia): exigiria recadastrar os rostos.
   Só com autorização e teste lado a lado.
8. **Medir no aparelho real**: abrir o ponto no tablet da portaria, fazer leituras e anotar o quadro "Desempenho
   neste aparelho" da aba Implantação. Usar o "Testar o reconhecimento" com cada funcionário (hoje há zero testes).
9. **Portaria 671/2021**: continua valendo o quadro "Situação legal": o sistema não é um REP-P registrado.

Recomendações para a portaria (sem compra de nada): câmera na altura dos olhos (cerca de 1,50 a 1,60 m, com leve
inclinação para atender alturas diferentes), luz de frente para o rosto e nunca janela ou portão claro atrás da
pessoa, proteção contra poeira e limpeza da lente toda semana, marca no chão a um braço de distância, aparelho
sempre na tomada e com a tela travada.

## 7. Como voltar à versão anterior

- **Só a aparência, na hora, sem programador:** Gestão do ponto › Configurações › "Visual da tela do ponto" = Anterior.
- **Antes de publicar:** basta não publicar; a `main` está intacta (commit `aeb90ef`).
- **Depois de publicado:** GitHub › Actions › "Reverter publicação" (procedimento do JB CORE).
- Não há nada a desfazer no banco: nenhuma migração e nenhum dado alterado. As duas configurações novas (`volume` e
  `visual`) só passam a existir se alguém as alterar na tela.

## 8. Correções de câmera e de demora (V274 · 21/12/2026)

Reclamação do dono depois da entrega: "fica trocando de câmera e demora muito". Causas achadas no código:

| Causa | Correção |
|---|---|
| O aparelho só lembrava a câmera escolhida por 12 horas; no dia seguinte abria de novo a traseira (o padrão) e era preciso trocar toda vez. No banco, 6 das 7 marcações foram pela câmera da frente | Cada aparelho passa a lembrar a câmera escolhida até alguém trocar de novo |
| Quando a câmera estava ocupada por um instante, o aparelho esquecia qual era a câmera certa e, em celular com várias lentes, podia abrir outra | Nesse caso espera 0,3 s e tenta a mesma câmera de novo; só esquece se ela não existir mais |
| Entre uma olhada e outra do reconhecimento havia uma pausa do tamanho da própria conta (cerca de 0,5 s), mesmo com a conta rodando fora da tela | Com o reconhecimento fora da tela, a olhada seguinte vem logo (0,07 s). Continuam sendo 2 ou 3 olhadas seguidas, com os mesmos limites |
| O reconhecimento só começava a carregar depois do toque em "Abrir a câmera" | Começa a carregar já na tela de entrada do ponto |
| Quem entrou por "Testar o reconhecimento" ficava preso no modo de teste (nada é registrado) | Menu da tela › "Sair do teste e marcar o ponto" |

Medição no mesmo computador de teste (sem placa de vídeo, câmera simulada), 100 leituras:

| Indicador | V273 | V274 |
|---|---|---|
| Do rosto na tela até o nome (medida do próprio programa) | 1,16 s | 0,67 s |
| Identificação medida de fora, média / pior caso | 1,65 s / 2,57 s | 1,32 s / 2,44 s |
| Troca de funcionário | 4,2 s | 4,1 s |
| Pessoa trocada, marcação repetida ou perdida | 0 | 0 |

`verificar.mjs` 184 de 184; `testar-ponto-facial.mjs` 116 conferências sem falha. Continua valendo: tempos do aparelho real
só medindo nele (aba Implantação › "Desempenho neste aparelho").

## V275 (21/12/2026): leitura no iPhone

- No iPhone/iPad o reconhecimento usa o processador (WebAssembly) fora da tela, não a placa de vídeo. Nos outros aparelhos, a placa de vídeo continua primeiro e o processador é a reserva.
- Biblioteca, modelos e motor saem do próprio site (`nuvem/rosto` → `/rosto-1.7.15/`); o jsDelivr é a reserva.
- Cada tentativa de preparo tem prazo; a tela mostra o andamento e, se nada abrir, avisa.
- Rosto não achado na olhada comum: clareia a imagem e procura em outros tamanhos. Os limites que dizem de quem é o rosto não mudaram.
- Teste: `node scripts/testar-ponto-iphone.mjs` (Chromium imitando iPhone sem placa de vídeo; não é um iPhone de verdade).

## V279 (21/12/2026): marcação sem internet

- Toda marcação é guardada no aparelho (`localStorage`, chave `jb-ponto-fila:`) antes de ser enviada e só sai quando o banco confirma. A foto pequena vai junto.
- Envio automático a cada 15 s, quando a internet volta e quando a página abre. Reenviar o mesmo registro não duplica (gatilho `seg.ponto_proteger`).
- Outro aparelho já tinha a mesma marcação: a segunda entra separada (`rep`), pendente de conferência, sem mudar o dia.
- Relógio do aparelho diferente do servidor por mais de 2 minutos: evento `relogio`, pendente de conferência.
- A página precisa já estar aberta: sem internet não dá para abrir nem entrar. Sessão vencida (2 h sem contato com o servidor, 12 h no total): envia depois do novo login.
- Teste: `node scripts/testar-ponto-sem-internet.mjs`.
