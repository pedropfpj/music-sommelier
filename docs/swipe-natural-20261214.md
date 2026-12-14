# Swipe de faixas no iPhone · 14 de dezembro de 2026

A versão web `20261214swipe19` inclui as correções de `d5c7c03c`, `f02272b3`, `b94e8a20`, `d231393f`, `522278e7`, `33abf895` e `2e5ccde2`. O [registro dos testes](swipe-natural-20261214.validation.json) identifica o código, os arquivos servidos e a sequência de faixas.

## Por que a carta parava

Em uma execução no Safari do simulador, o navegador cancelou o gesto mesmo após o arrasto horizontal da capa. A captura do toque na carta reduziu esses cancelamentos. Em outra execução, a soltura chegou ao aplicativo, mas a busca da próxima música ocupou a tela por mais de dois segundos. O diagnóstico da versão 12 contou 2.544 chamadas à verificação de elegibilidade em uma única escolha. Esse tempo excedia o limite de recuperação da animação.

Na versão 13, o teste com o histórico do simulador parou antes do primeiro gesto. O app exibiu uma mensagem de esgotamento. O teste local reproduziu essa situação com as 17 faixas iniciais elegíveis já ouvidas. A versão 14 amplia a seleção inicial usando o catálogo do site e conserva o histórico.

No Chromium, uma sequência longa da versão 14 expôs um segundo caso de esgotamento. Depois de vários testes de escolha na mesma sessão, a quarta soltura por toque registrou a ação e manteve a carta anterior. A versão 15 também repõe a fila durante a escuta. Os testes cobrem as duas situações com histórico preservado.

A versão 15 passou na sequência longa, mas a carga agendada aos 22 segundos coincidiu com um atraso acima de 2,5 segundos antes do gesto seguinte em outro teste no Chromium. A versão 16 passou a adiar tanto a importação completa quanto a manutenção do catálogo enquanto houver uma carta ativa na descoberta. As buscas por estilo e BPM continuam disponíveis.

O vídeo do Safari na versão 15 mostrou que a capa sumia durante a saída, mesmo com as seis trocas confirmadas. Na versão 17, a carta que sai usa a imagem já decodificada. O relógio da animação volta a zero no início da reprodução do efeito para compensar o tempo gasto na troca de áudio.

A gravação lenta da versão 17 mostrou o indicador mudando enquanto a capa permanecia no centro até a soltura. Na versão 18, durante o toque no WebKit móvel, a carta usa os deslocamentos horizontal e vertical da própria caixa. A volta ao centro usa as mesmas coordenadas. A saída começa na posição da carta ao soltar.

Na versão 18, o vídeo do simulador confirmou a resposta da carta sob o dedo, com 30 posições horizontais distintas da borda da capa no arrasto para a direita e 29 no arrasto para a esquerda. A etapa de saída após a soltura ainda saltava para o fim. Na versão 19, a animação do toque no WebKit móvel continua na mesma direção, avançando no máximo 32 ms por quadro. A limpeza dos efeitos mantém o prazo de 900 ms, independentemente do áudio.

## Como funciona agora

- A indicação de curtir ou passar acompanha a posição da carta. O usuário pode mudar de lado até soltar. Voltar ao centro, perder a captura ou receber um cancelamento deixa a música atual sem voto.
- Se o navegador entregar apenas o início e a soltura, o app exige a distância completa e a direção horizontal para confirmar a escolha. Um toque curto continua neutro.
- Durante a reprodução, o app prepara até 16 opções em pequenos lotes. Na soltura, revalida os bloqueios e pontua até oito candidatas. O caminho anterior continua disponível quando a fila não tem opção válida.
- O player inicia a tentativa de reprodução no gesto. As tarefas visuais secundárias aguardam a animação. A biblioteca lê o histórico atualizado quando o usuário abre a aba.
- Para quem já ouviu várias faixas e está com a busca livre, o app antecipa até 64 candidatas do catálogo principal. Com menos de dez faixas preparadas, a descoberta livre também busca mais opções durante a escuta, em lotes de seis. O filtro de estilo continua valendo quando selecionado. A Deezer permanece desativada.

## Como conferir no celular

