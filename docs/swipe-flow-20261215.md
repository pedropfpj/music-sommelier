# Fluidez do swipe no web app em 15 de dezembro de 2026

O pacote `20261215swipe25` mantém a decisão no momento de soltar a carta. Durante o arrasto, a opacidade de cada sinal acompanha a distância até o centro. Se o último evento trouxer uma posição diferente, uma carta já em movimento continua a partir dessa posição. Recuar até o centro cancela a escolha.

No iOS, a saída da própria carta usa a distância restante e a velocidade de soltura. Dura de 108 a 148 ms com a prévia atual tocando. Em navegadores que usam transformações, a troca de fonte pode começar depois do primeiro quadro da saída. Um temporizador de 46 ms cobre a falta desse quadro. Botões e reprodutores pausados mantêm a tentativa de tocar no mesmo gesto. Um reprodutor já vazio descarta os dados de propriedade da prévia sem iniciar outro carregamento.

## Comparação local com f13bc040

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
- `scripts/test-swipe-feedback-liveness.mjs` cobre 56 casos de falha, concorrência e controle do reprodutor. `scripts/test-swipe-natural-gesture.mjs`, `scripts/test-swipe-animation-lifecycle.mjs` e `scripts/test-single-playback-policy.mjs` verificam a posição final, o encerramento da animação e a troca de áudio.
