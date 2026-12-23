# Cadastro facial guiado, com orientação por voz (V299 e V300 · 22/12/2026)

Pedido do dono: o cadastro facial do Pessoal/DP parava na etapa de virar a cabeça. Investigar a causa antes de mexer,
corrigir, guiar o cadastro por etapas com orientação por voz, não deixar a tela presa e não afrouxar as conferências.
Este documento é o relatório da entrega.

**Situação:** V299 publicada em 22/12 às 19:14, na nuvem e no artifact do Claude (cópia de segurança `seg.copias` 163
antes). V300 enviada para a nuvem em 22/12 às 21:30, a pedido do dono ("Publica na nuvem"), com nova cópia de
segurança antes. O artifact do Claude continua na V299 até o dono pedir (a diferença entre as duas versões é só no
cadastro facial, que é feito pela nuvem). Nenhum dado do banco foi alterado e nenhuma migração foi aplicada.

**O que ainda não está comprovado:** o uso em aparelho de verdade, com gente de verdade. Tudo abaixo foi conferido com
câmera simulada e com filmagens públicas de pessoas reais virando a cabeça (seção 6). Os 11 cadastros feitos na noite
de 22/12 (19:09 a 19:33) saíram pela tela antiga, que continuava aberta nos aparelhos. Um celular Android abriu a V299
às 20:09 e ficou cerca de um minuto e meio; até as 21:15 não havia cadastro concluído nem falha registrada pela tela
nova.

## 1. Causa raiz

O cadastro antigo **nunca acompanhou o movimento da cabeça**. Depois da primeira captura a tela dizia "vire o rosto um
pouco para um lado" e só esperava uma imagem com nota de detecção de pelo menos 0,6 e parecida (distância até 0,6) com
a primeira captura. Não media para que lado a cabeça estava, não tinha prazo, não tinha tela de falha e não registrava
nada.

Consequência: quem virava a cabeça além do que o reconhecimento aguenta ficava para sempre alternando entre "Rosto
encontrado. Fique parado…", "O rosto mudou" e "A imagem não ficou boa". Quem virava só um pouquinho concluía. Por isso
o problema parecia aparecer e sumir.

Como foi comprovado:

- Reproduzido com câmera simulada na versão de 22/12 (V298), na de 21/12 (V274) e na de 25/11 (V163, a dos primeiros
  cadastros): as três ficam presas do mesmo jeito. A função do cadastro (`passoCad`) é a mesma desde a V126, só com
  mudanças de aparência. **Não é regressão de uma atualização recente**, é uma falha de projeto que sempre existiu.
- A mudança de detecção da V275 foi medida e não piorou o cadastro.
- No banco: os 38 cadastros anteriores são de 12 a 27/11; em 22/12 foram feitos 11 pela tela antiga em 25 minutos,
  todos com 5 capturas. Isso combina com a causa: a tela antiga conclui quando a pessoa vira pouco.
- Limite honesto: as tentativas que ficaram presas nos aparelhos não aparecem em lugar nenhum, porque a versão antiga
  não registrava falha de cadastro. A partir da V299 toda falha fica registrada.

## 2. Arquivos e funções alterados

| Arquivo | O que mudou |
|---|---|
| `app/jb-gestao.html`, bloco `ponto-facial-v126` | Motor fora da tela: olhada nova `pose` (maior rosto com os 68 pontos, sem o código do rosto) e os pontos também na olhada `ver`. Funções novas `pose`, `giro`, `giroReal`, `encolhe`. Cadastro refeito: `ETAPAS`, `PRAZO`, textos, `entrarEtapa`, `concluirEtapa`, `poseDaEtapa`, `passoCad`, `falhaCad`, `reiniciarCad`, `corpoCad`, `abrirCadastro`, `salvarCad`, `firmarDica`, `dicaCad`. Voz: `escolherVoz`, `prepararVoz`, `falar`, `calar`, `alternarVoz`. Relatório de falhas: a falha de cadastro aparece separada e não entra na conta das falhas de identificação |
| `app/jb-gestao.html`, estilo `cadastro-facial-v299-css` | Barra de andamento, 7 etapas com marca de concluída, setas de direção, painel de falha, tela em pé e deitada. Nomes começados por `pzc-` (não colidem com outros setores) |
| `scripts/lib/rosto-virado.mjs` (novo) | Simulador para os testes: cabeça virando a partir de uma foto de frente e fotografia plana girada |
| `scripts/testar-cadastro-facial.mjs` (novo) | 63 conferências do cadastro guiado |
| `scripts/testar-ponto-facial.mjs`, `scripts/testar-ponto-iphone.mjs` | O cadastro do teste passa a virar a cabeça; cadastro guiado também na imitação do iPhone |
| `scripts/verificar.mjs` | Conferência nova do cadastro guiado |
| `.github/workflows/verificar.yml` | Trabalho separado `cadastro-facial` |

