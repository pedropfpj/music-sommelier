# Sonic Search Web — auditoria e melhoria visual, 08/12/2026

Build `20261208room1`, branch `codex/web-quality-visual-20261208`. Base `47795053`: os arquivos principais, catálogo e HTML foram comparados por SHA-256 com a produção `20261207trends7` antes das mudanças. A main remota estava em `88c93cad`, atrás da publicação por CLI. O trabalho usa um checkout separado; a pasta principal com alterações locais foi preservada.

## Recomendações: evidências e limites

Quinze scripts existentes passaram, cobrindo ranking, identidade de gravação/artistas e colaborações, fila, fallback sem repetição, anonimato, troca de conta, histórico, armazenamento, feedback neutro, aprendizado e filtros estritos.

A auditoria adicional usou funções reais do seletor e catálogo/provas locais: **209 sessões, 180 estilos, 1.103 entregas**, sem repetir gravação ou artista dentro das sessões e sem violar estilo/BPM. **195 ciclos de salvar/carregar** preservaram as exclusões. Uma seed cobriu os 180 estilos; duas seeds extras cobriram 12 estilos representativos, além de cinco recortes de BPM. Não houve consulta de áudio nesse experimento.

Na cobertura de cinco sugestões por estilo, **167 estilos chegaram a cinco**, e 13 pararam antes por falta de novos artistas elegíveis no recorte local. Psybreaks chegou a dois, Twilight Psy a três e Dark Experimental a um. Nas sessões mais longas e nos recortes de BPM, houve 24 esgotamentos ao todo. O motor não reciclou artistas para preencher a amostra. Isso identifica um limite de inventário, não prova que todas as fontes externas estejam esgotadas.

O probe controlado com faixas reais confirmou duas curtidas de 182/184 BPM mudando a escolha de 200 para 182 BPM; a base anterior manteve 200. Não é uma medição de satisfação. Não houve alteração de score, elegibilidade ou catálogo nesta atualização.

A memória continua limitada a 12.000 exposições por perfil e 96 no histórico anônimo. A auditoria não garante ausência de repetição para sempre, nem substitui avaliação de ouvintes ou testes de OAuth/contas reais. Reprodução explícita de uma faixa salva ou de uma tendência é uma ação diferente de pedir uma nova recomendação.

Evidências locais: `.vercel/quality-20261208/algorithm-{audit,summary}.json`, `checks.json` e `tempo-probe.json`. Os scripts de benchmark receberam somente um limite de buffer maior para ler o código anterior pelo Git. A fixture de Perfil foi atualizada para aceitar Rock, já permitido pelo produto, e continuar rejeitando estilos inexistentes.

## Áudio, Biblioteca e APIs

- Base pública: Chromium e WebKit móvel simulado confirmaram áudio real em **20/20 faixas Full-On Night por motor**, com 20 artistas distintos, filtro 145–155 BPM e exclusões preservados após recarga.
- Recuperação de início e buffer: quatro cenários de cada tipo por motor passaram, com WAV/AAC gerados, separados da validação musical.
- Produção: cinco avanços normais e escolhas por busca de Rock psicodélico, Psybreaks, Twilight Psy e Hardcore confirmaram áudio em contexto descartável. Não houve exceção JavaScript. O smoke bloqueou requisições não GET, inclusive consultas POST; não representa todo o tráfego normal de um usuário autenticado.
- Biblioteca, BPM local/nuvem, remoção/Desfazer, sincronização simulada, perfil e armazenamento: 15 suites funcionais passaram. Biblioteca/filtros passaram em Chromium e WebKit, nos idiomas PT/EN/ES e larguras 320/393/1440. Armazenamento normal salvou e restaurou após reload; o aviso visto no Safari em novembro não foi reproduzido nesses contextos.
- A matriz visual adicional cobriu 198 combinações por motor: 11 temas, três idiomas, três larguras e duas telas. Sem overflow ou exceções JavaScript.
- O primeiro smoke do layout novo confirmou novamente cinco áudios reais por motor, sem repetição, sobreposição de botões ou overflow. Depois dele, os únicos ajustes foram retorno de foco do menu e exclusões explícitas da simulação nativa; o player e o catálogo permaneceram iguais.

