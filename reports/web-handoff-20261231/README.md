# Conferência da entrega web — 31 de dezembro de 2026

O site https://sonicsearch.app serve o build **20261228adapt84**, correspondente ao commit **3ae54eb5b79b32757a6a487cec0540e92aa15bef**, também presente em `origin/main`. A comparação HTTP encontrou igualdade SHA-256 em **467 arquivos públicos**: código, manifesto, núcleo, 229 shards de estilos e todos os recibos de revisão utilizados pelo inventário.

O release de novembro já foi sucedido por trabalho posterior. Nenhum deploy, rollback, alteração em produção ou envio à Apple foi feito nesta conferência. O identificador atual do deployment da Vercel não foi consultado; o vínculo comprovado é entre os arquivos efetivamente servidos e o commit. Não usar o deployment antigo `8uwzy3WXiTsnHH1D1iiAJj2769GF` como identificação da produção atual.

O checkout original continuou em `6e5071df`, com seis arquivos já modificados por trabalho posterior. Eles foram preservados. Esta auditoria foi feita em um worktree separado, baseado no commit público, na branch `codex/web-handoff-verification-20261231`. Não é necessário publicar novamente o produto para guardar estes relatórios.

## Recursos sociais

`/api/social-config` respondeu 200 com `enabled`, `publicProfiles`, `socialV2`, `friends` e `friendMessages` ativos. Google e Apple produziram URLs de autorização nos domínios corretos. A consulta anônima ao perfil próprio e aos comentários respondeu 401; o perfil sintético privado permaneceu 404. Esses retornos são consistentes com a exigência atual de autenticação e com os testes de privacidade, não uma indisponibilidade das rotas.

Sete suítes passaram no código correspondente à produção. Cobrem perfis com foto, nome/usuário e preferências; persistência; projeção pública consentida; curtidas e comentários idempotentes; propriedade das edições; privacidade de fotos; links compartilhados; histórico e proteção de filas contra gravações repetidas. A integração local usa os handlers reais e PostgreSQL persistente, com adaptadores sintéticos de Auth/Storage e tráfego somente em loopback. Isso não substitui um novo teste autenticado na nuvem.

No Safari desktop foram vistos a página inicial, os 229 estilos, o Perfil, o acesso a Amigos e a tela de entrada com Google/Apple. Não houve edição de conta, publicação social, reprodução ou captura de música. A captura `public-login-safari.png` comprova apenas a apresentação da entrada. O editor autenticado e o layout móvel não foram exercitados visualmente neste acompanhamento.

Os 17 perfis, 120 curtidas e cinco comentários preservados pertencem ao registro histórico da migração de novembro. Não foram consultados dados pessoais ou totais atuais para repetir essa contagem.

## Inventário: histórico e produção atual

| Momento | Commit | Estilos | Linhas de catálogo por estilo |
| --- | --- | ---: | ---: |
| Antes da entrega de novembro | 0554916f | 169 | 9.253 |
| Entrega de novembro | 6e5071df | 169 | 9.605 |
| Produção conferida agora | 3ae54eb5 | 229 | 22.778 |

A entrega histórica acrescentou **352 gravações** e levou de **20 para 70** os estilos com pelo menos dez artistas elegíveis; **99 continuavam abaixo** naquele momento. O relatório `release-v25-historical.json` conserva a prova de publicação de 5 de novembro. O campo `publicationStatus: pending` da investigação anterior representa uma etapa anterior ao deploy e não o estado atual.

O manifesto atual declara **22.088 pares distintos artista/título**, incluindo versões nomeadas. Essa unidade difere de linhas por estilo e não significa 22.088 gravações ou áudios independentemente verificados. O crescimento posterior não é atribuído a esta auditoria.

A lista histórica completa de 99 foi recontada com o código e os metadados atuais: todos apresentam pelo menos dez **grupos de créditos artísticos aceitos pelo aplicativo**, variando de **29 a 116**. O menor número de grupos com uma rota indicada nos metadados é 27. A lista antiga deixou de representar uma falta quantitativa sob as regras atuais; não deve continuar sendo apresentada como “99 estilos ainda abaixo de dez” em dezembro.

| Estilo | Elegíveis em novembro | Grupos elegíveis agora |
| --- | ---: | ---: |
| Big Beat | 0 | 30 |
| Full-On Night | 0 | 36 |
| Forest Psy | 4 | 47 |
| Dark Progressive | 3 | 32 |
| Industrial Techno | 2 | 31 |
| IDM | 8 | 37 |
| Electro House | 6 | 31 |

O agrupamento atual une aliases e participantes conhecidos pelo aplicativo, inclusive relações transitivas entre colaborações. Não certifica pessoas únicas nem descobre aliases desconhecidos. As regras e o catálogo mudaram entre os dois releases; a diferença não deve ser atribuída exclusivamente à inclusão de novos nomes.