Não mudou: a leitura da tela do ponto e do JB Ponto (quem é identificado, limites, folga), marcações, jornada, Diário
do DP, permissões, banco de dados. Os cadastros antigos continuam valendo como estão (não é preciso refazer).

## 3. Como o cadastro funciona agora

Sete etapas, com barra de andamento, marca de concluída e instrução escrita sempre na tela:

| Etapa | A tela pede | Passa quando |
|---|---|---|
| 1 Posição | Posicione o rosto dentro da área indicada | Um rosto só, no meio, de tamanho certo |
| 2 Frente | Olhe diretamente para a câmera | Rosto de frente; 1ª captura |
| 3 Centro | Mantenha a cabeça centralizada | De frente e parado; 2ª captura (fixa a posição de frente daquela pessoa) |
| 4 Esquerda | Movimente a cabeça para a esquerda | Giro medido entre 0,11 e 0,34 para aquele lado; 3ª captura |
| 5 Direita | Movimente a cabeça para a direita | O mesmo para o outro lado; 4ª captura |
| 6 Retorno | Retorne à posição central | A menos de 0,07 da posição de frente, parado; 5ª captura |
| 7 Concluir | Concluindo o cadastro facial | Grava as 5 capturas (só os códigos, nenhuma foto) |

O "giro" é o desvio da ponta do nariz em relação ao meio dos olhos, dividido pela distância entre os olhos (função
`giro`). Na filmagem real, 0,11 é perto de 13 graus e 0,34 perto de 35 graus.

Regras que protegem o cadastro:

- **Qualquer lado primeiro.** Quem confunde esquerda com direita não fica preso: o lado que aparecer primeiro vale, e a
  tela pede o outro. Com a câmera de trás (padrão), a tela avisa que é a esquerda de quem está diante da câmera.
- **Toda etapa tem prazo** (20 a 25 s). Se não der, a leitura para e aparece o motivo, com Tentar de novo (mantém as
  capturas feitas), Reiniciar e Cancelar. Rosto sumido por 8 s também para. Três tentativas na mesma etapa: a tela
  recomenda recomeçar. A falha vai para o registro (`pontoEventos`, tipo `falha`, motivo `cadastro`), com etapa, causa
  e medidas, sem imagem.
- **Cadastro incompleto nunca é gravado.** Saiu o botão "Salvar com 3 capturas". "Capturar agora" adianta a captura,
  mas não dispensa a posição da etapa.
- **Fotografia não cadastra.** Foto parada não passa da etapa de virar. Foto girada diante da câmera também não: o
  nariz quase não anda e os olhos se aproximam demais (`giroReal`). V300: a conta usa duas alturas do rosto, até o
  nariz/lábio e até o queixo, e vale a que mexeu menos (`encolhe`), para não recusar quem vira a cabeça falando ou
  sorrindo.
- **As conferências de antes continuam:** nota mínima da imagem (0,6), mesma pessoa em todas as capturas (0,6), aviso de
  rosto parecido com outro cadastro, termo de ciência.
- **Depois de salvar**, captura opcional com boné, capacete ou óculos do trabalho (6ª captura).

Ajustes da V300, vindos do teste com filmagem real:

1. Prova de movimento com as duas alturas do rosto (acima).
2. "Fique parado" com folga proporcional ao intervalo entre as olhadas. Em aparelho lento (uma olhada a cada 0,6 s), a
   folga fixa deixava a etapa de retorno em "Fique parado por um instante" até o prazo acabar.
3. A orientação curta fica pelo menos 0,9 s na tela. Com a leitura oscilando perto de um limite, o texto trocava várias
   vezes por segundo.
4. Aviso de qual é a esquerda quando a câmera é a de trás.

## 4. Orientação por voz

- Voz do próprio aparelho (`speechSynthesis`), em português do Brasil, velocidade 0,96, escolhendo a melhor voz
  instalada (as naturais primeiro). Nada é baixado e nada sai do aparelho.
- Uma fala por vez. A instrução da etapa interrompe a anterior; a orientação curta ("Vire um pouco mais") nunca fala por
  cima, espera a etapa assentar e não se repete em seguida (12 s para a mesma frase).
- A troca de etapa espera a frase terminar (de 0,5 a 2,6 s).
- Botão de ligar e desligar na tela do cadastro; a escolha fica guardada no aparelho. Desligada, ou em aparelho sem voz
  em português, tudo continua escrito e o cadastro funciona igual.
- Celular só deixa a página falar depois de um toque: a voz é preparada no toque que abre o cadastro.

