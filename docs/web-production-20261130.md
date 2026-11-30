# Sonic Search Web — pacote de produção de 30/11/2026

Build `20261130production1`, preparado para `https://sonicsearch.app` no projeto Vercel `music-sommelier1`.

## Integração

Merge normal de `codex/web-major-update-20261123` (`e639645c`) com a main remota (`f4c20e53`), preservando ambos os históricos. A pasta principal com alterações locais foi mantida; a integração usa o worktree `sonicsearch-web-production-20261130` e a branch `codex/web-production-20261130`.

A atualização inclui aprendizado por BPM exato das curtidas, sinais neutros para pulo sem ouvir e falha de áudio, preferência limitada por variedade de selos, filtros removíveis, Biblioteca própria no Web, confirmação/Desfazer e recuperação de início/buffer. O relatório [da candidata](web-major-update-20261123.md) detalha comportamento, evidências anteriores e limitações.

Os ajustes de Premium, ícones e controles móveis presentes na main foram preservados. Os dois plugins de avaliação iOS foram mantidos para compatibilidade: quando `SonicReviews.completedListening` está disponível, a política nativa tem prioridade e os contadores da política JavaScript antiga ficam desativados. `SonicAppReviews` continua como fallback em binários antigos. Esta operação publica o Web, sem enviar um binário às lojas.

## Verificações deste pacote

- Build dos assets concluído: 9.679 faixas, 169 estilos, 2.028 faixas no núcleo.
- Passaram os testes de avaliação nativa/fallback, inteligência de recomendação, histórico, navegação, primeira experiência, Full-On Night revalidado, BPM local/nuvem, Biblioteca, sincronização e visibilidade Premium.
- Biblioteca e filtros passaram em Chromium e WebKit: idiomas PT/EN/ES, tamanhos de 320/393/1440 px, remoção/Desfazer, filtros, áudio, recarga e isolamento de perfil. Zero exceções JavaScript nos cenários da Biblioteca. Esses testes usam dados simulados e áudio gerado.
- Cinco gravações reais de cinco artistas em cada motor, Chromium e WebKit móvel simulado: 5/5 áudios diretos confirmados em cada motor, zero repetição de artista/gravação, filtro 145–155 BPM e histórico preservados após recarga. Evidência local em `.vercel/production-qa/full-on-night-summary.json` e JSONL por motor.
- `product-verify.mjs --screenshots --strict-screenshots` passou, incluindo desktop, iPhone simulado, telefone pequeno, paisagem e abertura. Capturas da Biblioteca e dos filtros revisadas.
- Sintaxe JavaScript, parse Swift e estrutura do projeto Xcode passaram. Não foi gerado nem publicado um novo binário nativo.

Não houve teste de login em conta real ou em iPhone físico. As amostras de reprodução e o benchmark anterior não demonstram melhoria geral de satisfação ou retenção.

## Identidade dos arquivos testados

SHA-256:

```text
app.min.js                7f167fcdd5099777a68d73a1e626bfa7c0af63694aa47c0fb357c99112821b51
styles.min.css            8c4b1d84e9cd158a3e2cefa8b9641969b9af6f48eaaa6b0a4d05e762067327b3
discovery-experience.js   72925276a4168a0b12fe042678616537555b840980b6a04d06e4851d42f29028
discovery-experience.css  f641b5ae80c77d6cdac84a59448b6d6694672ee759ce4f6f917a4d6b3415932c
```

Na conferência anterior ao envio, o domínio oficial servia `20261115batida101`; a implantação de produção anterior era `dpl_C4P95ALn4n5c8ZtQE4P3kz29Qa4j` (`music-sommelier1-8etes31en-cbklabs.vercel.app`). Nenhuma configuração de proteção de implantação ou de ambiente foi alterada nesta integração.