Conta, nuvem e falhas controladas dos testes são simuladas. Não houve alteração deliberada de uma conta real, aplicação de migração ou envio de mensagens. WebKit móvel roda no macOS; não é um iPhone físico.

## Falha encontrada nas tendências

Semana/Mês retornaram 503 em produção, e Trimestre alternou entre 503 e uma lista válida. A mesma rota respondeu localmente. O provedor ListenBrainz também alternou entre JSON e uma resposta HTTP 200 com HTML de verificação de navegador. A função implantada tem timeout de 300 segundos; não há evidência de que esse limite tenha causado respostas em aproximadamente sete segundos. O fetch do aplicativo tinha prazo de 6,5 segundos.

Também foi reproduzida uma falha interna: metadados malformados de um provedor de prévia podiam descartar um ranking válido. A correção isola o enriquecimento opcional, com limite efetivo de seis segundos, e delimita a busca do ranking a dez segundos. Recuperação semanal/mensal pode consultar o período anterior real, mantendo suas datas; um trimestre só repete a mesma consulta após falha transitória. HTML de desafio e respostas 429 não são repetidos imediatamente. Nenhum ranking diário é usado como se fosse semanal/mensal.

**17 testes de resiliência passaram**, incluindo falha de prévia, metadados malformados, provedor que ignora abort, sinal já abortado, concorrência fria, HTML e limites de consulta. Os erros de produção agora registram apenas período, motivo técnico e status, sem corpo, credenciais ou identificadores de conta.

A revisão de compatibilidade também encontrou uma chamada inexistente a `writeChoice` no ramo nativo de privacidade do HTML. Ela foi substituída pela API existente `SonicPrivacy.setChoice("no")`, preservando a intenção de manter analytics desligado nesse modo. A correção tem commit separado e não publica um binário nativo.

A correção das tendências não elimina bloqueios ou indisponibilidade do provedor. Quando não há dados válidos, o endpoint mantém 503 e a interface apresenta indisponibilidade e nova tentativa. Não houve tentativa de contornar a verificação externa.

## Melhoria visual

A passagem visual veio depois da auditoria funcional e tem commit próprio. O player aparece antes da exploração de gêneros no Web. No desktop, os controles de exploração ficam ao lado da área de escuta; no celular, vêm depois dela. Os mesmos nós e listeners foram mantidos, e a ordem do teclado acompanha a ordem visual. Os guards excluem o nativo e sua simulação HTTP.

Cabeçalho e navegação ficaram mais compactos; superfícies, contraste, botões e espaços foram uniformizados em tons escuros e verde menta. A Biblioteca ganhou hierarquia mais clara e a chamada semanal deixou de quebrar palavras em colunas estreitas. Os alvos principais têm pelo menos 44 px e o foco fica visível. Ao fechar o menu móvel aberto, o foco retorna ao botão do menu, inclusive ao clicar no fundo da tela.

Arquivos visuais: `discovery-experience.css`, `discovery-experience.js`, `index.html`, o build ID e o retorno de foco em `app.js`, mais o bundle gerado. O catálogo e `catalog-runtime.min.js` não mudaram. As telas de Perfil e DJs mantiveram suas regras de visibilidade; a publicação é Web, sem novo binário nas lojas.

`test-app-menu-focus.mjs` passou em Chromium/WebKit: seleção por teclado e ponteiro, Escape, clique real no backdrop em 760 px, foco desktop e quatro fixtures nativas com marcador Web conflitante. Zero exceções JavaScript.

`product-verify.mjs --screenshots --strict-screenshots` passou, incluindo desktop, telefone pequeno, iPhone simulado, paisagem e abertura. Capturas de revisão: `.vercel/quality-20261208/{before,after,visual-ui}/`. O resultado da publicação e as verificações do domínio são registrados na conversa e no recibo local de implantação.

## Assets finais

SHA-256:

```text
app.min.js                31e5f43c49848af269b07f7d0a756203d90c194c6272e5f9c7565dabed9fb8b8
styles.min.css            fac25b3713d964f19fb9d54933262980fb74a121999ec7a51abcf0c93cdbe2b9
discovery-experience.js   f1f57b661d07c4bd9a531d26b7684af6493251524a62e70593f2dd7f8ea56331
discovery-experience.css  c464d4dd459fa4801a88b96f29d10fd38b3c2903156096830964828acf033a43
```
