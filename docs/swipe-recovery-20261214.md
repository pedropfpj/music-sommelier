# Recuperação do swipe — 14/12/2026

Registro pré-publicação da candidata `20261214swipe8`, sobre `4561ec80f78cca6c8803559779ad0b91cd773772`, mantendo o visual `20261214iphone3`. **WebKit e Chromium passaram nas suítes WAV finais; Safari nativo e publicação ainda estão pendentes.** Os resultados da versão publicada `swipe7` permanecem nos documentos históricos e não certificam esta candidata. O [recibo deste pacote](swipe-recovery-20261214.validation.json) separa as provas concluídas das etapas em aberto.

## Voltar durante o gesto

“Voltar” significa trazer a carta atual ao centro **antes de soltar o dedo**. Não foi adicionado Undo, botão para voltar à música anterior ou reversão de uma reação já registrada. A pessoa pode arrastar, recuar e inverter a direção; cruzar o limiar durante o movimento não decide sozinho. A distância continua sendo avaliada ao soltar.

O recuo no mesmo lado desativa o atalho de flick curto que poderia aceitar a intenção antiga. Isso inclui o recuo observado apenas no evento final. Tocar o centro e continuar no mesmo lado não apaga esse recuo; cruzar para o lado oposto permite uma nova intenção. Um novo gesto restaura o flick normal. A decisão por distância suficiente continua disponível.

## Ciclo de vida e carregamento

Saída, reação e entrada têm conclusão pertencente ao efeito criado pelo app, mesmo quando a promessa nativa de animação fica pendente. O app programa encerramento em 900 ms e início alternativo em 64 ms caso os dois callbacks de frame não avancem. Cancelamento, rejeição e falhas de `cancel()` não devem reter o nó decorativo; o efeito é destacado e sua conclusão própria é liberada. **São prazos programados, não garantia de execução em tempo de relógio sob bloqueio da thread ou suspensão do navegador.**

Ocultar a página, perder foco, trocar de aba ou sessão e ativar movimento reduzido limpam os efeitos pertinentes. A conclusão antiga não pode apagar uma entrada mais nova, o timer de retorno ou um gesto atual. A limpeza por movimento reduzido conserva o arrasto direto que ainda está sob o dedo. O retorno ao centro usa um timer próprio por elemento, com token, para impedir que um vencimento anterior retire o estado de uma nova transição.

O ramo de catálogo revisado também passa a aguardar a hidratação pelo `searchBudget.wait` existente. Se esse orçamento termina, a seleção não fica pendente nem retoma quando o carregamento atrasado resolve. A importação tardia pode aquecer o catálogo para outra tentativa, sem selecionar ou apresentar uma carta para a operação vencida. Não houve mudança de catálogo, provedores ou política de Undo. Seleção e áudio continuam no fluxo original da entrada, sem esperar a decoração.

## Defeitos reproduzidos na base

Os testes extraem as funções reais da base `4561ec80`, cujo `app.js` tem SHA-256 `7839e501e1d5098f29f302124f0b57e4364227a67fdd62881cc1a7b9c7dd81dd`.

- Cinco dos 14 casos de retorno falharam na base: recuos rápidos ainda registravam uma reação que deveria ser cancelada. Os testes controlam as fronteiras de seleção e I/O, mas exercitam gesto, reação, aprendizado e mutações da Biblioteca.
- Três contraprovas de ciclo de vida reproduziram animação pausada ainda pendente após 5 s com frame retido, ghost abandonado quando `cancel()` lança e timer de retorno antigo removendo o estado novo em 420 ms, antes do prazo novo de 620 ms.
- Quatro dos oito casos de hidratação falharam na base: importação sem resolução, resolução tardia, reaproveitamento após atraso e orçamento já esgotado não encerravam corretamente a operação de primeiro plano no limite controlado.

São reproduções específicas, não uma afirmação de que todo travamento observado por uma pessoa tinha a mesma causa.

## Evidência concluída da candidata

No código final desta rodada, `app.js` é `d692692efb1e240016d7ff76c1e6afbaaf6cb30b0c76f44016cf2c71dfbc2e75` e o bundle canônico é `6acb56a80baaff704e81a3770d994cdcf8a23c67da45bc9d3acfe4c5d59e725c`.

| Prova | Resultado e alcance |
| --- | --- |
| Regressões offline finais | 71 casos passaram: 14 retorno, 7 disponibilidade inicial, 8 captura, 34 liberação do controlador e 8 hidratação. Funções reais em VM, sem navegador, rede ou áudio. |
| Ciclo de vida | 16 casos passaram na fonte final, além das três contraprovas reais da base. Incluem frame bloqueado, promessa pendente, exceções, efeitos antigos e timer novo. |
| Intenção na interface | 20 casos passaram em WebKit/Chromium, bundle servido idêntico ao canônico, sem exceção JavaScript. Incluem mouse, toque confiável via CDP, recuo, retorno ao centro ainda segurado, cancelamento, rolagem e movimento reduzido. A direção é observada por um spy isolado; este ensaio não prova persistência ou áudio. |

