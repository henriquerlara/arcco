# ARCCO — Modelo de dados

O ARCCO usa PostgreSQL com dois bancos. Os schemas Prisma são a fonte de verdade:

- `apps/api/prisma/platform/schema.prisma`, conectado por `PLATFORM_DATABASE_URL`: empresas, usuários, permissões e auditoria da plataforma.
- `apps/api/prisma/schema.prisma`, conectado por `EMPRESA_DATABASE_URL`: operação comercial compartilhada, isolada por `empresaId`.

A conexão é configuração do servidor. Empresa não armazena host, porta ou nome de banco. Todas as empresas usam o mesmo produto; não existe discriminador de versão ou ramo de produto no cadastro. A suspensão continua em `Empresa.ativa`.

## Inventário revisado

Foram revisadas as 38 tabelas de aplicação. As tabelas abaixo continuam porque têm consumidores e dados com função operacional ou histórica. Uma tabela vazia na instalação local não é evidência de que a funcionalidade seja descartável.

| Banco | Modelos | Função preservada |
| --- | --- | --- |
| Plataforma | `Empresa`, `Usuario` | Cadastro, limites, sessão e suspensão da empresa |
| Plataforma | `ConjuntoPermissao`, `ConcessaoPermissao` | Templates e permissões efetivas por usuário |
| Plataforma | `LogAuditoria` | Alterações administrativas na mesma transação das permissões |
| Operacional | `Contato`, `Obra`, `ContatoObra`, `Categoria` | Clientes, parceiros, vínculos e cadastros históricos; obras não são reabertas no menu |
| Operacional | `EtapaFunil`, `Oportunidade` | Negócios e estado de pré-venda |
| Operacional | `HistoricoEtapaOportunidade`, `EventoOportunidade` | Transições estruturadas para o indicador de progresso e eventos da jornada; ambos ainda são consultados |
| Operacional | `Atividade` | Agenda, visitas e entregas |
| Operacional | `ConexaoWhatsApp`, `Conversa`, `Mensagem` | Canal, estado do atendimento, mensagens e idempotência; disponibilidade continua limitada pelos módulos |
| Operacional | `Arquivo`, `CampoPersonalizado` | Anexos e definições dos campos usados nos cadastros |
| Operacional | `Fornecedor`, `Produto`, `MovimentacaoEstoque` | Catálogo, saldo e histórico de custo/estoque |
| Operacional | `NotaEntrada`, `ItemNotaEntrada` | Conferência e rastreabilidade da NF-e de compra |
| Operacional | `Orcamento`, `ItemOrcamento` | Propostas, revisões, valores e snapshots dos itens |
| Operacional | `Pedido`, `ItemPedido` | Pedido confirmado e seus itens históricos |
| Operacional | `PagamentoPedido`, `ComissaoPedido`, `ChecklistItemPedido` | Parcelas, comissões e estado das tarefas do pedido |
| Operacional | `ItemSeparacaoPedido`, `ItemCompraPedido` | Quantidades a separar e faltantes apuradas na conversão; não são recalculadas pelo saldo atual |
| Operacional | `HistoricoFasePedido` | Movimentos e retrocessos do pós-venda |
| Operacional | `NotaFiscal`, `ItemNotaFiscal`, `EventoNotaFiscal` | Emissão parcial/total, documentos e eventos fiscais |
| Operacional | `LogAuditoria` | Rastreabilidade da operação na mesma transação do fato |

`_prisma_migrations` é metadado do Prisma e não faz parte dessas 38 tabelas. As duas tabelas de auditoria pertencem a bancos e transações diferentes; não são duplicatas a serem fundidas.

## Remoções da revisão de modelagem

| Modelo | Removido | Motivo |
| --- | --- | --- |
| `Empresa` | `ramo`, `databaseHost`, `databasePort`, `databaseName` | Produto único e conexão operacional global; não controlavam roteamento de banco |
| `ConcessaoPermissao` | `id` | Nenhum consumidor usava essa identidade; a chave primária passa a ser `(usuarioId, chave)` |
| `Produto` | `fatorConversao` | Campo reservado a uma função que não existe e nunca entra no cálculo |
| `CampoPersonalizado` | `usarNoChatbot`, `textoPergunta`, `mostrarNoResumo`, `permitirFiltro` | Metadados gravados, mas sem consumidores que controlem perguntas, resumos ou filtros |
| `Arquivo` | `nomeArmazenamento`, `url` | O caminho já identifica o objeto; a URL de leitura é resolvida pelo provedor quando solicitada |
| `ChecklistItemPedido` | `rotulo`, `automatico`, `ordem` | São constantes do tipo; a API continua entregando os mesmos metadados, derivados do catálogo compartilhado |

São 15 colunas removidas. Preferências atuais do bot, valores de `dadosPersonalizados`, anexos, estados do checklist e registros comerciais permanecem.

A migração também remove o seletor antigo do JSON de configuração. Ela recusa instalações com empresas de outro produto em vez de convertê-las em contas comerciais. Se houver metadados personalizados de checklist fora do catálogo, interrompe antes de removê-los.

## Armazenamento e índices

Os 150 campos que representam IDs internos passam a `@db.Uuid`. Os IDs públicos continuam strings e mantêm seus valores; não há renumeração. IDs externos de integração (`wabaId`, `phoneNumberId`, referências Focus) e identificadores genéricos de entidade continuam texto.

