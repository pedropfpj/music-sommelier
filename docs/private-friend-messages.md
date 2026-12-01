# Conversas individuais no Sonic Search Web

Primeira versão de 01/12/2026, sobre `origin/main` em `88c93cad96d5d0a6fca071386156b73224db2c68`. O checkout social fica separado do projeto original e da expansão posterior de estilos. O app nativo não foi alterado.

## Fluxo disponível

- **Perfil → Amigos e descobertas → Pessoas**: busca somente pelas informações que o dono tornou públicas, nome escolhido para amigos, pedido, aceite/recusa e lista de amigos. Reutiliza a amizade e o consentimento já existentes. Convites continuam disponíveis para perfis privados.
- **Conversar / Conversas**: conversa individual entre dois amigos aceitos, texto com até 2.000 caracteres, histórico paginado, exclusão da própria mensagem, denúncia e bloqueio. Atualização manual e a cada 30 segundos enquanto a conversa está visível.
- **Descobrir → Enviar para amigo**: escolhe uma gravação, mostra os amigos e o destinatário, permite uma mensagem e só envia após confirmar. O cartão não é publicado no feed coletivo.
- **Ouvir esta faixa**: reautoriza a mensagem no servidor e usa o caminho de preparação e reprodução exata já usado pelas descobertas de amigos. Artista, título/versão, estilo, identificador e fonte acompanham o cartão. Falha de áudio não troca a gravação nem marca uma descoberta como ouvida. A mensagem privada não preenche comentários públicos.

Rascunhos ficam em memória enquanto a conta estiver aberta. Navegar pelo app os preserva; trocar de conta os elimina. Uma tentativa cujo resultado se perdeu reutiliza seu identificador e não duplica a mensagem. Não há grupos, push, anexos genéricos, recibos de leitura ou criptografia ponta a ponta nesta versão.

## Prévia preservada

Abra `http://127.0.0.1:8802/__lab` no computador que executa o projeto. Ana e Bia começam amigas, com uma conversa de exemplo; Caio está disponível para novos pedidos. Use uma janela normal e outra privada, ou perfis de navegador separados, para testar as duas contas simultaneamente. Se aparecer a calibração inicial, use **Pular por enquanto**.

Na faixa superior de teste, **Abrir conversas** entra no recurso; **Abrir faixa de teste** coloca uma gravação fictícia no Descobrir para testar **Enviar para amigo**. O áudio é um tom sintético de oito segundos, claramente identificado. O teste automatizado do app completo também verifica o caminho real do player com bytes WAV decodificáveis e metadados correspondentes ao item escolhido.

Para reiniciar a prévia neste checkout:

```sh
node scripts/friend-messages-preview.mjs
```

Servidor restrito a loopback, sem hospedagem pública. Usa os handlers reais e PostgreSQL local via PGlite. Auth e Storage seguem adaptadores fictícios; não aceita credenciais de produção. O servidor remove configurações de serviços herdadas e bloqueia fetch externo; a página da prévia limita conexões, mídia e frames pela CSP. Dados de teste persistem em `.vercel/friend-messages-preview/`, ignorado pelo Git. Não apagar esse diretório durante a revisão, para preservar a conversa de teste.

## Autorização e persistência

Migração adicional: `supabase/migrations/20261201000100_friend_messages.sql`.

`friend_messages` pertence a uma relação aceita (`friend_edges.id`). A API determina o remetente pela sessão, sincroniza os bloqueios privados dos dois participantes e revalida a relação no RPC sob o mesmo lock utilizado pela amizade. RLS restritiva e permissões impedem acesso direto de `anon`/`authenticated`; somente o backend pode executar as funções. A API mantém respostas privadas sem cache e o orçamento durável já usado por Amigos.

Um UUID de envio é único por remetente e tem uma impressão do conteúdo e da relação. Reenvios idênticos retornam a mesma mensagem; conteúdo diferente com o mesmo UUID é conflito. Exclusão deixa uma marca sem texto/cartão e reenvios não restauram o conteúdo. Remover ou bloquear a amizade elimina a conversa por chave estrangeira; uma amizade posterior recebe outro identificador e não recupera mensagens anteriores. A confirmação de remoção/bloqueio informa esse efeito. Denúncias utilizam o armazenamento privado de moderação existente e enviam somente a mensagem denunciada e os identificadores necessários.

## Validação

Registro: `reports/friend-messages-acceptance-20261201.json`.

```sh
node scripts/test-friend-messages.mjs
node scripts/test-friend-messages-full-app.mjs
# Com a prévia em execução:
node scripts/test-friend-messages-preview.mjs
```

Os testes usam Ana, Bia e Caio fictícios. Cobrem pedidos cruzados sem aceite automático, pendência, recusa, aceite, terceiros e autores forjados negados, reenvios concorrentes, falha após persistência sem duplicação, paginação, reinício do banco, moderação, exclusão, bloqueio, remoção, negação de SQL/RPC e troca de conta. O navegador usa `index.html` e `app.min.js` completos, verifica o player e telas de 375 e 1440 pixels. A prévia autossuficiente é testada adicionalmente sem interceptar requisições do app, incluindo o retorno de login.

Os checks de amizades, perfil, privacidade, sessão e preparação/reprodução exata também foram executados. O teste antigo de navegação de Amigos foi atualizado para a navegação já existente em `88c93cad`: entrada pelo Perfil e Biblioteca entre as cinco abas principais.

## Ativação posterior

Não houve migração, publicação, envio ou alteração de configuração em produção. Para habilitar em outro ambiente, aplicar primeiro a migração adicional sobre as migrações existentes e publicar os arquivos web/API juntos. Depois habilitar `SONIC_FRIENDS_ENABLED=true` e `SONIC_FRIEND_MESSAGES_ENABLED=true`, com o social e a autenticação já configurados. A flag de mensagens nasce desligada em `.env.example` e depende da flag de Amigos.

Ainda precisam de validação nesse ambiente: Supabase/PostgREST e sessões reais, Storage de moderação real, comportamento de concorrência em PostgreSQL remoto e provedores musicais externos. A prévia local prova o fluxo e a autorização com banco real local; não equivale a um teste de produção. A expansão de estilos será feita em outro checkout e não modifica esta prévia.
