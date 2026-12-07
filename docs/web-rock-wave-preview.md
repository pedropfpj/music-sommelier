# Rock e Wave na descoberta web

Prévia de 01/12/2026, em `codex/web-rock-wave-preview-20261201`. Parte de `cca9cd03`, que preserva a entrega social sobre `origin/main` em `88c93cad96d5d0a6fca071386156b73224db2c68`. O checkout original e a prévia social não foram alterados por esta rodada. Não houve publicação nem migração em produção.

## Testar as duas entregas

- **Amigos e conversas, preservados:** <http://127.0.0.1:8802/__lab>. Checkout `sonic-web-friends-20261201`, commit `cca9cd03`. Fluxo, autorização, testes e ativação em [private-friend-messages.md](private-friend-messages.md).
- **Novos estilos, com o social integrado:** <http://127.0.0.1:8803/__lab>. Checkout `sonic-web-styles-20261201`. Entre como Ana, escolha **Escolher estilo**, procure Rock, Punk Rock, New Wave ou Dark Wave e toque na opção. Use **Enviar para amigo** para enviar a descoberta à Bia; entre como Bia em outra janela/perfil de navegador, abra **Perfil → Amigos e descobertas → Conversas** e ouça o cartão recebido.

Ana e Bia já são amigas; Caio permite testar novos pedidos. São contas fictícias. Os links funcionam no computador que mantém os servidores locais em execução. Ambos estão restritos a loopback, com bancos persistentes separados. A primeira prévia usa áudio sintético identificado; a segunda reproduz os trechos promocionais originais da Apple, sujeitos à disponibilidade e à conexão do provedor.

Para reiniciar a segunda prévia no seu checkout:

```sh
node scripts/rock-wave-preview.mjs
```

Não apague `.vercel/rock-wave-preview/` durante a revisão: contém as conversas de teste. O servidor usa os handlers reais e PostgreSQL local via PGlite; Auth e Storage são adaptadores de teste. Configurações de serviços herdadas são removidas, fetch externo no servidor é bloqueado e a CSP permite apenas as conexões locais e os hosts de mídia necessários. A prévia não requer credenciais reais.

## O que entrou

O seletor normal, a busca por estilo, as recomendações, os filtros e o player existentes atendem os quatro estilos. A busca reconhece também `punkrock` e `newwave`. As informações dos estilos seguem os idiomas português, inglês e espanhol. Preferências mantêm os identificadores canônicos `rock`, `punk`, `new_wave` e `darkwave`.

| Estilo | Gravações revisadas | Artistas | Origem |
| --- | ---: | ---: | --- |
| Rock | 27 | 16 | Seleção anterior de rock alternativo, indie e psicodélico, com identidade e áudio revalidados |
| Punk Rock | 24 | 24 | Apple Music, Punk Deep Cuts |
| New Wave | 18 | 18 | Apple Music, Beyond the Hits: New Wave |
| Dark Wave | 24 | 22 | Apple Music, Dark Wave Essentials |

Antes, Rock tinha uma experiência separada em `rock-preview.js` com 45 gravações e seis categorias; ela continua intacta. Darkwave já era um dos 169 estilos da descoberta. Portanto, são três novos identificadores no seletor (172 no total), além da apresentação e seleção revisadas de Dark Wave. Os registros antigos de Darkwave permanecem no catálogo. A seleção normal destes quatro estilos usa os arquivos revisados, vinculando artista, título, gravação, evidência editorial e áudio. O catálogo compilado contém 9.771 registros e 2.064 registros iniciais; esses totais não significam que todos tiveram áudio revalidado nesta rodada.

Não foram inventados BPM, vocal, energia ou contexto. As gravações sem BPM confirmado não passam por um filtro estrito de BPM; a interface informa quando a seleção não tem esse dado. Os limites amplos da taxonomia servem apenas como domínio de filtro. O catálogo e os estilos eletrônicos continuam disponíveis.

