# Swipe com intenção visível — 14/12/2026

A carta acompanha o dedo, sem moldura durante o toque. Coração ciano e X discreto aparecem sobre a capa conforme a distância do arrasto. A pessoa pode segurar, voltar ao centro e inverter o lado; cruzar o limiar não registra uma escolha. A decisão continua acontecendo somente ao soltar. O foco de teclado permanece visível quando a carta está parada, e a preferência por movimento reduzido é respeitada.

A largura sem transformação é capturada no início do gesto. Assim, a inclinação da carta não altera seu próprio limiar e não exige leitura de geometria a cada movimento. Os indicadores não usam transição durante o arrasto, para acompanhar a reversão sem atraso. A seleção e o início do áudio continuam no evento original; não foram adiados para esperar a animação.

## Correção da primeira faixa

Foi reproduzida uma inconsistência: `updateSwipeFeedbackCard` habilitava Curti/Passar enquanto a inicialização ou uma recomendação ainda segurava o bloqueio. A ação visualmente disponível era então recusada pelo controlador, sem avanço. Uma função única agora sincroniza os quatro controles com os bloqueios reais, a presença da faixa e a restrição das faixas de paradas. Liberar apenas um dos bloqueios não habilita os votos cedo; liberar o último os torna disponíveis. A sincronização não redesenha nem reposiciona a carta.

## Publicação

O código `119b07c83a441bb756a2ec08b1e831ee32e4332b` foi publicado em [sonicsearch.app](https://sonicsearch.app), na versão `20261214swipe7`. Os nove arquivos públicos foram conferidos por SHA-256.

## Validação

O [recibo de validação](swipe-intent-20261214.validation.json) identifica as fontes e os hashes. Passaram sete casos de disponibilidade da primeira reação e 34 de liberação do controlador. O teste de intenção passou em 18 cenários WebKit/Chromium, incluindo toque confiável via CDP, pausa de 2,6 segundos, reversão, cancelamentos, rolagem vertical e movimento reduzido. Foram preservados 18 focos de teclado e removida a moldura pintada em 78 amostras de ponteiro. Esse teste usa um gravador isolado de direção; a persistência e o áudio são validados separadamente.

No bundle canônico, as suítes WebKit e Chromium passaram no fluxo real de abrir a primeira faixa pelo botão, curtir uma vez e tocar a próxima, além de seis casos de feedback/movimento com áudio WAV sintético, falha decorativa intencional e movimento reduzido. Uma tentativa Chromium anterior excedeu a espera de encerramento decorativo, embora a próxima faixa já estivesse tocando; seu recibo foi preservado. A repetição acrescentou somente observação, manteve os mesmos critérios e passou. Não foi atribuída uma causa não demonstrada à falha de tempo anterior.

No Safari do simulador, uma única execução passou em cinco decisões mistas: dois toques e três arrastos com pressão inicial de 1,2 segundo, três curtidas e dois passes. As cinco próximas prévias começaram automaticamente, sem outro Play ou limpeza do histórico. Os seis pares e créditos completos foram distintos e não repetiram as 126 apresentações anteriores. As 20 leituras antecipadas e posteriores dos botões passaram; as 11 medições mantiveram pelo menos 43 pontos lógicos acima da navegação, sem deslocamento da carta. A espera inicial observada foi de 2,669 segundos, com o mesmo título; a prévia inicial concluída foi apenas baseline e não contou como prova de reprodução.

## Escopo das provas

As fixtures de movimento usam apenas faixas com uma prévia automática local declarada e vinculada à mesma gravação. Um mix exato de Louie Vega sem essa fonte foi excluído apenas do setup do teste; o seletor real após o voto não foi modificado. A tentativa anterior falhou antes do gesto e foi preservada. Não foi inventada uma versão ou URL para fazer esse teste passar.

Os testes sintéticos não comprovam a disponibilidade dos provedores. Não houve medição de FPS ou PCM, nem teste em iPhone físico ou dentro do Instagram. A versão de reprodução é `20261214swipe7`; o catálogo e as fontes habilitadas permanecem iguais aos da versão anterior.