Frases: "Posicione seu rosto em frente à câmera.", "Olhe diretamente para a câmera.", "Mantenha o rosto parado.",
"Movimente lentamente a cabeça para a esquerda.", "Agora, movimente a cabeça para a direita.", "Retorne à posição
central.", "Cadastro facial realizado com sucesso.", "Não foi possível concluir o cadastro. Tente novamente."

## 5. Diagnóstico técnico pedido

| Item | Achado |
|---|---|
| Inicialização da câmera | Sem defeito. Agora, sem permissão ou sem câmera, o cadastro para e explica em vez de insistir |
| Carregamento dos modelos | Sem defeito. O modelo dos pontos do rosto já era carregado; só não era usado para o giro |
| Pontos do rosto | Funcionam. Passaram a voltar do motor para a tela |
| Rastreamento da cabeça | **Não existia.** É a causa raiz |
| Sensibilidade e limites | Antes: só nota 0,6 e distância 0,6. Agora: faixas de giro medidas em filmagem real (seção 6) |
| Transição entre etapas | Antes: uma contagem de capturas. Agora: 7 etapas com estado próprio |
| Processamento de quadros | Olhada leve do giro: 50 a 70 ms no motor do processador, 300 a 700 ms com placa de vídeo simulada |
| Temporizadores | **Não havia prazo.** Agora toda etapa tem |
| Estados internos e eventos duplicados | Um laço só por vez (`rodando`/`denovo`); toques repetidos em "Capturar agora" viram um pedido |
| Memória e processador | 3 minutos seguidos de leitura: memória do programa de 8,2 para 8,4 MB; navegador inteiro estável depois do primeiro minuto; cerca de 60% de um núcleo enquanto lê |
| Regressões recentes | Nenhuma: V163, V274 e V298 se comportam igual |
| Celular e computador | Conferido em 6 tamanhos de tela e na imitação do iPhone (motor do processador). Aparelho real: pendente |

## 6. Testes e resultados

Programa de verdade num navegador de teste, com banco simulado. Nada disso usa aparelho real.

| Teste | Resultado |
|---|---|
| `node scripts/verificar.mjs` | 195 de 195 |
| `node scripts/testar-cadastro-facial.mjs` | 63 de 63 |
| `node scripts/testar-ponto-facial.mjs` | 119 de 119 |
| `node scripts/testar-ponto-iphone.mjs` | 9 de 9 |

O que as 63 conferências do cadastro cobrem, na ordem da lista pedida: cadastro de funcionário novo; duas pessoas em
sequência; cabeça para os dois lados em qualquer ordem; posição central; voz (ordem, português, velocidade, liga e
desliga, sem repetir, sem falar por cima); voz na mesma etapa da tela; cancelar, reiniciar e Esc sem mexer no cadastro
que já existia; falha de iluminação; perda temporária do rosto; 6 tamanhos de tela, em pé e deitada; identificação das
duas pessoas depois do cadastro. E ainda: foto parada e foto girada não cadastram; prazo com painel de falha e
registro; virar pouco e virar demais; lado repetido; câmera sem permissão; rosto parecido com outro cadastro; captura
opcional com acessório.

### Filmagem de pessoas reais

As fotos de exemplo são paradas, e a cabeça virando do teste acima é fabricada. Para conferir a leitura do giro com
gente de verdade, usei três filmagens públicas de pesquisa (dados de teste do OpenCV, sequências Dudek, David e
FaceOcc2), recortadas em volta do rosto como uma câmera fixa. Elas ficaram só na máquina de teste: **não entram no
repositório**.

Medição quadro a quadro (573 quadros da primeira pessoa):

- De frente, o giro fica entre 0,00 e 0,05. Virando, vai a 0,15 a 0,30. Quase de perfil, 0,54.
- Com a cabeça virada dentro da faixa aceita: nota de detecção acima de 0,6 em 96 a 99% dos quadros e distância até 0,6
  para a captura de frente em 94 a 98%.
- Prova de movimento: só o queixo (V299) passou 100% dos giros reais, mas com folga zero em alguns quadros. Só
  nariz/lábio recusaria até 24% dos giros de quem sorriu na captura de frente. Com as duas (V300): 100%, folga mínima
  de 0,04.

Cadastro de ponta a ponta com a filmagem na câmera simulada, na velocidade real, nas duas versões (aparelho rápido:
uma olhada a cada 0,15 s; aparelho lento: uma a cada 0,6 s):

| Filmagem | V299 rápido | V299 lento | V300 rápido | V300 lento |
|---|---|---|---|---|
| Pessoa 1, séria, de óculos | Concluiu em 19 s | 35 s | 21 s | 43 s |
| Pessoa 1, sorrindo, giros rápidos e grandes | 22 s | 40 s | 21 s | 36 s |
| Pessoa 2, câmera ruim e luz mudando | 24 s | 63 s | Parou na esquerda | 49 s |

