# Auditoria do catálogo — snapshot 2 e delta 3, 9 de dezembro de 2026

**Delta 3 verificado localmente; snapshot 2 preservado.** O commit A `3ee2163fa449bcdbbee5f967cb5b118cdd8e1f4b` guarda a matriz e as fontes originais. A matriz de 24.924 pares caso/engine continua com `auditComplete=true`, mas `allPlaybackVerified=false`, `allDeclaredCoversVerified=false` e `newGenreReleaseAcceptance.passed=false`. As 183 falhas e os quatro erros JavaScript originais não foram reclassificados pelos diagnósticos posteriores.

O build `20261209genredepth3` tem delta próprio: memória de IDs declarados, versão do cache e uma capa oficial de Atrice; a guarda de prontidão foi versionada apenas nos verificadores de QA. O gate de diferenças, regressões offline e o reteste alvo abaixo têm recibos locais. O bulk 2 não é descrito como playback do build 3. Publicação e checks públicos são comprovados por recibos posteriores locais, fora destas medições.

## Delta 3: escopo e verificações separadas

A fonte aplicada é `fc92be1006b4e4cb13295327885461ecad4870f66c614fce064e4a1c6ec35215`, derivada da lógica do candidato `91740535…` com a versão do cache externo atualizada. O delta de memória registra IDs exatos declarados para impedir reapresentação sob créditos diferentes após histórico/reload; não declara equivalência musical upstream. Os testes e comparações do snapshot 2 continuam com seus próprios resultados e limites.

`EXTERNAL_DATASET_CACHE_VERSION`, runtime/registro e suas três queries no HTML avançaram para `20261209genredepth3`. Os ensaios de cache são fixtures de páginas mínimas loopback, sem app, mídia ou provedor: a rodada efêmera do WebKit voltou a buscar a URL antiga; a rodada persistente preservou dados antigos na URL antiga e carregou novos nas URLs versionadas. Não se afirma cache stale universal no WebKit nem se usa essa fixture como prova de áudio/renderização do app.

A única alteração de capa é Atrice — “Bath Tube”, `bandcamp:3046613237`, obtida explicitamente da página oficial da mesma gravação, com HTML retido, HTTP e decode reais. O gate confirmou uma célula do CSV e os derivados `core[241]`/`breakbeat[1]`; identidade, áudio e demais linhas não foram reescritos. O build gerou os mesmos 11.893 registros, 204 estilos e core de 2.064.

| Evidência local do delta 3 | Resultado |
| --- | --- |
| Gate de diferenças da fonte/cache/registro/HTML/capa e minificações canônicas | **PASS**, estritamente source-only; não aprova a reprodução integral do build 3 |
| Regressões offline aplicadas | **PASS**: contrato de 180 estilos legados + 24 novos, isolamento de assets nativos, binding dos 24 catálogos/runtime e memória de IDs guest/login/reload |
| Breakbeat, 34 entradas × 2 engines, uma tentativa, ≥1 s | **68 classificados: 18 `played`, 50 `unavailable`, zero `failed`/pendentes/interrompidos e zero erros JS/assets/429** |
| Atrice, alvo da troca de capa | Áudio **PASS nos dois engines**, nova imagem oficial HTTP 200 e decode **1163 × 1200** nos dois |
| Guarda QA versionada | Aplicação exata da candidata revisada; três checks de sintaxe e **33 testes offline** aprovados (3 positivos, 30 negativos); assessores preservados |
| Publicação/checks públicos | Escopo posterior, registrado em recibos locais próprios quando executado; não afirmado pelos testes acima |

Breakbeat terminou em `2026-12-09T21:42:10.527Z`, com nove `played` e 25 indisponíveis por engine. O processo retornou 1 pelo contrato estrito que não considera os 50 indisponíveis como reproduzidos; não houve retry ou relaxamento para forçar aprovação. A alteração validada nesse reteste é **a capa de Atrice**: a imagem nova apareceu vinculada à gravação, enquanto o áudio já havia passado no snapshot anterior. Não se infere ganho de rotas ou aprovação dos 68 áudios. Seus arquivos consumidos foram verificados no início/fim; os antigos resultados de capa e os gates globais continuam preservados.

