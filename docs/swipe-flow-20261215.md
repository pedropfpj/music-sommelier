# Fluidez do swipe no web app em 15 de dezembro de 2026

O pacote `20261215swipe25` mantém a decisão no momento de soltar a carta. Durante o arrasto, a opacidade de cada sinal acompanha a distância até o centro. Se o último evento trouxer uma posição diferente, uma carta já em movimento continua a partir dessa posição. Recuar até o centro cancela a escolha.

No iOS, a saída da própria carta usa a distância restante e a velocidade de soltura. Dura de 108 a 148 ms com a prévia atual tocando. Em navegadores que usam transformações, a troca de fonte pode começar depois do primeiro quadro da saída. Um temporizador de 46 ms cobre a falta desse quadro. Botões e reprodutores pausados mantêm a tentativa de tocar no mesmo gesto. Um reprodutor já vazio descarta os dados de propriedade da prévia sem iniciar outro carregamento.

## Comparação local entre f13bc040 e 3cba934a

Foram oito arrastos de mouse pelo Playwright em cada pacote, alternando os lados, no WebKit com tela móvel de 393 × 1100. Cada arrasto percorreu 112 px em oito passos. O teste usou o catálogo e a lógica de seleção do app, uma capa de teste e áudio WAV sintético para isolar a rede. As medições partiram de `pointerup` com amostragem em `requestAnimationFrame`.

| Mediana em milissegundos | Anterior | Atual |
| --- | ---: | ---: |
| Primeiro quadro observado | 64 | 14 |
| Primeiro deslocamento observado acima de 2 px em relação ao primeiro quadro | 126,5 | 70 |
| Próxima carta liberada para uma nova escolha | 64 | 70 |
| Próxima prévia em reprodução no player | 193 | 139,5 |
| Carta e texto novos com pelo menos 98% de opacidade e carta antiga removida | 364 | 199 |
| Maior intervalo entre amostras de cada transição | 97,5 | 55,5 |

A transição visual completa variou de 183 a 204 ms no pacote novo e de 352 a 489 ms no anterior. Os intervalos dependem da carga da máquina. A amostragem não mede diretamente o que o compositor exibiu entre dois quadros, a latência acústica ou o desempenho em um iPhone físico.

## Validação

- No WebKit com áudio real, foram cinco músicas por estilo em Hi-Tech, Rawstyle, Slambient, Psycore e Full-On Morning. As 25 prévias avançaram pelo menos três segundos, todas com capa. As 20 trocas incluíram dez curtidas e dez passadas, sem outro toque no play, faixas repetidas ou artistas principais repetidos.
- `scripts/test-web-swipe-motion.mjs` verificou o pacote no WebKit e no Chromium, incluindo geometria da carta, transição dos créditos, recuperação de falhas, movimento reduzido e reprodução automática com áudio de teste. Use `SONIC_SWIPE_BUNDLE=1` e passe `webkit` ou `chromium` como primeiro argumento.
- `scripts/test-web-swipe-intent.mjs` e `scripts/test-web-swipe-touch.mjs --bundle` verificaram 33 casos de intenção e dez casos de toque. O segundo usa entrada de toque do Chromium.
- `scripts/test-swipe-feedback-liveness.mjs` cobre 57 casos de falha, concorrência e controle do reprodutor. `scripts/test-swipe-natural-gesture.mjs`, `scripts/test-swipe-animation-lifecycle.mjs` e `scripts/test-single-playback-policy.mjs` verificam a posição final, o encerramento da animação e a troca de áudio.

## Verificação no Safari e ajuste de origem do artista

No iPhone 17 simulado com iOS 26.5, seis arrastos no pacote de movimento avançaram para seis novas prévias. As duas trocas mais lentas foram para “Dayz”, de Mathew Jonson, e “Wild Ones”, de FM-84. O app consultava a origem diretamente na primeira e pelo histórico do artista no catálogo na segunda.

