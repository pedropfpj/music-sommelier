# Interface iPhone — 14/12/2026

Este registro descreve a entrega inicial da interface. O gesto e os controles da primeira faixa foram atualizados depois, na [atualização do swipe](swipe-intent-20261214.md).

O Sonic Search ganhou um cabeçalho compacto, navegação inferior e um caminho mais direto para ouvir e escolher estilos. O tema escuro e a logo permanecem como identidade. Em 390 px, o cabeçalho passou de 159 para 68 px e a primeira escuta subiu de 424 para 313 px. Na horizontal, a navegação volta ao cabeçalho de uma linha.

A busca aparece antes dos gêneros. Os 18 grupos de subgêneros começam recolhidos no celular; escolher uma categoria abre sua lista. Os 204 estilos e seus botões originais foram preservados. Limpar a busca por botão ou Escape restaura os atalhos. Setas vetoriais substituem os caracteres apresentados como emoji pelo iOS. Os controles têm pelo menos 44 px, respeitam as áreas seguras e continuam acessíveis após rolar a página.

Durante a escuta, a carta transparente reserva duas linhas para o título e uma para os metadados, mantendo os textos completos no DOM. Isso impede que um lançamento com nome longo aumente a carta e empurre os votos para trás da navegação. Os avisos temporários ficam no topo, fora dos controles de curtir e passar.

## Publicação e escopo

A versão visual `20261214iphone3` está em produção em [sonicsearch.app](https://sonicsearch.app), pelo commit `8cdca888919d36f54934fef75ad2a7c332d02401`, com 9 arquivos públicos conferidos por SHA-256. Os arquivos de reprodução, swipe, recomendação e catálogo permanecem iguais à base `4d314fc9`; o build de áudio continua `20261213swipe6` e o catálogo `20261213variety2`.

## Validação

WebKit e Chromium passaram em 12 layouts, incluindo as cinco telas, busca, atalhos, 204 estilos, navegação após rolagem e alvos de toque. A verificação WebKit adicional passou em 75 layouts e 15 estados com faixa, nos três idiomas. A regressão de nomes longos passou em 24 apresentações, com altura e posição estáveis. Esses testes usaram a versão visual 2; da 2 para 3, a única alteração de aparência é a posição do aviso. Seu teste específico passou em 24 cenários de WebKit/Chromium: 16 casos com sobreposição na baseline passaram a zero, sem deslocar os controles. Em 320×568, alguns controles exigem rolagem normal antes e depois da alteração. As fixtures de interface bloqueiam os provedores e não comprovam áudio.

No Safari do simulador, a versão 2 completou 20 reações — 10 arrastos e 10 toques — com 20 prévias iniciadas automaticamente depois do feedback, sem outro Play ou limpeza do histórico. Foram 21 pares faixa/artista e 21 créditos completos diferentes; as novas entregas também foram comparadas às 99 apresentações anteriores. As 41 medições mantiveram os votos inteiros pelo menos 43 px acima da navegação e a carta em 370 px de altura, sem deslocamento.

O XCTest terminou com êxito, mas duas amostras anteriores de acessibilidade marcaram temporariamente o botão Curti como não atingível; as verificações posteriores e as ações seguintes passaram. O parser estrito continua registrado como falho nesses dois pontos. A sobreposição visual do aviso foi reproduzida e corrigida separadamente; sua relação causal com essas duas amostras nativas não foi demonstrada. Após publicar a versão 3 e recarregar normalmente o Safari, uma conferência separada passou em cinco curtidas — dois toques, dois arrastos na capa e um no título — com cinco próximas prévias automáticas. Todas as 20 leituras antecipadas e posteriores de acessibilidade dos dois botões passaram; as 11 medições mantiveram pelo menos 43 px de folga e a carta estável. Os seis pares e créditos completos foram diferentes, e as cinco novas entregas não repetiram as 120 apresentações anteriores. Esse cenário menor não reclassifica o recibo estrito da sequência de 20 como aprovado.

## Evidências e limites

O [recibo de validação](iphone-interface-20261214.validation.json) identifica arquivos, versões e hashes. Foram preservadas a falha inicial de layout com título longo, a tentativa sem feedback em que a prévia terminou durante o setup, e a falha de setup do teste de aviso que comparava incorretamente o estilo calculado `bottom:auto` como texto.

A geometria do clone animado passou em três larguras. A suíte sintética completa de movimento não ficou verde: a candidata parou em uma espera de animação; uma comparação imutável da base passou desse ponto e parou mais adiante no áudio sintético com falha WAAPI intencional. Isso não comprova uma regressão causal de CSS nem autoriza afirmar animação perfeita.

O áudio nativo foi observado por contador crescente, Pausar e status Tocando. Não houve medição PCM/FPS, identificação de gravação pelo fluxo de áudio, teste em iPhone físico ou dentro do aplicativo Instagram. Créditos completos de artistas não resolvem aliases ou integrantes de colaborações.