O inventário executou os merges reais do núcleo, dos recibos revisados e dos shards, seguidos dos filtros finais, em um runtime web sem rede. É um inventário com o catálogo completamente carregado, não uma medição de primeiro acesso. Três amostras com carregamento independente por estilo deram as mesmas contagens. Somente os 99 estilos históricos tiveram elegibilidade e sequências recontadas; carregar os 229 shards não equivale a certificar a cobertura de todos os 229 estilos.

As **1.188 escolhas simuladas** (12 por estilo) não repetiram chaves de gravação/IDs principais declarados nem violaram estilo/elegibilidade. Trata-se do seletor ranqueado, sem preparação de mídia. Esse teste não comprova autoria, audição humana, funcionamento de todas as rotas ou equivalência entre IDs de provedores diferentes.

## Pendências diferenciadas

- **Dados e validação:** os recibos existentes foram usados como metadados, sem revalidação independente de cada identidade, edição e classificação na fonte. Disponibilidade de rota e áudio ouvido são medidas distintas. A meta integral de cobertura verificada **não está certificada** por este relatório.
- **Regras:** 1.804 entradas hidratadas dos 99 estilos ficam fora das listas elegíveis. Dessas, 1.803 não satisfazem a evidência exigida para o estilo solicitado; 390 também falham na prova fina de subgênero. São diagnósticos sobrepostos. A exclusão restante é a entrada legada `deadmau5 — Strobe (Radio Edit)`, de `friendly_opening_curated_v1`: ela passa na evidência de estilo, mas aciona as proteções de título gerado/compilação e não possui recibo revisado. Isso não prova que a gravação real seja inválida; para recuperar essa entrada é necessário vincular a edição exata a um recibo verificável, sem liberar globalmente títulos gerados. Não houve falha de lista de artistas permitidos entre as linhas já hidratadas. Isso não investiga tudo que foi rejeitado antes da importação.
- **Faixas válidas excluídas:** nenhum artista/título dos recibos revisados desapareceu da lista elegível no diagnóstico. A comparação é por artista/título; não certifica retenção de cada edição alternativa. Não foi comprovado um bloqueio indevido que justificasse afrouxar filtros globais. Entradas legadas só devem ser recuperadas após vincular artista, gravação e evidência do estilo correto.
- **Fontes:** as páginas oficiais de [Karavel na Parvati](https://parvati-records.com/karavel-inspiration-ep/), [Hybrid na Zenon](https://www.zenonrecords.com/release/hybrid-abstractions) e [Neurolabz na Zenon](https://www.zenonrecords.com/artist/neurolabz) continuaram acessíveis ao leitor de texto. Elas também esclarecem relações de projetos/participantes que não devem inflar contagens. A página de Hybrid contém campos de modelo inconsistentes; não foram aproveitados como data ou identidade verificadas.
- **Acesso às fontes:** os registros de 403 da Beatport, timeout/403 da Ektoplazm e 429 da API de descoberta do Bandcamp são observações históricas específicas. Não foram repetidos nem contornados e não demonstram bloqueio geral dos estilos ou das páginas oficiais alternativas.
- **OAuth:** URLs e botões estão ativos, mas o retorno completo de login com uma conta real Google e uma conta real Apple permanece sem nova verificação. A menor ação humana para esse ponto é concluir uma entrada de teste por provedor no site e confirmar o retorno à mesma conta; não é necessária nova aprovação genérica de publicação.

Nenhum bug funcional novo que exigisse alterar a produção foi comprovado nas verificações realizadas. Não se trata de uma certificação de ausência de bugs. Nenhuma música protegida de fonte externa foi baixada, tocada ou capturada nesta revisão; os testes executaram código e fixtures sem música.

## Evidências e reprodução

- `summary.json`: estado do release, histórico, inventário e limites de cobertura.
- `public-assets.json` e `public-catalog-hashes.json`: comparação da produção com o Git; o segundo contém os 467 arquivos conferidos.
- `social-readonly.json`: flags e endpoints atuais, sem tokens ou dados pessoais.
- `validation.json` e `public-login-safari.png`: sete suítes e escopo visual.
- `99-estilos-antes-agora.csv`: os 99 estilos históricos, contagem anterior/atual e rotas indicadas nos metadados.
- `inventario-v25-historico.csv`: inventário histórico dos 169 estilos.
- `catalog-current.json`: contagens, motivos de exclusão, hashes de origem e 1.188 escolhas sem acesso à rede.
- `catalog-fresh-samples.json`: três amostras independentes comparáveis ao carregamento completo.
- `progressive-house-exclusion.json`: classificação da exclusão legada que não se explica pelas condições de gênero.
- `official-sources.json`: fontes alternativas acessíveis e limites históricos de acesso.
- `release-v25-historical.json`: prova preservada da publicação de novembro.

Para repetir somente o inventário offline, usando as dependências instaladas do projeto: `node --expose-gc scripts/audit-web-handoff-catalog.mjs`. Ele escreve relatórios, não modifica arquivos do produto ou dados de usuários. Não executar coletores antigos de áudio como parte desta revisão.