A execução UI final é `.vercel/swipe-intent-20261214/2026-12-14T07-20-30.653Z.json`. No recuo confiável, o toque foi de 140 para 80 px, abaixo do limiar de 87,84 px, com 118,1 ms e velocidade calculada de 0,677 px/ms: exercitou o atalho legado de 0,55 e não registrou escolha. No caso de retorno ainda segurado, `dx` e posição eram zero, o ponteiro continuava capturado e os dois indicadores tinham opacidade zero antes do evento de soltar. Não houve feedback antecipado.

## Movimento e áudio sintético nos dois motores

A suíte WAV executa o bundle canônico e os controladores reais, com áudio sintético vinculado a URLs declaradas da mesma gravação. Ela não mede disponibilidade dos provedores. **As duas execuções finais passaram na fonte `d692…`, bundle `6acb…` e harness congelado `73fd8dd4…`.**

A execução final WebKit `motion-webkit-swipe8-release.json` passou com a fonte `d692…`, bundle `6acb…` e harness congelado `73fd8dd4…`: abertura e curtida pelos controles reais, seis decisões, 12 verificações, geometria em 320/393/1440 px e zero exceções JavaScript. As quatro decisões normais registraram 14/14/14/15 amostras de ghost e oito de entrada cada, com deslocamento e fade verificados. Também passaram movimento reduzido, falha intencional da API de animação e os dois casos adversariais de animações nativas permanentemente pausadas e gesto novo preservado depois do prazo antigo. O áudio é WAV sintético, sem novo Play após a reação.

A espera separada dos donos do controlador foi de aproximadamente 1.912 ms no caso reduzido e de 2–16 ms nas observações normais. São tempos desta execução; o timer de 120 ms é programado e a thread pode executá-lo mais tarde. Não se afirma um limite absoluto de resposta. O recibo de processo terminou com saída zero, hashes preservados e lock removido. A execução final Chromium `motion-chromium-swipe8-release.json` também passou: 12 verificações, seis decisões, abertura inicial pelos controles reais, três larguras, dois casos adversariais e zero exceções JavaScript. As quatro decisões normais registraram 16 amostras de ghost e oito de entrada cada, com deslocamento e fade verificados. No caso reduzido, a espera adicional dos donos foi de aproximadamente 2.300,5 ms. O wrapper terminou com saída zero, hashes preservados e lock removido. Os dois motores executaram os mesmos bytes e o mesmo harness; os números de amostras não constituem medição de FPS.

A primeira tentativa final WebKit falhou na observação do deslocamento do ghost. Seu censo de candidatos atingiu 395 ms e houve intervalo de observação maior que o efeito de 230 ms. O recibo vermelho permanece preservado; isso não estabelece sozinho uma regressão da aplicação. A fixture passou a reutilizar vínculos de URL já verificados e consultar a fila atual antes de recorrer ao censo completo, mantendo a rejeição de vínculos ambíguos.

A tentativa com cache completou quatro decisões normais, cancelamento vertical e `pointercancel`, mas falhou na checagem dos controles em movimento reduzido. O recibo vermelho não observava os donos de todos os bloqueios, portanto sua causa exata não é atribuída. A fonte e os rastros posteriores demonstram uma condição possível: o estado visual pode encerrar antes da liberação legítima de `runBusy`, programada em 120 ms. O diagnóstico completo WebKit, com teste `8ad90f7b…`, passou na mesma fonte e com as mesmas asserções: seis decisões, 12 verificações e dois casos adversariais. Esse sucesso não substitui os dois recibos vermelhos e, isoladamente, não encerrou a aceitação final. A correção é somente no teste: manter o limite visual independente de 3 s, depois aguardar todos os donos do controlador em orçamento separado de até 8 s antes de exigir botões habilitados, sem limpar ou reparar o estado da aplicação. O harness final `73fd8dd4…` foi congelado antes das duas execuções finais aprovadas, cujos recibos e processos estão anexados ao JSON.

## Etapas ainda não certificadas

Não houve execução Safari nativo para esta recuperação no recorte deste registro. Existe recibo de preparação `build-for-testing` com saída zero, sem boot do simulador, execução de teste, abertura de navegador ou mídia; ele não constitui validação nativa. Não há recibo novo de publicação, comparação dos arquivos públicos ou continuidade de `swipe8` neste documento.

A finalização deve acrescentar o ensaio nativo aplicável, commit/deployment, hashes públicos e limpeza de simulador/lock quando executados. Não há nova afirmação sobre iPhone físico, Instagram, FPS, PCM, latência, satisfação ou retenção. Os arquivos históricos de `swipe7` e os recibos vermelhos permanecem imutáveis.
