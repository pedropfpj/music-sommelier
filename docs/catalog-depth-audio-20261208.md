# Ampliação de estilos e validação de áudio — 8 de dezembro de 2026

## Catálogo e variedade

Candidata `20261208depth2`: 257 gravações novas nos 13 estilos abaixo e quatro gravações oficiais para recuperar cobertura de Hardgroove Techno. O catálogo gerado soma 10.168 gravações em 180 estilos; o núcleo inicial permanece com 2.064 gravações.

| Estilo | Novas gravações | Elegíveis antes → depois | Artistas independentes entregues no percurso |
| --- | ---: | ---: | ---: |
| Dark Experimental | 28 | 1 → 29 | 24 |
| Dark Progressive | 29 | 3 → 32 | 29 |
| Forest Psy | 12 | 5 → 17 | 16 |
| Full-On | 9 | 3 → 12 | 11 |
| Full-On Morning | 23 | 2 → 25 | 17 |
| Hypnotic Techno | 25 | 4 → 29 | 16 |
| Industrial Techno | 19 | 6 → 25 | 12 |
| Peak Time Techno | 19 | 3 → 22 | 19 |
| Progressive Trance | 20 | 20 → 40 | 24 |
| Psybreaks | 18 | 4 → 22 | 14 |
| Speedcore | 21 | 32 → 53 | 20 |
| Twilight Psy | 10 | 3 → 13 | 13 |
| Witch House | 24 | 21 → 45 | 28 |

O teste completo com arquivos gerados preservou 107 gravações anteriores elegíveis. As 243 entregas até esgotamento não repetiram gravações ou identidades verificadas. Cada estilo percorreu uma sequência com o seletor e a aleatoriedade reais do runtime em VM; Psybreaks, Speedcore e Witch House também têm evidência separada de dez seeds fixas com dez seleções cada. Estes números não são testes de áudio.

## Proteção contra repetição

O seletor e a fila agora usam os mesmos créditos verificados da apresentação: aliases, integrantes de projetos, colaboradores e remixers. Os pares reais Pspiralife/Electrypnose e Primal Code/Pianeti Sintetici reproduziram a falha e agora passam, inclusive após salvar, limpar filtros e recarregar. O isolamento entre perfis permanece. Ao esgotar os artistas elegíveis, o teste exige ausência de candidato em vez de reciclar um artista.

A ampliação é aditiva: não ativa a política de profundidade dos catálogos estritos anteriores. As provas por gravação precisam carregar antes da importação. BPM não publicado continua desconhecido e não entra em filtros de andamento exato. IDs e edições não podem receber prévias de outra gravação durante o merge. A memória é finita (até 12.000 registros no perfil e uma janela anônima de 96); não existe garantia de ausência eterna de repetição.

## Áudio das gravações novas

As 261 gravações tiveram progresso real em navegador, vinculadas aos IDs dos provedores. As provas distinguem prévia direta de amostra do stream oficial do Bandcamp; as amostras não validam por si só o widget no app. Os coletores de Morning, Techno e Hardgroove limitaram as respostas a 192 KiB; o coletor Psy interrompeu após o teste curto, mas não mediu o total de bytes transferidos. Nenhum URL assinado de stream é publicado no catálogo.

## Validação final dos artistas

A campanha inicial da candidata `51df4854` encontrou uma divergência real: 169 dos 261 registros novos passavam na elegibilidade por gravação, mas a validação posterior do artista consultava apenas a lista antiga. Full-On Morning mostrou o efeito em navegador: Life Extension — Equal In Life era selecionada e a interface restaurava a faixa anterior. A correção reconhece a prova vinculada à mesma gravação, artista e estilo no guard final, sem cadastrar um artista em outros gêneros. Os testes exigem que a gravação sem prova ou com edição/estilo adulterado continue bloqueada.

A campanha Chromium anterior foi interrompida após 64 estilos observados (62 áudios confirmados); as falhas de Psycore e Full-On Morning e todas as tentativas foram preservadas. A campanha WebKit também foi interrompida quando o defeito foi confirmado. As campanhas interrompidas são diagnósticos, não aceitação completa; a candidata corrigida terá execução completa nova.

## Áudio dos 180 estilos

