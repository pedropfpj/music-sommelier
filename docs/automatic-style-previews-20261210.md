# Prévias automáticas por estilo — 10/12/2026

**Status: publicado; validações WebKit e Safari no simulador aprovadas.**

## Escopo

A atualização acrescenta **398 gravações identificadas na Apple em 37 estilos anteriormente sem candidato direto conhecido**. Créditos e fontes permanecem vinculados aos metadados. As uniões preservam **168 registros e provas anteriores**, totalizando 566 entradas nesses 37 pacotes.

A classificação usa provas distintas, explicitadas por gravação:

- Gênero específico do próprio provedor, como Baile Funk e Breakbeat; ou participação exata em listas editoriais, como [Detroit Techno Essentials](https://music.apple.com/us/playlist/detroit-techno-essentials/pl.63fda901eac446a6b7d028edc6fb3eec) e [Best of Breakcore](https://music.apple.com/us/playlist/best-of-breakcore/pl.8b2863f5974b45c1aa7317fbbe0e625e).
- Compilações dedicadas de selos identificados, como [Frenchcore Compilation, Pt. 01](https://music.apple.com/us/album/frenchcore-compilation-pt-01/1297455854), com pertencimento à coleção confirmado.
- Contexto do álbum publicado pelo selo: [experimental darkpsy](https://asrecords.bandcamp.com/album/among-the-teeth-of-time), [Hi-Tech](https://www.ovni-records.com/hi-tech), [SATURATED! VOL. 10](https://saturaterecords.bandcamp.com/album/saturated-vol-10) e [Liquid Ritual Vol. 01](https://liquidritual.bandcamp.com/album/liquid-ritual-vol-01).
- Contexto documentado da série ou edição: [Jungle Hits/Jet Star](https://www.jetstar.co.uk/artist-albums/jungle-hits) e [Inside the Sound](https://www.goastore.com/ananda-shake-inside-the-sound.html). O contexto Utopia de 2007 permanece separado dos metadados da edição Apple/Oranda de 2026.

Esses contextos não equivalem a reconhecimento acústico, igualdade de IDs entre provedores ou classificação exata de subgênero pela Apple em todos os casos. BPM e vocais permanecem desconhecidos quando não comprovados.

## Comportamento e variedade

O feed automático exige prévia direta aprovada, vinculada à gravação exibida. As rotas Apple antigas `Music1/3/5` exigem prova própria de HTTP/decode e reprodução; a URL publicada permanece intacta. Embeds manuais continuam disponíveis nos fluxos apropriados, separados do autoplay. Deezer permanece desabilitado.

A colisão Wave/Hardwave preserva a edição Apple de Wave em sua própria participação de estilo, sem modificar o registro global anterior. Uma sugestão lateral de artista deixa de consumir outra faixa do feed automático. O gerador também preserva os participantes declarados, incluindo remixadores e convidados citados nos créditos; esses nomes entram no histórico global de artistas. Filtros, exclusões e identidade global permanecem estritos; a falta de candidato elegível é apresentada como esgotamento.

A variedade é finita: Morning contém **nove gravações de três grupos de artistas**; Baile Funk permite 11 conjuntos de participantes frescos; Hi-Tech permite sete ou oito conforme a ordem das colaborações. O lote automático novo de Hardgroove tem dois artistas. No censo anterior, **73 outros estilos fora desses 37** tinham somente um ou dois artistas automáticos. Capacidade de reprodução em 204 estilos não estabelece múltiplos artistas em cada estilo nem memória ilimitada.

## Evidência e publicação

**398/398 passaram** HTTP/decode AAC/PCM e WebKit móvel, com três segundos de avanço e gesto por candidato.

**Campanha WebKit integrada:** 204 estilos, 277 áudios e 73 decisões aprovados, com fonte vinculada ao cartão e avanço nativo mínimo de três segundos. Zero duplicações nos streams, erros JavaScript/assets, HTTP 429 ou alterações de fonte; cleanup concluído. Cada estilo usou guest novo: três gravações em 36 estilos novos, duas em Hardgroove e uma nos outros 167.

O censo offline registra 9045 entradas elegíveis e 3215 com capacidade automática nos 204 estilos. A integração dos 37 pacotes preservou 398 registros novos e 168 anteriores, completando 390 entregas finitas por estilo; esse total não representa pessoas globalmente distintas.

A auditoria dos 398 encontrou IDs únicos e nenhuma repetição de artista+título entre estilos. A correção importou 278 relações de participantes, preservando 16 anteriores; 67 controles e 37 materializações offline comprovaram cinco remixadores no histórico e nas exclusões.

**Safari nativo após publicação (simulador/XCTest):** 20 decisões — dez arrastos e dez toques — e 21 cartões com avanço do relógio da prévia, sem Play extra. Os 21 créditos visíveis foram únicos, sem sobreposição com os 64 anteriores, rolagem auxiliar entre decisões ou deslocamento observado do cartão. O teste terminou em 230,105 segundos; simulador e lock encerrados. A evidência nativa verifica o fluxo e o avanço do contador, sem comprovar providerID, PCM, FPS ou iPhone físico.

O build `20261210all2042`, commit `1f472ea6`, foi publicado: **443/443 arquivos** canônicos corresponderam aos hashes congelados. Recibos, escopos e falhas anteriores preservadas estão no [resumo de validação](automatic-style-previews-20261210-validation.json).
