# Ampliação de estilos e validação de áudio — 8 de dezembro de 2026

## Catálogo e variedade

Candidata `20261208depth2`: 257 gravações novas nos 13 estilos abaixo e quatro gravações oficiais para recuperar cobertura de Hardgroove Techno. O catálogo gerado soma 10.168 gravações em 180 estilos; o núcleo inicial permanece com 2.064 gravações.

| Estilo | Novas gravações | Elegíveis antes → depois | Artistas independentes entregues no percurso |
| --- | ---: | ---: | ---: |
| Dark Experimental | 28 | 1 → 29 | 23 |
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

O teste completo com arquivos gerados preservou 107 gravações anteriores elegíveis. As 242 entregas até esgotamento não repetiram gravações ou identidades verificadas. Cada estilo percorreu uma sequência com o seletor e a aleatoriedade reais do runtime em VM; Psybreaks, Speedcore e Witch House também têm evidência separada de dez seeds fixas com dez seleções cada. Estes números não são testes de áudio.

## Proteção contra repetição

O seletor e a fila agora usam os mesmos créditos verificados da apresentação: aliases, integrantes de projetos, colaboradores e remixers. Os pares reais Pspiralife/Electrypnose e Primal Code/Pianeti Sintetici reproduziram a falha e agora passam, inclusive após salvar, limpar filtros e recarregar. O isolamento entre perfis permanece. Ao esgotar os artistas elegíveis, o teste exige ausência de candidato em vez de reciclar um artista.

A ampliação é aditiva: não ativa a política de profundidade dos catálogos estritos anteriores. As provas por gravação precisam carregar antes da importação. BPM não publicado continua desconhecido e não entra em filtros de andamento exato. IDs e edições não podem receber prévias de outra gravação durante o merge. A memória é finita (até 12.000 registros no perfil e uma janela anônima de 96); não existe garantia de ausência eterna de repetição.

## Áudio das gravações novas

As 261 gravações tiveram progresso real em navegador, vinculadas aos IDs dos provedores. As provas distinguem prévia direta de amostra do stream oficial do Bandcamp; as amostras não validam por si só o widget no app. Os coletores de Morning, Techno e Hardgroove limitaram as respostas a 192 KiB; o coletor Psy interrompeu após o teste curto, mas não mediu o total de bytes transferidos. Nenhum URL assinado de stream é publicado no catálogo.

## Validação final dos artistas

A campanha inicial da candidata `51df4854` encontrou uma divergência real: 169 dos 261 registros novos passavam na elegibilidade por gravação, mas a validação posterior do artista consultava apenas a lista antiga. Full-On Morning mostrou o efeito em navegador: Life Extension — Equal In Life era selecionada e a interface restaurava a faixa anterior. A correção reconhece a prova vinculada à mesma gravação, artista e estilo no guard final, sem cadastrar um artista em outros gêneros. Os testes exigem que a gravação sem prova ou com edição/estilo adulterado continue bloqueada.

A campanha Chromium anterior foi interrompida após 64 estilos observados (62 áudios confirmados); as falhas de Psycore e Full-On Morning e todas as tentativas foram preservadas. A campanha WebKit também foi interrompida quando o defeito foi confirmado. As campanhas interrompidas são diagnósticos, não aceitação completa; a candidata corrigida terá execução completa nova.

## Áudio dos 180 estilos

A validação final em Chromium e WebKit será registrada aqui após a execução na candidata protegida, com ao menos um segundo de reprodução real por estilo, identidade de fonte, hashes dos arquivos e tentativas preservadas.

Diagnóstico anterior, separado da aceitação: a produção `f97fe8bc` confirmou 162/180 estilos em Chromium com limiar de 0,25 segundo e consultas de reprodução suprimidas. Novo diagnóstico dos 18 restantes com contexto limpo e consultas normais confirmou 17/18 acima de um segundo. A falha restante selecionou Danilo Vigorito — Imaginary Boy sem rota reproduzível; essa gravação permanece sem alteração, pois não houve prova primária de áudio para a edição exata. Os quatro registros oficiais de Hardgroove são uma recuperação aditiva. Houve respostas 429 do serviço SoundCloud; o teste respeita a pausa, sem tentar contornar a restrição.

## Verificações do produto

A auditoria estrita mantém zero problemas críticos e os 82 avisos anteriores. Passaram as regressões de histórico, fila, variedade, isolamento de conta, primeira experiência, integridade Psytrance e segurança das recomendações, além dos catálogos revisados anteriores. A verificação do produto passou com capturas obrigatórias de desktop, iPhone, telefone pequeno, paisagem e Sonic Start. O teste Rock/Wave confirmou áudio original, filtros, preferências, compartilhamento em ambiente local fictício e isolamento nativo.

Os testes locais não gravaram dados em contas reais. Esta mudança não inclui migração, binário nativo ou alteração de configuração de segurança.