Depois do reteste, a guarda compartilhada foi aplicada aos verificadores, fora do app. Ela mantém o código exato do experimento 30e: reaproveita os quatro getters e a posição bruta do mesmo `getPosition`, sem nova consulta, e adia o único clique SoundCloud até amostra com identidade esperada, pausa confirmada e posição finita. Não altera normalização, IDs, fontes, critérios de áudio/capa ou outros provedores. Os 294 hashes de produto/dados ficaram inalterados durante a mudança de QA. Os sucessos SoundCloud sem clique no provedor não estabelecem efeito causal da guarda.

Os contratos de QA futuros têm hashes próprios: raw `80a5ed9c2cc699306476a9de8f24e33ab12c177c7f6e9d34361da1068ba13f39` e suplemento `257d06c90c7e6f8e77ccf5973badcf06f4dfbe83da209e638bdcd989f81fd57a`. Eles não são os raw447/suppd3 do commit A. O reteste Breakbeat usou raw447 antes da aplicação da guarda; nenhum áudio extra foi executado para versioná-la. Os assessores originais permanecem byte a byte iguais e os recibos antigos não foram editados para mudar seu harness.

Fonte: [gate de delta source-only](../reports/genre-depth-release-delta-20261209.json). Os demais recibos locais estão identificados no final deste documento. O gate original da matriz 2 permanece falso; os checks de pós-publicação são posteriores e não são presumidos aqui.


## Catálogo e unidades

| Métrica | Base `f79c7cfd` | Snapshot 2 ampliado |
| --- | ---: | ---: |
| Estilos | 204 | 204 |
| Linhas brutas nos shards | 10.744 | 11.893 |
| Pares normalizados artista/título | 10.270 | 11.412 |
| Entradas nos 24 estilos ampliados | 576 | 1.725 |

Foram acrescentadas **1.149 entradas revisadas**. Nos 24 estilos, há 1.719 IDs Apple distintos, 1.089 IDs de artista principal e 1.603 URLs de capa distintas. Linhas, IDs, textos de crédito e pessoas são unidades diferentes. Em 23 estilos há 72 entradas e 48 IDs de artista principal, com 24 artistas em duas faixas; Bossa Nova tem 69 entradas, 46 IDs e 23 artistas em duas faixas, por limite das fontes verificadas. Um medley sobreposto foi excluído; as 576 entradas originais e suas provas foram preservadas.

Metadados oficiais, curadoria editorial e HTML retido com hash vinculam gravação/artista e estilo. Recibos separados registram HTTP e decodificação de prévias/capas. BPM, energia, vocal e contexto desconhecidos continuam desconhecidos. HTTP não foi promovido a `audio_browser_verified`. Fonte: [ampliação e composição](../reports/web-genre-depth-20261209.json).

## Matriz original, sem reclassificação

A auditoria usa o app real em guest, uma entrada existente de Biblioteca em memória por caso e replay por clique real. Não há mock de áudio/widget, login real nem escrita em conta. Cada caso exige pelo menos 1 segundo de progresso real pertencente à gravação atual, volume ativo, sem anúncio/challenge; prazo de 18 segundos e uma tentativa. Chromium desktop e WebKit emulado a 393 px são sequenciais.

O raw classificou 11.893 × 2 = 23.786 casos, encerrando em `20:15:04.065Z`. O suplemento classificou 569 × 2 = 1.138, de `20:15:12.134Z` a `21:08:58.691Z`. Ele teve 555 `played`, 71 `gated`, 406 `unavailable` e 106 `failed`. A consolidação estrita, às `21:09:37.909Z`, validou plano, journals, provas e a união de **12.462 casos por engine nos 204 estilos**, sem omissões, duplicatas, pendentes ou interrompidos. Os 294 hashes de fontes/dados no início, no fim e no snapshot permanecem iguais.

| Resultado original consolidado | Chromium | WebKit | Total |
| --- | ---: | ---: | ---: |
| `played` | 3.700 | 3.698 | 7.398 |
| `gated` | 102 | 101 | 203 |
| `unavailable` | 8.570 | 8.570 | 17.140 |
| `failed` | 90 | 93 | 183 |
| `pending` / `interrupted` | 0 / 0 | 0 / 0 | 0 / 0 |
| Total | 12.462 | 12.462 | 24.924 |

As primeiras 203 classificações `gated`, 183 `failed` e 17.140 indisponíveis continuam nos recibos. `unavailable` é conclusão de preflight/política de metadados, não áudio reproduzido. Os rótulos de falha são observações do harness e não atribuem, sozinhos, causa ao app ou ao provedor. O relatório e o CSV mantêm a divisão por estilo; os resultados posteriores abaixo não alteram esses totais.