1. Abra o [Sonic Search](https://sonicsearch.app/) e toque em **Ouvir uma faixa**.
2. Segure a capa e arraste para os dois lados, voltando ao centro antes de soltar. Confira se a música continua e a escolha fica neutra.
3. Arraste a capa para a direita e solte. Depois arraste o título da próxima faixa para a esquerda e solte. Confira o avanço do tempo de reprodução e a disponibilidade dos controles após cada troca.
4. Escolha um estilo com novas faixas e repita a sequência. Se as prévias inéditas realmente se esgotarem, a interface oferece ajuste de filtros.

## Validação

As 15 suítes locais de lógica passaram. As 24 verificações de gestos incluem arrasto oblíquo, inversão, retorno ao centro, cancelamento e soltura rápida. A suíte de fila cobre 12 situações, inclusive o esgotamento inicial, a reposição durante a música, a troca de sessão durante uma carga e o adiamento dos dois temporizadores de manutenção.

| Ambiente | Verificação na versão 19 |
| --- | --- |
| Chromium e WebKit locais | 33 testes de intenção, 15 de movimento no Chromium e 12 no WebKit. Sem erros de página. |
| Chromium com toque | Dez decisões e 11 músicas distintas, incluindo a inicial. |
| WebKit com toque sintético | As saídas para a direita e para a esquerda tiveram 16 posições intermediárias visíveis cada, sem recuo e com a capa preservada. O maior passo foi de 23,2 pixels em uma tela de 393 pixels. Esse teste ativou a detecção de suporte ao toque do WebKit móvel. |
| WebKit no site público | Sessão nova em tela de iPhone 13 emulada. Durante o arrasto de mouse de −120 pixels, “Kiara” continuou tocando. Aos 493 ms após a soltura, “Burning (Vibe Mix Edit)” já tocava com a capa carregada, a carta centralizada e os controles disponíveis. |

Os testes locais de movimento usaram áudio sintético associado a cada faixa. O tempo de resposta do site público é uma observação de uma sessão e pode variar com a conexão e a fonte do áudio.

### Safari no simulador de iPhone 17 com iOS 26.5

A sequência lenta usou um deslocamento curto de 38 pontos e dois arrastos de 125 pontos, a 120 pontos por segundo. Ao soltar a carta de “Meant to Be” antes do limite, a música voltou à posição original e o contador avançou de 6 para 7 segundos. A curtida pela capa e a passada pelo título levaram a “I Am the Program” e “Istid III, Pt. II”.

A análise do vídeo acompanhou o deslocamento da imagem da capa além da posição de soltura. Na versão 18, o teste lento não encontrou posições adicionais confiáveis. Na 19, a imagem continuou visível em várias posições até cerca de 120 pontos adicionais para a direita e 118 para a esquerda. A análise por contraste e correlação mede a imagem visível, sem determinar quantos quadros por segundo um aparelho físico exibirá.

A outra rodada usou seis gestos rápidos, alternando entre capa e título e entre curtir e passar. Os seis chegaram a outra música. A imagem da capa continuou se deslocando depois do arrasto nos seis casos. A sessão incluiu sete faixas e sete créditos de artista diferentes. Somadas as duas rodadas, foram dez faixas e dez créditos de artista distintos.

O teste usou o toque nativo do simulador no site público. Após cada troca, verificou se o controle **Pausar** estava disponível, o estado indicava reprodução e o contador avançava ao menos um segundo sem apertar play novamente. Também conferiu a disponibilidade dos dois botões de escolha. O retorno ao centro depois de inverter a direção com o dedo ainda na tela foi testado nos navegadores locais. No Safari do simulador, o teste de retorno soltou antes do limite.

Esta validação cobre o swipe de faixas. O teste em iPhone físico, o navegador interno do Instagram e a conferência individual de todas as prévias dos 204 estilos ficaram fora desta rodada.

A gravação dos gestos rápidos ainda mostra um intervalo de aproximadamente 0,24 a 0,33 segundo entre a última posição do arrasto e o início visível da saída. A imagem continuou o percurso nos seis casos. A gravação não determina o instante exato em que o navegador recebeu a soltura.