Cartões enviados a amigos preservam o ID da gravação Apple e o parâmetro `i` do link quando necessário. A abertura reautoriza a mensagem e exige a gravação exata no caminho já usado pelo player. Esta rodada também aceita links canônicos de músicas da Apple na validação do cartão, sem ampliar os remetentes ou leitores autorizados.

O registro dos novos estilos ocorre somente no runtime web. O seletor nativo continua sem os três novos identificadores; nenhum projeto iOS/Android ou build nativo foi alterado.

## Fontes e evidências

- [Punk Deep Cuts — Apple Music](https://music.apple.com/us/playlist/punk-deep-cuts/pl.5f1a74f29d4a406e854f2544319b58aa)
- [Beyond the Hits: New Wave — Apple Music](https://music.apple.com/us/playlist/beyond-the-hits-new-wave/pl.01ccb3295d1748e8a23d54273fc17981)
- [Dark Wave Essentials — Apple Music](https://music.apple.com/us/playlist/dark-wave-essentials/pl.408aa52e952943dd8ba9de91ae80d636)

`scripts/collect-rock-wave-preview.mjs` consulta os metadados públicos e testa a decodificação e o avanço de tempo de cada áudio original no Chromium. Os 93 resultados desta rodada estão em `reports/web-rock-wave-provider-verification-20261201.json`, com links, IDs e observações do player. Os arquivos `data/*-web-reviewed-recordings.json` contêm as provas usadas pelo app; `data/web-rock-wave-recordings-v1.json` alimenta a compilação do catálogo. O script de coleta faz consultas novas e pode produzir resultados diferentes se o provedor mudar; não é um teste offline determinístico.

## Validação e limites

Registro consolidado: `reports/web-rock-wave-acceptance-20261201.json`. Teste do app completo: `reports/web-rock-wave-app-acceptance-20261201.json`.

```sh
# Com a segunda prévia em execução:
node scripts/test-rock-wave-discovery.mjs
node scripts/test-friend-messages.mjs
node scripts/test-friend-messages-full-app.mjs
node scripts/test-friends-full-app.mjs
node scripts/test-recording-identity.mjs
node scripts/build-web-assets.mjs
```

O teste da segunda prévia usa a página e o bundle completos, sem substituir funções do app nem respostas de áudio. Verifica duas gravações distintas de cada estilo com áudio original, House como regressão eletrônica, preferências após recarga, busca em três idiomas, rejeição de BPM desconhecido em filtro estrito, envio privado à Bia com o mesmo ID Apple e telas de 393 e 1440 pixels sem overflow. A simulação do runtime de App Store verifica o seletor preservado; não substitui um teste no dispositivo.

Na prévia de 1º de dezembro, o teste de catálogo já apontava quatro gravações de Full-On Night fora do núcleo inicial. O teste de identidade de gravações também precisou de duas dependências no contexto isolado para executar as asserções originais.

Os testes sociais cobrem autorização, terceiros negados, pedidos cruzados, persistência, repetição de envio, bloqueios e remoção. Ainda faltam validação em Supabase/PostgREST remoto, OAuth e Storage reais e concorrência remota. O áudio real foi verificado para as 93 gravações desta seleção e para amostras no fluxo completo, não para todo o catálogo. A disponibilidade futura do provedor pode mudar.

## Ativação posterior

Esta entrega fica local. Para testar em outro ambiente, levar juntos os arquivos de app/API, os catálogos revisados e os bundles gerados. Amigos e mensagens exigem a migração e as flags descritas no guia social; não há nova migração específica para os estilos. Antes de produção, validar a autenticação e o backend reais no ambiente de teste. Nenhuma publicação ou anúncio externo foi realizado.

Sugestão de anúncio: **O Sonic Search está ganhando mais estilos: experimente Rock, Punk Rock, New Wave e Dark Wave na prévia web.**

## Revisão de 7 de dezembro

O build web `20261207review1` mantém doze gravações de Full-On Night no núcleo inicial, com doze créditos distintos. Inclui as sete edições de Nightfusion e Sectar e cinco da revalidação posterior. As 28 gravações da revalidação continuam no arquivo completo do estilo. O teste HTTP de estilos de nicho confere as versões do catálogo e dos bundles publicadas no HTML.

Na prévia web, os grupos eletrônicos aparecem com os rótulos corretos em português, inglês e espanhol. O seletor e os detalhes de Dark Wave refletem a ausência de BPM confirmado na seleção revisada. Os quatro estilos filtram somente gravações com BPM conhecido quando o usuário escolhe um intervalo.

As conversas preservam as mensagens anteriores já carregadas e a posição de leitura ao atualizar. A atualização automática consulta as mensagens recentes, e a atualização manual reconcilia as páginas abertas, incluindo exclusões. Os testes de prévia que exigem um servidor separado e a suíte de Supabase remoto têm execução explícita. A verificação automática usa os testes autossuficientes.

No início dessa revisão, a produção ainda servia o build de 30 de novembro e o Supabase de homologação precisava ser retomado. A rodada seguinte validou as conversas no ambiente restaurado e publicou o build `20261207listen2`.

## Novos subgêneros de Rock na prévia web

O build local `20261207rock2` tem oito novos subgêneros em **Descobrir → Ajustar descoberta → Grupo de estilos → Rock / Wave**. O grupo reúne 12 opções com as quatro anteriores, Rock, Punk Rock, New Wave e Dark Wave. Cada novo subgênero tem 16 gravações de 16 artistas distintos. São 128 gravações novas no catálogo web, sem repetir IDs Apple ou pares de artista e título entre as novas seleções.

| Subgênero | Fonte editorial principal |
| --- | --- |
| Rock alternativo | [2000s Alternative Essentials](https://music.apple.com/us/playlist/2000s-alternative-essentials/pl.7f3a307b0f2e49b1b521b4d4d5c21c7c) |
| Indie Rock | [Indie Rock Essentials](https://music.apple.com/us/playlist/indie-rock-essentials/pl.15715388d59545aca206a966842392df) |
| Rock clássico | [Classic Rock Deep Cuts](https://music.apple.com/us/playlist/classic-rock-deep-cuts/pl.5f3e1fe727d34739a6db6de6133b4f39) |
| Hard Rock | [’80s Hard Rock Essentials](https://music.apple.com/us/playlist/80s-hard-rock-essentials/pl.1fc2abf23de54b8fa8ca8de78196f228) |
| Rock psicodélico | [Psychedelic Rock Essentials](https://music.apple.com/us/playlist/psychedelic-rock-essentials/pl.5b365739c6094beca818cb82b76d43f8) |
| Grunge | [I Miss Grunge](https://music.apple.com/us/playlist/i-miss-grunge/pl.5feba9fd5ea441a29aeb3597c8314384) |
| Shoegaze | [Essential Shoegaze and Dreampop](https://music.apple.com/us/playlist/essential-shoegaze-and-dreampop/pl.776b4981379d454daafa878734c9d2f7) |
| Pós-punk | [Post-Punk Essentials](https://music.apple.com/us/playlist/post-punk-essentials/pl.397f9243a6f442eca2399c65402677e1) |

As provas de identidade e de classificação ficam em `data/*-web-reviewed-recordings.json`. Os 128 trechos da Apple Music foram executados no Chromium e carregam sob demanda por subgênero. O app aceita a escolha de estilo em português, inglês e espanhol e só recomenda uma gravação validada para o estilo pedido. As gravações entraram com BPM desconhecido e ficam fora dos filtros estritos por tempo.

Para abrir a prévia com dados de teste separados, execute `STYLES_PREVIEW_PORT=8804 node scripts/rock-wave-preview.mjs` e abra [a prévia local](http://127.0.0.1:8804/__lab). Entre como Ana e toque em **Explorar Rock**. Use `node scripts/test-web-rock-catalog.mjs` para testar as provas e os arquivos compilados. A expansão está preparada localmente para o Web.