A consolidação revalida capa e prova nos **7.398 casos `played`**: 7.254 capas vinculadas decodificadas, 142 fallbacks/ausências de capa declarada e duas reprovações. Os demais 17.526 casos aparecem como `unobserved` nesse contador; não são 17.526 falhas de capa. A evidência aceita de identidade divide-se em 4.924 casos com prova revisada independente vinculada, 2.444 com ID declarado do provedor vinculado sem nova verificação upstream, e 30 com apenas snapshot publicado. Não se presume equivalência entre provedores, versões ou masters.

As únicas capas reprovadas são da mesma gravação, Atrice — “Bath Tube”, `bandcamp:3046613237`, nos dois engines: imagem ausente/oculta, sem decode. O áudio passou nos dois. Somente WebKit guardou HTTP 404 da URL antiga; Chromium não guardou esse status, que não é inferido. Uma capa oficial substituta foi coletada e decodificada em candidato privado, ainda fora deste snapshot auditado.

## Escopo dos 24 estilos novos e erros preservados

Nos recibos raw, Chromium aprovou as 1.725 entradas; WebKit aprovou áudio em 1.723 e registrou capa aprovada/fonte de prova independente nas 1.725. LL COOL J — “Loungin (Who Do Ya Luv) [Remix]”, `apple_music:1444061736`, pausou a 0,930919 s no WebKit; Rammstein — “Du hast”, `apple_music:1390562691`, a 0,415827 s. Ambas passaram em Chromium. Os dois resultados WebKit permanecem falhos na matriz original.

O gate novo exige 3.450 pares com áudio, capa decodificada e prova independente, além de zero erros JS/assets na **matriz raw inteira**, inclusive legado. Ele aceita 3.448 conjuntos completos e permanece **falso**. Nos dois áudios falhos, capa/prova ficam não aceitas no contador do consolidador por seu status diferente de `played`; isso não invalida as avaliações de imagem ou apaga a fonte de prova guardada no raw.

Há um `pageError` original em Chromium/Slambient (`17:27:12.019Z`) e três no suplemento, em Chromium/Batida (`20:20:02.663Z`, `20:26:22.802Z`, `20:32:07.955Z`), todos `signal is aborted without reason`, sem stack/frame suficientes para atribuição. O `pageErrorCount=1` do gate tem escopo raw; os outros três não foram descartados. Ambos os inputs têm zero `assetErrors` e zero `providerRateLimits` registrados. O gate conservador original não vira verdadeiro após um diagnóstico sem novo erro.

## Diagnósticos posteriores e separados, ainda no app 2

| Recibo local | Escopo e critério | Resultado observado |
| --- | --- | --- |
| `native-pause-owner-5s-raw2.json` | WebKit, 72 Hip-Hop + 72 Metal, ≥5 s, uma tentativa | **144/144 `played`**, 144 capas aprovadas; mínimo 5,034596 s; zero erros JS/assets/429 |
| `pageerror-diagnostic-slambient-chromium.json` | Chromium, 13 entradas, ≥1 s, uma tentativa | Completo: 1 `played`, 1 `gated`, 1 `unavailable`, 10 `failed`; zero erros JS/assets/429 novos |
| `soundcloud-one-case-supplement2.json` | Chromium, um caso, getters/critério originais | **Falhou**, sem progresso; primeira falha preservada |
| `soundcloud-ready-click-supplement2.json` | Mesmo caso, experimento privado de prontidão, ≥1 s | **1 `played`**, 1,235690 s em 4,791 s; capa aprovada; zero erros JS/assets/429 |
| `soundcloud-reviewed53-ready-supplement2.json` | 53 gravações × 2 engines, ≥1 s/18 s/uma tentativa, guarda exata do experimento | **106/106 `played`**; 100 capas vinculadas decodificadas e 6 fallbacks honestos; zero erros JS/assets/429 |

O owner144 terminou em `21:23:57.437Z`, com os 41 arquivos consumidos idênticos no início/fim. LL COOL J tocou 5,137497 s e “Du hast” 5,119285 s; suas durações HTML eram próximas de 30 s, distintas das durações integrais de catálogo. As falhas curtas não se repetiram nessa passagem, mas sua causa não foi demonstrada. Não se rebatiza o raw como 144 sucessos de 5 segundos.

Slambient encerrou em `21:28:18.337Z`, com os 38 arquivos consumidos verificados. O Abort original não se reproduziu. Isso não identifica sua origem nem aprova os 13 áudios: dez continuaram sem aprovação, além de um gate e um indisponível.

