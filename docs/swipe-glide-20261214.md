# Continuidade do swipe de faixas no iPhone

Em 14 de dezembro de 2026, a versão web `20261214swipe24` foi publicada em [sonicsearch.app](https://sonicsearch.app). O [registro de validação](swipe-glide-20261214.validation.json) inclui o commit, os hashes dos arquivos e os resultados dos testes.

## O que mudou

No Safari do iPhone, quando a prévia direta está tocando no reprodutor ativo, a carta original continua o movimento ao soltar. Antes, o navegador copiava a carta e suas propriedades visuais e começava a trocar a fonte de áudio antes de exibir o primeiro quadro da saída.

O aplicativo registra a escolha uma vez. O áudio atual continua durante a saída, e um coração ou um X aparece no espaço que a capa libera. A troca de áudio começa quando a carta sai. Um limite de tempo libera a transição se o navegador suspender a animação. A confirmação visual é independente do reprodutor. Ela não captura toques nem controla o avanço.

Se o usuário voltar ao centro antes de soltar, a escolha é cancelada. Se o áudio estiver pausado, a próxima prévia ainda pode começar durante o gesto original. A opção de reduzir movimento permanece disponível. O aplicativo também antecipa a carga das capas no tamanho de exibição e adia o trabalho secundário da biblioteca.

Na versão intermediária 22, o terceiro arrasto rápido sobre o título de “Biosfear” não avançou. O vídeo mostrou o toque e a permanência da carta, sem identificar qual evento o navegador deixou de entregar. Na versão 23, a capa e o título passam o toque diretamente para a carta no iOS, evitando transferir a captura de um elemento filho durante o gesto. O teste WebKit validou o alvo real dos toques em seis pontos, nas duas direções. A versão também deixa de atualizar os atalhos de estilos ocultos enquanto a carta está saindo.

Em uma execução da versão 23, o último X sumiu cerca de 260 ms antes da apresentação da faixa seguinte. A versão 24 mantém a confirmação enquanto a carta está saindo e só inicia o desaparecimento quando a próxima carta ocupa seu lugar. O último trecho da carta anterior some por uma animação de opacidade independente do trabalho do reprodutor.

## Comparação das gravações em produção

No Safari do simulador de iPhone 17 com iOS 26.5, foram comparados seis arrastos rápidos de 125 pontos em cada versão. Os gestos alternaram entre a capa e o título. A mediana do intervalo visível na saída passou de **313 ms para 49 ms**.

| Gesto | Ação | Versão 19 | Versão 24 |
| --- | --- | ---: | ---: |
| 1 | Curtir | 330 ms | 50 ms |
| 2 | Passar | 308 ms | 68 ms |
| 3 | Curtir | 323 ms | 38 ms |
| 4 | Passar | 238 ms | 48 ms |
| 5 | Curtir | 318 ms | 38 ms |
| 6 | Passar | 275 ms | 50 ms |

A medição usa o maior intervalo entre mudanças na imagem da capa perto do fim de cada arrasto. Os mesmos critérios de contraste, região e deslocamento foram aplicados às duas gravações. Os números incluem o ritmo de captura do simulador. Eles não medem a duração completa da animação nem o tempo até a próxima música tocar.

Em testes locais separados de diagnóstico, a primeira chamada de animação após a soltura ocorreu em 155 e 186 ms na versão 19 e em 39 e 26 ms na versão intermediária 22. Nessa última, a carta já tinha avançado na primeira chamada em ambos os sentidos.

## Conferências adicionais

- Nos seis gestos rápidos em produção, as sete faixas tiveram artistas distintos. A análise de luminosidade da região central não detectou quadros vazios entre a saída e a chegada das cartas. O contador da próxima prévia avançou em todas as trocas, sem novo toque no play. Os dois botões de escolha continuaram acessíveis.
- No teste lento, o arrasto curto voltou à música original e o áudio continuou. Em seguida, duas escolhas completas avançaram a faixa com reprodução automática.
- As 15 suítes locais de lógica incluíram 50 situações de falha, interrupção e concorrência em `scripts/test-swipe-feedback-liveness.mjs`.
- Os navegadores locais passaram em 33 verificações de intenção, 12 de movimento no WebKit e 15 no Chromium. O teste adicional de toque no WebKit acompanhou a geometria da carta, o ícone escolhido e sua remoção nos dois sentidos.
- Em um teste local, a entrega da próxima carta foi atrasada em 652 ms nos dois sentidos. A confirmação ficou visível nos 79 quadros registrados durante essa espera.
- Em uma nova sessão do site público no WebKit com tela de iPhone emulada, a passagem de “Novelty Waves” para “Burning (Vibe Mix Edit)” iniciou a nova prévia automaticamente.

A verificação do áudio no simulador usou o contador, o estado de reprodução e o controle de pausa. Os testes locais de navegador usaram áudio controlado. A rodada cobre o swipe de faixas e não inclui um aparelho físico, o navegador interno do Instagram ou o catálogo inteiro.