As duas consultas resultaram no marcador “International”. A montagem da bandeira e do texto de acessibilidade disparava 5.408 chamadas a `Intl.DisplayNames.of` por escolha em português. A contagem foi reproduzida com os registros de `core.json` e `updateArtistOriginFlags`. O ajuste complementar reconhece o marcador sem atribuir uma bandeira e cobre na tabela local os demais nomes de país usados no catálogo. A verificação dos 8.011 registros com origem, incluindo 5.443 marcados como internacionais, não precisou enumerar regiões para converter os nomes em códigos.

Na primeira sessão após o ajuste, quatro trocas foram concluídas. No quinto toque, o Safari enviou um cancelamento antes de qualquer movimento. A faixa e a reprodução foram mantidas sem voto. Em nova sessão com toque inicial de 120 ms, quatro arrastos pela capa e dois pelo título completaram três curtidas e três passadas. O contador do áudio real avançou nas sete faixas de artistas distintos, sem outro toque no play. Os dois botões permaneceram ativos.

Nessa última sequência, o primeiro quadro observado com a nova capa veio em 353, 317, 365, 337, 454 e 421 ms após a soltura, com mediana de 359 ms. A função de montagem da recomendação levou de 26 a 33 ms. Duas consultas do marcador internacional ficaram abaixo de 1 ms. Essa amostra do simulador, sob carga e com músicas diferentes, não é uma comparação controlada com os tempos do WebKit acima.

## Carta e gesto na versão `20261215swipe26`

O gesto horizontal começa com 7 px no cartão principal do web app. A decisão continua dependendo da posição e da velocidade na soltura. Voltar ao centro cancela o gesto. A saída com a prévia tocando usa 104 a 126 ms na rota de toque do iOS. A saída por transformação usa 130 a 150 ms. Esses intervalos são durações programadas de animação. A troca de faixa também depende do navegador, da carga do dispositivo e da rede.

O app prepara até quatro opções entre as candidatas mais prováveis e conserva no cache as capas e os áudios que ainda podem ser usados. Cada voto continua a revalidar a escolha. A troca deixa a atualização das bandeiras e dos painéis para depois da animação, evita gravar o mesmo histórico duas vezes e sinaliza a espera no grupo de estilos.

A capa é exibida inteira, sem contorno, sombra nem indicador de reprodução sobre a imagem. O indicador fica junto ao estilo. O cartão mantém o crédito do artista e mostra a estimativa de andamento com o sinal ≈. As informações completas de andamento continuam acessíveis no texto alternativo do indicador e nos detalhes.

### Conferência local

- `test-web-swipe-refresh.mjs` verifica a identidade e o enquadramento da capa, a resposta atrasada da música anterior e o uso da imagem original se a versão maior falhar.
- `test-web-swipe-motion.mjs` usa áudio PCM silencioso com relógio de reprodução real. A suíte avalia animações, votos e passagem de uma gravação à próxima.
- Em sessões de teste, silencie a saída externa do navegador ou do simulador. O aplicativo considera uma prévia silenciada no próprio player uma escuta não confirmada, o que altera o teste de aprendizado.
- Em seis larguras entre 320 e 1.440 px, o WebKit apresentou seis imagens do catálogo vindas da Apple e do Bandcamp. Os testes de interface usaram essas capas e arquivos de áudio controlados em etapas separadas.
- O simulador iniciou, mas a abertura do Safari excedeu o limite de tempo. A verificação adicional da rota iOS com seis gestos sintéticos no WebKit confirmou a troca de faixa e a continuidade da reprodução. A validação no Safari de um iPhone continua pendente.

Em duas rodadas de oito arrastos por pacote no WebKit, a ordem dos pacotes foi invertida na segunda rodada. A mediana entre a soltura e o primeiro quadro com a nova faixa caiu de 177 para 115 ms. Para a carta completa, com título visível e sem a anterior, caiu de 293 para 195 ms. Sob carga variável do Mac, o maior tempo dessa segunda medida subiu de 397 para 609 ms. As 16 trocas na nova versão registraram uma decisão por gesto, sem repetição de gravação na mesma sequência. O teste usou áudio controlado e arrasto por mouse em janela móvel. A medição não estima o tempo real de rede de cada provedor.