UUID nativo ocupa 128 bits, ou 16 bytes. A redução física total depende também de alinhamento, tamanho de página, índices e espaço livre; não equivale automaticamente à redução de todo o banco. [Documentação do PostgreSQL](https://www.postgresql.org/docs/current/datatype-uuid.html).

Foram removidos 16 índices declarados cujo prefixo já é atendido por índices mantidos. As chaves únicas e as chaves estrangeiras continuam presentes. Uma concessão não precisa mais de um índice do `id` e outro da mesma identidade natural. O índice único antigo de comissão por `pedidoId` também sai: a regra correta é uma comissão por `(pedidoId, parceiroId)`, permitindo os dois parceiros do negócio. A escolha dos índices considera as consultas do código, não apenas contadores de uso de uma base pequena. [Índices multicoluna no PostgreSQL](https://www.postgresql.org/docs/current/indexes-multicolumn.html).

Status da nota de entrada, tipo/status de evento fiscal, período do dia e resultado da entrega usam enums nativos, em vez de texto livre. Estados inexistentes são recusados pelo banco. CPF, CNPJ, CEP, telefones e códigos continuam texto: seus zeros à esquerda e sua identidade não são valores para cálculo.

Não foi feita troca indiscriminada de `text` por `varchar(n)`: isso não oferece economia por reservar menos caracteres. Também não foram reduzidas casas decimais ou usadas quantidades em precisão menor para economizar espaço à custa de informação. [Tipos de texto](https://www.postgresql.org/docs/current/datatype-character.html), [tipos numéricos](https://www.postgresql.org/docs/current/datatype-numeric.html).

## Integridade e snapshots

- IDs, códigos, vínculos e conteúdos comerciais são preservados durante a conversão.
- Telefones, códigos comerciais, chaves fiscais e identidades de mensagens mantêm sua unicidade por empresa ou conversa.
- Um pedido aceita dois parceiros; repetir o mesmo parceiro continua bloqueado.
- Preços, custos, impostos, comissões e quantidades de documentos históricos permanecem como snapshots. Remover esses valores e derivá-los do catálogo atual alteraria o passado comercial e fiscal.
- O histórico de etapas ainda alimenta o progresso do negócio. Eventos alimentam a jornada. Nenhum histórico foi apagado por parecer semelhante a outro.
- A empresa e seus usuários estão na plataforma. Não há cascata de exclusão entre bancos; suspensão e remoção física são operações diferentes.
- Rotas que recebem identificadores validam o formato UUID antes de consultar o banco.

## Migração, validação e recuperação

A atualização está dividida por banco:

1. Plataforma: `20261114010000_produto_comercial_unico`.
2. Operacional: `20261114020000_modelagem_enxuta`.

Cada migração é transacional. As chaves estrangeiras são recriadas com as mesmas políticas de exclusão após os casts. A conversão não substitui IDs nem descarta registros que não caibam no novo tipo: um UUID ou estado inválido interrompe a transação.

Antes de aplicar, faça backup dos dois bancos com `pg_dump --format=custom`, incluindo o schema e os dados. Os backups locais desta revisão ficam em `.backups/`, ignorado pelo Git. Eles podem conter dados privados e não devem ser publicados.

Valide instalação nova e atualização sobre bancos clonados. Compare contagens e hashes de todas as linhas, descontando apenas os campos removidos de forma deliberada; confira também `prisma migrate diff` nos dois schemas. Teste rollback com UUID inválido, produto externo e checklist personalizado. Execute os testes de integração, isolamento, conversão e navegador antes de atualizar o banco de uso.

`pnpm dev:api` e `pnpm --filter @arcco/api start` executam as migrações dos dois bancos antes de iniciar. Em desenvolvimento, crie migrações adicionais para mudanças futuras; não edite os arquivos históricos já aplicados.

Restaurar uma migração destrutiva exige os backups e o código correspondente à versão anterior. Guardar apenas um SQL inverso não recupera colunas já removidas. Para testar restauração, use bancos novos e restaure os dois arquivos com `pg_restore`; não restaure por cima de uma operação em andamento.

## Resultado aplicado em 14/11/2026

As duas migrações foram aplicadas ao banco local depois da validação em instalações novas e cópias restauradas. As 38 tabelas conservaram contagens e hashes dos dados comerciais; a estrutura aplicada corresponde aos dois schemas Prisma, sem drift.

| Escopo | Antes (bytes) | Depois (bytes) |
| --- | ---: | ---: |
| Plataforma: tabelas e índices | 270.336 | 229.376 |
| Operacional: tabelas e índices | 3.284.992 | 2.301.952 |
| Total | 3.555.328 | 2.531.328 |

A medição das tabelas de aplicação e de seus índices caiu 28,8% (1.024.000 bytes). Parte do ganho físico vem também da reescrita das tabelas durante os casts; a porcentagem desta base pequena não é uma previsão para outras instalações. Os índices passaram de 152 para 135.

Nas 150 colunas de identificadores preservadas, os valores não nulos passaram de 24.716 para 10.688 bytes, mantendo o mesmo conjunto de UUIDs.

Validação: 349 testes da API com banco isolado, 9 testes HTTP com upload/download e permissões, 40 testes de contratos, 7 do web e 26 cenários de navegador. Builds e verificações de tipos passaram.