A candidata protegida `790c5f6624139aeeb929e6d9a7db28aba047d620` (`20261208depth2`, deployment `dpl_Cg86qBTGQNP7uemHwnyUDu7jz88B`) confirmou **180/180 estilos em Chromium e 180/180 em WebKit**, com ao menos um segundo de reprodução real por estilo, fonte correspondente à gravação e nenhum erro JavaScript ou divergência de integridade.

| Motor | Primeira passagem | Retestes em contexto novo | Resultado após retestes |
| --- | ---: | --- | ---: |
| Chromium | 178/180 | Freeform e Disco House | 180/180 |
| WebKit móvel simulado | 179/180 | Freeform | 180/180 |

Freeform inicialmente selecionou o player SoundCloud de Mubali, sem mídia/progresso em 40 segundos; o reteste selecionou Kiwa — Phat Cat, com áudio Apple real. Disco House inicialmente ficou sem progresso na prévia Apple de COEO — Mydonna; a mesma gravação tocou no reteste. As primeiras falhas permanecem no histórico, não são apresentadas como sucesso na primeira tentativa.

Os sete assets e os 211 JSON efetivamente utilizados na primeira passagem foram verificados contra o commit e novamente ao fim de cada campanha. O resumo com retestes conserva as tentativas e referencia por hash os relatórios da primeira passagem. Os testes usaram atalhos reais dos 180 estilos e checaram busca/seleção em português, inglês e espanhol. WebKit executou no macOS com configuração de iPhone; não foi um iPhone físico.

As buscas SoundCloud permaneceram pausadas após o limite anterior. Durante as campanhas, `youtube-search` também respondeu 429 sem `Retry-After` e foi pausado; ambos ficaram explicitamente pausados nos retestes. O corpo disponível não permite concluir se o limite observado foi diário ou do provedor. Não houve insistência, mudança de identidade/rede ou alteração de cotas. Players diretos continuaram disponíveis.

A confirmação cobre uma amostra real por estilo; não afirma que todas as gravações do catálogo ou provedores permanecerão disponíveis. As sequências adicionais também passaram: **13/13 estilos, três entregas por estilo, 39/39 áudios em cada motor**, no mesmo contexto por estilo. A primeira entrega usou o atalho de gênero; as duas seguintes usaram Outra faixa. Cada entrega exigiu pelo menos um segundo de progresso novo e fonte correspondente, sem repetir gravação, fonte ou qualquer chave verificada de artista/participante. Sem nova tentativa nessas sequências. A trajetória real de Morning incluiu Life Extension — Equal In Life, seguida de Re:actor — Equations e Perlook — Programming.

O [resumo de evidências](catalog-depth-audio-20261208.evidence.json) contém os resultados por estilo, todas as tentativas, as sequências, os hashes dos assets/JSON e dos relatórios locais brutos. URLs assinados de stream não são publicados nesse resumo. O teste portátil está em `scripts/verify-all-style-audio.mjs`; o teste de sequências está em `scripts/verify-depth-style-sequences.mjs`.

Diagnóstico anterior, separado da aceitação: a produção `f97fe8bc` confirmou 162/180 estilos em Chromium com limiar de 0,25 segundo e consultas de reprodução suprimidas. Novo diagnóstico dos 18 restantes com contexto limpo e consultas normais confirmou 17/18 acima de um segundo. A falha restante selecionou Danilo Vigorito — Imaginary Boy sem rota reproduzível; essa gravação permanece sem alteração, pois não houve prova primária de áudio para a edição exata. Os quatro registros oficiais de Hardgroove são uma recuperação aditiva. Houve respostas 429 do serviço SoundCloud; o teste respeita a pausa, sem tentar contornar a restrição.

## Verificações do produto

A auditoria estrita mantém zero problemas críticos e os 82 avisos anteriores. Passaram as regressões de histórico, fila, variedade, isolamento de conta, primeira experiência, integridade Psytrance e segurança das recomendações, além dos catálogos revisados anteriores. A verificação do produto passou com capturas obrigatórias de desktop, iPhone, telefone pequeno, paisagem e Sonic Start. O teste Rock/Wave confirmou áudio original, filtros, preferências, compartilhamento em ambiente local fictício e isolamento nativo.

Os testes locais não gravaram dados em contas reais. Esta mudança não inclui migração, binário nativo ou alteração de configuração de segurança.