O tempo muda de uma rodada para outra (depende de em que quadro cada olhada cai). O que os números mostram:

- Nos casos claros (pessoa 1) as duas versões concluem sempre: cerca de 20 s em aparelho rápido, 35 a 43 s em lento.
- Na pessoa 2 a filmagem tem a cabeça só um pouco virada para a esquerda (leitura de 0,06 a 0,13, na beira do
  mínimo de 0,11). Repetido em aparelho rápido, a V299 concluiu 3 de 4 vezes e a V300 2 de 4. Quando não conclui, a
  tela pede "Vire mais um pouco", o prazo acaba e aparece "Não identifiquei o movimento para a esquerda": é o
  comportamento certo para quem não vira o bastante, nas duas versões. Nenhuma rodada ficou presa.
- Aparelho lento com câmera ruim: a V299 concluiu em 63 s, no limite do prazo da etapa de retorno (numa rodada da
  versão de trabalho, antes do ajuste 2, o prazo acabou em "Fique parado por um instante"). Com o ajuste 2, 49 s.
- Depois de cada cadastro concluído, a mesma pessoa foi reconhecida em outros momentos da filmagem: 28 de 30
  conferências na V299 e 24 de 25 na V300 (as que falharam ficaram a 0,49 de distância, logo acima do limite).

Fotografia parada, com os mesmos rostos reais:

- **Girada no plano, como um volante, de 10 a 40 graus (24 tentativas):** nenhuma contou como cabeça virada.
- **Com um lado do rosto coberto** por uma faixa lisa, como mão ou papel (18 tentativas): com 15% do rosto coberto,
  nenhuma contou; com 30% ou mais (um olho tampado), **4 de 12 contaram como cabeça virada**. Os pontos do lado
  coberto são "adivinhados" pelo modelo e puxam a medida. É um furo conhecido da conferência (seção 7, item 4).

## 7. Limites e pendências

1. **Teste em aparelho real, com pessoa real.** É o que falta para dar a correção por comprovada. Se parar em alguma
   etapa, a tela diz qual, e a falha fica em Ponto › Auditoria com as medidas do momento.
2. **Os aparelhos precisam atualizar.** Quem está com a tela aberta continua na versão antiga até tocar em "Atualizar
   agora" no aviso de versão nova, ou fechar e abrir o programa. A tela do ponto não se atualiza sozinha.
3. **A voz não foi ouvida.** O teste confere o que é mandado falar, em que ordem e com que configuração. O som depende
   da voz instalada em cada aparelho.
4. **A prova de movimento não é prova de vida certificada.** Ela barra a foto parada, a foto girada diante da câmera e
   a foto girada no plano. **Não barra tudo:** uma foto com um lado do rosto tampado, primeiro de um lado e depois do
   outro, enganou a leitura em 4 de 12 tentativas; e um vídeo de alguém virando a cabeça, mostrado numa tela, passaria
   (nenhuma conferência por câmera comum resolve isso). Antes da V299 não havia conferência nenhuma: a tela antiga
   aceitava uma foto parada. Reforço possível, a decidir com o dono: exigir os dois olhos visíveis em cada captura. O
   custo é recusar mais gente em lugar de luz ruim (um lado do rosto na sombra), por isso não entrou sem teste em
   aparelho real.
5. **Rosto meio coberto ou cabeça muito inclinada para o ombro**, numa pessoa de verdade, também pode dar leitura de
   giro sem ela virar. Não atrapalha o cadastro de quem segue a instrução.
6. **Verificação automática do GitHub.** Está vermelha há mais de uma semana por passos de outros setores. O envio da
   V299 fez o passo "Ponto facial" falhar logo no começo: o simulador de cabeça virando não achava quadros naquele
   computador. A V300 troca a escolha por uma busca, com o motivo impresso quando não serve. Só o próximo envio diz se
   resolveu lá.

## 8. Como voltar atrás

Nada no banco precisa ser desfeito: não houve migração e nenhum registro foi alterado.

- **Nuvem:** GitHub › Actions › "Reverter publicação", para o commit da V298 (`4aa5e17`) ou da V299 (`a78d6c1`). Nunca
  o rollback manual do Netlify.
- **Claude:** republicar `saida/claude.html` construído a partir do mesmo commit.
- **Dados:** `seg.copias` 163 (antes da V299); nova cópia antes de publicar a V300. Os cadastros gravados pela tela
  nova têm o campo `roteiro: 'guiado'`; continuam válidos na versão antiga.