SC1 guardou ID/URN/permalink/título/uploader coerentes no payload, porém a prova original não contém snapshot/hash upstream suficiente para distinguir todas as hipóteses de identidade. O único comando de clique do provedor terminou antes da primeira resposta SDK válida; os 65 samples permaneceram pausados em posição zero. Esses fatos não provam causa. O experimento posterior só adia o único clique até amostra existente confirmar identidade esperada, pausa e posição finita, sem novo getter ou critério. Ele passou com **apenas o clique de Biblioteca e cleanup; não houve clique no provedor**. Assim, seu sucesso não prova que a espera corrigiu o problema. A guarda está no QA privado, não no app.

O follow-up de 53 terminou em `21:36:47.577Z`: 53/53 `played` em Chromium e 53/53 em WebKit, mínimo de 1,000986 s, 106 proofs vinculadas e 294 hashes de fonte iguais no início/fim. Os 569 locators originais foram validados antes do recorte; os 53 caseKeys/IDs e fontes/rowHashes/proofs ficaram fixados. Foram 100 imagens oficiais decodificadas e seis estados honestos sem capa vinculada — três gravações nos dois engines —, sem reprovação de artwork. Não houve clique no provedor nos 106 casos. Isso confirma reprodução nesse escopo e momento, mas não prova efeito causal da espera. O recibo tem `allRequestedPassed=true` e `fullSupplementScope=false`; não aprova todo o suplemento nem substitui as 183 falhas originais. O [resumo compacto dos follow-ups](../reports/catalog-audit-followups-20261209.json) mantém os escopos e hashes separados.

## Variedade e histórico

Os diagnósticos VM de até 24 entregas por estilo cobrem os 204 estilos. A fonte 2 registrou 2.733 entregas e dois sinais de reutilização de ID declarado; o candidato funcional privado registrou 2.746 e zero. **As 13 entregas a mais não são ganho causal medido**: são sessões separadas, com `Math.random` controlado, mas curadoria também dependente de `Date.now`. Não há trace pareado nem garantia universal contra repetição.

Os dois sinais são IDs Deezer declarados sob créditos diferentes, em `dark_psy` e `psy_comercial`, sem áudio Deezer ativo; não demonstram equivalência musical upstream. O teste de memória reproduziu os pares por `registerRecommendationDelivery`, guest/login, gravação/leitura e reload, e avaliou o candidato privado `91740535…`, preservando replay explícito da Biblioteca, snapshots e aliases/ISRC/MBID. É teste offline dos helpers reais com armazenamento em memória, não login real nem prova de áudio. O candidato ainda pertence ao delta futuro. A comparação AST lista 2.126 funções preservadas, incluindo 273 de Biblioteca/player/fonte/render.

A fonte 2 já contém a retenção de três gravações antes descartadas por colisão com seed sem ID, validada offline sem reidentificar seed ou duplicar o pool global. Esses resultados não certificam um catálogo ou algoritmo perfeito.

## Provedores e limites

- Deezer permanece desligado por decisão do proprietário, sem app/autorização oficial; nenhum proxy/flag foi contornado. A política de cover-art respeita a mesma flag, inclusive no cache.
- A pesquisa iTunes está pausada desde `14:35:31.619Z`, após seis 403 e uma 429, sem reset, proxy ou troca de identidade. Os zeros de 429 dos runs atuais não apagam essa pausa nem demonstram disponibilidade universal.
- A fase histórica de 3.002 resultados foi excluída: seu controle GET/JSONP era incompleto e a quantidade desse tráfego é desconhecida. Ledgers atuais comprovam bloqueios registrados; não contam todos os GET permitidos.
- HTTP/decodificação, progresso no app, capa e prova de identidade são evidências distintas. Créditos não comprovam pessoas independentes; estoque/editorial e política de artista novo limitam sugestões sem repetição.
- **Não testado em aparelho físico**. Esta campanha usa Chromium desktop e WebKit emulado a 393 px. Disponibilidade regional/futura e reprodução integral não são garantidas. A validação pública desktop/mobile do build final será separada.

## Proveniência e separação dos commits

A auditoria foi executada em working tree baseado em `f79c7cfd4f6c9f56bb2e3e04958ef72f3e363db1`, com fonte de app SHA-256 `15b93da581c2f95bd94677eaf6cbafe813ef37667c74842df5f49d0860537607`. O SHA-base registrado nos runs não será trocado pelo SHA de um commit posterior.

