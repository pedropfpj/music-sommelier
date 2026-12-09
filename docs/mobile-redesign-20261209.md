# Revisão da experiência mobile — 9 de dezembro de 2026

A revisão responde às capturas da página inicial, dos DJs e do Jornal. Mantém a logo e o tema escuro azul/ciano. O catálogo musical e os provedores autorizados não foram ampliados por esta revisão.

## Página inicial

A primeira escuta fica visível em uma tela de 320 × 568. A entrada combina uma ilustração vetorial decorativa de disco, uma única chamada e seis atalhos de gênero. Os atalhos abrem os subgêneros reais existentes; não iniciam uma faixa nem alteram silenciosamente o subgênero escolhido. A busca e os 204 estilos permanecem disponíveis. Depois que uma faixa entra, a capa e os controles de swipe continuam no fluxo principal, com o card transparente.

## DJs e Psycore

A seleção Psycore tinha uma fonte direta elegível; vários outros registros eram páginas de busca ou pertenciam a Hi-Tech. Foram acrescentadas quatro fontes com recorte Psycore explícito, chegando a cinco artistas na seleção. Darkpsy/Psycore e Psycore/Slambient permanecem identificados como combinações, sem prometer um mix de gênero puro. As fontes e os limites da revisão estão em [dj-psycore-review-20261209.json](../reports/dj-psycore-review-20261209.json).

A rotação não repete nenhum dos cinco artistas antes de esgotar a rodada e mantém o filtro após o esgotamento. O contador mostra o tamanho da seleção e quantos ainda não foram apresentados; ao esgotar, informa rodada completa.

O player mantém o DJ escolhido quando um embed falha. Callbacks de outro player, vídeos relacionados e eventos sem identidade não podem tocar como se pertencessem ao artista selecionado. Restrições de embed mantêm a fonte na seleção e oferecem o link externo. Somente um erro 100 associado ao ID de vídeo esperado marca a fonte como indisponível na sessão e atualiza o contador. Erros sem ID não estabelecem remoção.

O painel usa tipografia menor e superfícies mais simples. Os dois links Abrir set continuam acessíveis, com alvo mínimo de 44px e sem a antiga caixa grande/seta em emoji.

## Swipe de faixas

Uma exceção durante a preparação visual podia acontecer antes do bloco de cleanup e deixar o app permanentemente ocupado. Também havia um defeito de geometria: o clone da carta perdia grid-template-areas após remover os IDs e posicionava a capa fora do enquadramento. Ambos foram reproduzidos em testes separados. Esses testes demonstram defeitos concretos, sem atribuir com certeza o erro específico observado no aparelho do usuário.

A decoração agora falha isoladamente: uma falha de animação, som ou render secundário não impede o voto nem a seleção da próxima faixa. O cleanup libera controles e ponteiro antes de executar renderizadores secundários; falhas reais da seleção mostram recuperação sem bloquear a interface. O clone preserva o layout e é removido quando sua criação falha. A seleção e o início do áudio continuam no gesto original do Safari, sem esperar pela animação. Não foram alterados ranking ou geradores, nem criado um timeout que abandone uma seleção ainda ativa.

Foram exercitados botões, arrastos reais, cancelamento vertical, pointercancel, cliques rápidos, movimento reduzido e falha forçada de WAAPI. Em movimento normal foram medidos deslocamento, fade e entrada da carta seguinte; com movimento reduzido há troca e liberação de controles sem a decoração. Duas ações rápidas que já alcançaram cartas diferentes são registradas separadamente; o teste exige uma única decisão por gravação apresentada.

## Jornal

Um único masthead, manchete editorial e arquivo compacto substituem os cabeçalhos e guias repetidos. Sem imagem real, o card web passa a ser textual; não é criada uma capaSS. Imagens reais, alt, créditos, links, datas e o leitor continuam disponíveis. Em títulos próprios no formato exato Sonic Search Recomenda · YYYY-MM-DD, somente a apresentação do card remove a data ISO e usa a categoria Curadoria; os dados e o título original no leitor permanecem.

## Validação

- Interface compilada: Chromium e WebKit,75 layouts e15 estados com faixa por engine;320/393/768/844 paisagem/1440 px, português/inglês/espanhol, sem overflow ou erros nos cenários verificados. A primeira ação foi conferida em 320 × 568 e 393 × 740; os seis atalhos foram exercitados sem tocar ou selecionar subgênero por conta própria.
- Regressões de DJs: taxonomia, 19 grupos daily-DJ, swipe/player e identidade; incluem cinco artistas antes da repetição, filtro após esgotamento, callbacks antigos, vídeo relacionado, ID ausente, restrições de embed e contador após remoção identificada. São testes offline com SDK simulado, separados da reprodução real.
- Jornal: política de visual/tradução e fixtures de artigo, arquivo, datas de evento, links e leitor em Chromium/WebKit. As fixtures não comprovam mídia ou notícias ao vivo.
- Reprodução real dos cinco Psycore na candidata anterior à correção do swipe de faixas (fonte 046784d4…; funções de fonte/player de DJs preservadas): 5/5 em Chromium e 5/5 em WebKit, com pelo menos 3 segundos de progresso, áudio ativo e correspondência entre carta, título, links e identidade do provedor; sem erros de JavaScript, assets ou 429 nessa campanha. Isso não verifica o catálogo inteiro nem garante disponibilidade futura. Os ensaios anteriores sem controle de play acionado e o erro do observador foram preservados separadamente e não servem como aprovação.
- Swipe de faixas: 23 casos offline de falha/liveness e aprendizado aprovados. Testes de movimento no bundle compilado passaram em Chromium/WebKit, com geometria mobile/desktop, múltiplos frames reais de saída/entrada e zero erros JS.
- Continuidade no bundle compilado: 12 decisões consecutivas por engine (24 no total), iniciadas na home e alternando botões/arrastos, com seletores reais, sem reset manual entre cartas, lock residual, votos duplicados ou overflow. As APIs e mídias ficaram offline; isso comprova continuidade de UI, não reprodução.
- Áudio no bundle final: entrada normal → Curti por botão → Passar por arrasto, nos dois engines; seis estágios com três gravações distintas por engine e pelo menos 3 segundos de áudio real em cada. Fonte declarada, áudio ativo, vínculo da carta e URL publicada corresponderam; sem toque adicional em play, erro JS, divergência de assets ou 429. Isso usa emulação mobile e não aparelho físico.
- O transform nativo exclui os novos estilos web. Os testes preservam o fallback e os títulos originais da versão nativa.

Os recibos brutos de validação ficam em .vercel/mobile-redesign-20261209 e .vercel/news-visual-refresh-20261209. A reprodução real tem recibo próprio; os checks públicos serão registrados separadamente após a publicação. Não houve teste em aparelho físico. Esta revisão não reclassifica a auditoria integral anterior dos 204 estilos nem afirma que todas as prévias do catálogo estão disponíveis. Deezer permanece desativada.