O **commit A `3ee2163fa449bcdbbee5f967cb5b118cdd8e1f4b`** preserva os bytes auditados do snapshot 2, dados ampliados, relatórios compactos e ferramentas originais: raw harness `447155aa6ac8e33a2c247f65ed5225134f168a743dfc044d4156cf6d64778ec4` e suplemento `d3f4a9a8d82bcb5489013c9c60d97d5a7219a0635b071021d375f69304e5bebe`. Suas métricas e primeiras falhas permanecem históricas e reproduzíveis a partir das fontes/provas preservadas; os recibos brutos grandes continuam locais.

O **delta 3 é separado e posterior ao commit A**. Ele parte de `3ee2163fa449bcdbbee5f967cb5b118cdd8e1f4b` para a fonte `fc92be10…`, cache 3, capa oficial e guarda QA versionada. Para reproduzir o contrato original raw447/suppd3, use as fontes preservadas em A. Os recibos originais mantêm seus hashes e não simulam execução sob o delta posterior. O SHA do commit que contém este documento é obtido do histórico Git, sem placeholder autorreferente; deploy e verificação pública têm recibos posteriores locais.

| Artefato | SHA-256 |
| --- | --- |
| `reports/web-genre-depth-20261209.json` | `133a1e6b80e7dc6ec0f4fe7a48b033b29a3990f1c02e0bbe1fae4fa693a11dd8` |
| `reports/catalog-playback-audit-20261209.json` | `45bb8cc4f9bfbefd070d3ab1d875f90a03d5b808c7ef44f152e37cf7f953bea7` |
| `reports/catalog-playback-audit-20261209.styles.csv` | `b3fabb2d969bfeadf569c387b2b62c111609cb11fa31a1507150b5eb142c75c7` |
| Raw2 JSON | `a7d4420fb8382d20903f165bb5b6351ee887922574d4bc4ec19ae89ecfd80b32` |
| Raw2 JSONL | `720076d66b0844a14c3301808e88a53cf1ebe3a032ea708e4c4298869ef098ac` |
| Suplemento final1 JSON | `9c332a2bf8d02f8502e83b36ea6075ad22f63d72abadcef43b71cfa12ff582cf` |
| Suplemento final1 JSONL | `6acd1204bd946dc72a4bd447cd23c51f70e530d73c3cebe9db882269928d28aa` |
| Owner144, ≥5 s | `82189aa400191add794b048071025631ea34551ad1e6f4d53b9b3be5dcb9a5b7` |
| Slambient13 | `eca7ae6132d6ea49a9abaebf67757bb4dc33e2cc232963e3bd782788436f1637` |
| SC1 original falho | `16d98416684408ef15372bbcef7878df26744845259a4c407c0ae7e289fd0fb2` |
| Readiness1 | `02cff8f83cb975af42440b4e83a0edaa03687dc8bb6b198d791498a437a1a5dd` |
| Manifesto de 53 SoundCloud | `fc047d2a0124d45e5e84362962f24809f4ba4bef8b99f14d2ebce3d0035e5a5d` |
| Follow-up53 final | `49d0340b0caa013246ea00a83491baa44205b98363132263085cba88a7fc5060` |
| `reports/catalog-audit-followups-20261209.json` | **57f3a32eea39a81442b580208a70de08d32ee7e3f7cc5e1b9d25a73ba4877def** |
| `reports/genre-depth-release-delta-20261209.json` (source-only) | `8dbdcf47b47cdd88f8c4008d4aa900ac4b5e126e85bc24bec25b766b01b6e78d` |
| Regressões offline do delta 3 | `158e8dbb1ec1f4669c961876f3a4b5fc8478c9860400121d0e3ae5e9e6135fbd` |
| Breakbeat no build 3 | `336017db211a6749ab08db5527fbe3ac1bad66150de1522de8e76a904ea570d6` |
| Recibo do reteste Breakbeat | `4b0840c4c7c85c9c92a44becc91a99779fe7a93eb71ecca752dc52bd5dce3a6b` |
| Aplicação local da guarda QA | `8213da2d331f9f53ba276e7d5bb40863a8beb95153cf35f861111f2d36fd2b43` |

Os recibos locais estão em `.vercel/genre-depth-audit-20261209/`. Hashes dos scripts privados e dos dados consumidos acompanham cada recibo; não versionar corpos brutos, credenciais ou mídia. Os rascunhos anteriores e a matriz original são preservados. **O gate global original continua falso**, independentemente dos diagnósticos posteriores.
