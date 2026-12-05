BEGIN;
SET LOCAL lock_timeout = '10s';

-- Alterações de estrutura e conversões são atômicas. Nenhum registro comercial é excluído.
-- Os metadados removidos do checklist são reconstruídos pelo tipo na API.
-- Se uma instalação tiver metadados fora do catálogo, interromper em vez de perder customização.
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM "checklist_itens_pedido" c
    JOIN (VALUES
      ('PAGAMENTO_RECEBIDO','Pagamento recebido',false,0),
      ('ITENS_COMPRADOS','Itens faltantes comprados',false,1),
      ('MATERIAL_SEPARADO','Material separado',false,2),
      ('NF_EMITIDA','Nota fiscal emitida',true,3),
      ('ENTREGUE','Entregue',false,4),
      ('COMISSAO_PAGA','Comissão do parceiro paga',true,5)
    ) AS m(tipo,rotulo,automatico,ordem) ON c.tipo::text=m.tipo
    WHERE c.rotulo IS DISTINCT FROM m.rotulo OR c.automatico IS DISTINCT FROM m.automatico OR c.ordem IS DISTINCT FROM m.ordem
  ) THEN
    RAISE EXCEPTION 'Checklist com metadados personalizados: reconcilie antes de remover as colunas derivadas';
  END IF;
END $$;

-- Soltar e recriar os mesmos vínculos, com as mesmas políticas de exclusão.
ALTER TABLE "atividades" DROP CONSTRAINT "atividades_contatoId_fkey";
ALTER TABLE "atividades" DROP CONSTRAINT "atividades_obraId_fkey";
ALTER TABLE "atividades" DROP CONSTRAINT "atividades_oportunidadeId_fkey";
ALTER TABLE "atividades" DROP CONSTRAINT "atividades_pedidoId_fkey";
ALTER TABLE "checklist_itens_pedido" DROP CONSTRAINT "checklist_itens_pedido_pedidoId_fkey";
ALTER TABLE "comissoes_pedido" DROP CONSTRAINT "comissoes_pedido_pedidoId_fkey";
ALTER TABLE "contatos_obras" DROP CONSTRAINT "contatos_obras_contatoId_fkey";
ALTER TABLE "contatos_obras" DROP CONSTRAINT "contatos_obras_obraId_fkey";
ALTER TABLE "conversas" DROP CONSTRAINT "conversas_conexaoId_fkey";
ALTER TABLE "conversas" DROP CONSTRAINT "conversas_contatoId_fkey";
ALTER TABLE "eventos_nota_fiscal" DROP CONSTRAINT "eventos_nota_fiscal_notaFiscalId_fkey";
ALTER TABLE "eventos_oportunidade" DROP CONSTRAINT "eventos_oportunidade_oportunidadeId_fkey";
ALTER TABLE "historico_fase_pedido" DROP CONSTRAINT "historico_fase_pedido_pedidoId_fkey";
ALTER TABLE "historicos_etapa_oportunidade" DROP CONSTRAINT "historicos_etapa_oportunidade_oportunidadeId_fkey";
ALTER TABLE "itens_compra_pedido" DROP CONSTRAINT "itens_compra_pedido_pedidoId_fkey";
ALTER TABLE "itens_nota_entrada" DROP CONSTRAINT "itens_nota_entrada_notaEntradaId_fkey";
ALTER TABLE "itens_nota_entrada" DROP CONSTRAINT "itens_nota_entrada_produtoId_fkey";
ALTER TABLE "itens_nota_fiscal" DROP CONSTRAINT "itens_nota_fiscal_itemPedidoId_fkey";
ALTER TABLE "itens_nota_fiscal" DROP CONSTRAINT "itens_nota_fiscal_notaFiscalId_fkey";
ALTER TABLE "itens_orcamento" DROP CONSTRAINT "itens_orcamento_orcamentoId_fkey";
ALTER TABLE "itens_orcamento" DROP CONSTRAINT "itens_orcamento_produtoId_fkey";
ALTER TABLE "itens_pedido" DROP CONSTRAINT "itens_pedido_pedidoId_fkey";
ALTER TABLE "itens_pedido" DROP CONSTRAINT "itens_pedido_produtoId_fkey";
ALTER TABLE "itens_separacao_pedido" DROP CONSTRAINT "itens_separacao_pedido_pedidoId_fkey";
ALTER TABLE "mensagens" DROP CONSTRAINT "mensagens_conversaId_fkey";
ALTER TABLE "movimentacoes_estoque" DROP CONSTRAINT "movimentacoes_estoque_produtoId_fkey";
ALTER TABLE "notas_entrada" DROP CONSTRAINT "notas_entrada_fornecedorId_fkey";
ALTER TABLE "notas_fiscais" DROP CONSTRAINT "notas_fiscais_oportunidadeId_fkey";
ALTER TABLE "notas_fiscais" DROP CONSTRAINT "notas_fiscais_orcamentoId_fkey";
ALTER TABLE "notas_fiscais" DROP CONSTRAINT "notas_fiscais_pedidoId_fkey";
ALTER TABLE "oportunidades" DROP CONSTRAINT "oportunidades_categoriaId_fkey";
ALTER TABLE "oportunidades" DROP CONSTRAINT "oportunidades_contatoId_fkey";
ALTER TABLE "oportunidades" DROP CONSTRAINT "oportunidades_etapaId_fkey";
ALTER TABLE "oportunidades" DROP CONSTRAINT "oportunidades_obraId_fkey";
ALTER TABLE "oportunidades" DROP CONSTRAINT "oportunidades_parceiro2Id_fkey";
ALTER TABLE "oportunidades" DROP CONSTRAINT "oportunidades_parceiroId_fkey";
ALTER TABLE "orcamentos" DROP CONSTRAINT "orcamentos_oportunidadeId_fkey";
ALTER TABLE "orcamentos" DROP CONSTRAINT "orcamentos_orcamentoOrigemId_fkey";
ALTER TABLE "pagamentos_pedido" DROP CONSTRAINT "pagamentos_pedido_pedidoId_fkey";
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_oportunidadeId_fkey";
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_orcamentoId_fkey";
ALTER TABLE "produtos" DROP CONSTRAINT "produtos_fornecedorId_fkey";

-- Índices simples cobertos pelo prefixo de um índice mantido.
DROP INDEX IF EXISTS "contatos_empresaId_idx";
DROP INDEX IF EXISTS "obras_empresaId_idx";
DROP INDEX IF EXISTS "contatos_obras_empresaId_idx";
DROP INDEX IF EXISTS "etapas_funil_empresaId_idx";
DROP INDEX IF EXISTS "oportunidades_empresaId_idx";
DROP INDEX IF EXISTS "atividades_empresaId_idx";
DROP INDEX IF EXISTS "conversas_empresaId_idx";
DROP INDEX IF EXISTS "arquivos_empresaId_idx";
DROP INDEX IF EXISTS "campos_personalizados_empresaId_entidade_idx";
DROP INDEX IF EXISTS "produtos_empresaId_idx";
DROP INDEX IF EXISTS "orcamentos_empresaId_idx";
DROP INDEX IF EXISTS "pedidos_empresaId_idx";
DROP INDEX IF EXISTS "comissoes_pedido_pedidoId_idx";
DROP INDEX IF EXISTS "checklist_itens_pedido_pedidoId_idx";
DROP INDEX IF EXISTS "notas_fiscais_empresaId_idx";

-- A restrição antiga de uma comissão por pedido impedia o segundo parceiro.
ALTER TABLE "comissoes_pedido" DROP CONSTRAINT IF EXISTS "comissoes_pedido_pedidoId_key";
DROP INDEX IF EXISTS "comissoes_pedido_pedidoId_key";
CREATE TYPE "StatusNotaEntrada" AS ENUM ('PENDENTE', 'CONFERIDA');
CREATE TYPE "TipoEventoNotaFiscal" AS ENUM ('CCE', 'EMAIL');
CREATE TYPE "StatusEventoNotaFiscal" AS ENUM ('AUTORIZADO', 'REJEITADO', 'AGENDADO', 'ERRO');
CREATE TYPE "PeriodoDiaAtividade" AS ENUM ('MANHA', 'TARDE');
CREATE TYPE "ConclusaoEntrega" AS ENUM ('PARCIAL', 'FINAL');

-- UUID usa 16 bytes; os identificadores e vínculos existentes são preservados.
ALTER TABLE "contatos"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "responsavelId" TYPE UUID USING "responsavelId"::uuid;
ALTER TABLE "obras"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid;
ALTER TABLE "contatos_obras"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "contatoId" TYPE UUID USING "contatoId"::uuid,
  ALTER COLUMN "obraId" TYPE UUID USING "obraId"::uuid;
ALTER TABLE "categorias"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid;
ALTER TABLE "etapas_funil"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid;
ALTER TABLE "oportunidades"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "contatoId" TYPE UUID USING "contatoId"::uuid,
  ALTER COLUMN "obraId" TYPE UUID USING "obraId"::uuid,
  ALTER COLUMN "categoriaId" TYPE UUID USING "categoriaId"::uuid,
  ALTER COLUMN "etapaId" TYPE UUID USING "etapaId"::uuid,
  ALTER COLUMN "responsavelId" TYPE UUID USING "responsavelId"::uuid,
  ALTER COLUMN "parceiroId" TYPE UUID USING "parceiroId"::uuid,
  ALTER COLUMN "parceiro2Id" TYPE UUID USING "parceiro2Id"::uuid;
ALTER TABLE "historicos_etapa_oportunidade"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "oportunidadeId" TYPE UUID USING "oportunidadeId"::uuid,
  ALTER COLUMN "etapaId" TYPE UUID USING "etapaId"::uuid,
  ALTER COLUMN "etapaAnteriorId" TYPE UUID USING "etapaAnteriorId"::uuid,
  ALTER COLUMN "usuarioId" TYPE UUID USING "usuarioId"::uuid;
ALTER TABLE "eventos_oportunidade"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "oportunidadeId" TYPE UUID USING "oportunidadeId"::uuid,
  ALTER COLUMN "usuarioId" TYPE UUID USING "usuarioId"::uuid;
ALTER TABLE "atividades"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "oportunidadeId" TYPE UUID USING "oportunidadeId"::uuid,
  ALTER COLUMN "contatoId" TYPE UUID USING "contatoId"::uuid,
  ALTER COLUMN "obraId" TYPE UUID USING "obraId"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid,
  ALTER COLUMN "responsavelId" TYPE UUID USING "responsavelId"::uuid,
  ALTER COLUMN "concluidaPorId" TYPE UUID USING "concluidaPorId"::uuid,
  ALTER COLUMN "periodoDia" TYPE "PeriodoDiaAtividade" USING "periodoDia"::"PeriodoDiaAtividade",
  ALTER COLUMN "conclusaoEntrega" TYPE "ConclusaoEntrega" USING "conclusaoEntrega"::"ConclusaoEntrega";
ALTER TABLE "conexoes_whatsapp"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid;
ALTER TABLE "conversas"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "conexaoId" TYPE UUID USING "conexaoId"::uuid,
  ALTER COLUMN "contatoId" TYPE UUID USING "contatoId"::uuid,
  ALTER COLUMN "atendenteId" TYPE UUID USING "atendenteId"::uuid,
  ALTER COLUMN "oportunidadeId" TYPE UUID USING "oportunidadeId"::uuid;
ALTER TABLE "mensagens"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "conversaId" TYPE UUID USING "conversaId"::uuid,
  ALTER COLUMN "autorUsuarioId" TYPE UUID USING "autorUsuarioId"::uuid,
  ALTER COLUMN "arquivoId" TYPE UUID USING "arquivoId"::uuid;
ALTER TABLE "arquivos"
  DROP COLUMN "nomeArmazenamento",
  DROP COLUMN "url",
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "enviadoPorId" TYPE UUID USING "enviadoPorId"::uuid;
ALTER TABLE "campos_personalizados"
  DROP COLUMN "usarNoChatbot",
  DROP COLUMN "textoPergunta",
  DROP COLUMN "mostrarNoResumo",
  DROP COLUMN "permitirFiltro",
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid;
ALTER TABLE "fornecedores"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid;
ALTER TABLE "notas_entrada"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "fornecedorId" TYPE UUID USING "fornecedorId"::uuid,
  ALTER COLUMN "arquivoXmlId" TYPE UUID USING "arquivoXmlId"::uuid,
  ALTER COLUMN "criadoPorId" TYPE UUID USING "criadoPorId"::uuid,
  ALTER COLUMN "status" DROP DEFAULT,
  ALTER COLUMN "status" TYPE "StatusNotaEntrada" USING "status"::"StatusNotaEntrada",
  ALTER COLUMN "status" SET DEFAULT 'CONFERIDA';
ALTER TABLE "itens_nota_entrada"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "notaEntradaId" TYPE UUID USING "notaEntradaId"::uuid,
  ALTER COLUMN "produtoId" TYPE UUID USING "produtoId"::uuid;
ALTER TABLE "produtos"
  DROP COLUMN "fatorConversao",
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "fornecedorId" TYPE UUID USING "fornecedorId"::uuid;
ALTER TABLE "orcamentos"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "oportunidadeId" TYPE UUID USING "oportunidadeId"::uuid,
  ALTER COLUMN "arquivoId" TYPE UUID USING "arquivoId"::uuid,
  ALTER COLUMN "criadoPorId" TYPE UUID USING "criadoPorId"::uuid,
  ALTER COLUMN "orcamentoOrigemId" TYPE UUID USING "orcamentoOrigemId"::uuid;
ALTER TABLE "pedidos"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "oportunidadeId" TYPE UUID USING "oportunidadeId"::uuid,
  ALTER COLUMN "orcamentoId" TYPE UUID USING "orcamentoId"::uuid,
  ALTER COLUMN "criadoPorId" TYPE UUID USING "criadoPorId"::uuid,
  ALTER COLUMN "canceladoPorId" TYPE UUID USING "canceladoPorId"::uuid;
ALTER TABLE "itens_pedido"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid,
  ALTER COLUMN "produtoId" TYPE UUID USING "produtoId"::uuid;
ALTER TABLE "historico_fase_pedido"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid,
  ALTER COLUMN "usuarioId" TYPE UUID USING "usuarioId"::uuid;
ALTER TABLE "pagamentos_pedido"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid;
ALTER TABLE "comissoes_pedido"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid,
  ALTER COLUMN "parceiroId" TYPE UUID USING "parceiroId"::uuid;
ALTER TABLE "checklist_itens_pedido"
  DROP COLUMN "rotulo",
  DROP COLUMN "automatico",
  DROP COLUMN "ordem",
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid,
  ALTER COLUMN "usuarioId" TYPE UUID USING "usuarioId"::uuid;
ALTER TABLE "itens_separacao_pedido"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid,
  ALTER COLUMN "produtoId" TYPE UUID USING "produtoId"::uuid;
ALTER TABLE "itens_compra_pedido"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid,
  ALTER COLUMN "produtoId" TYPE UUID USING "produtoId"::uuid;
ALTER TABLE "itens_orcamento"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "orcamentoId" TYPE UUID USING "orcamentoId"::uuid,
  ALTER COLUMN "produtoId" TYPE UUID USING "produtoId"::uuid;
ALTER TABLE "movimentacoes_estoque"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "produtoId" TYPE UUID USING "produtoId"::uuid,
  ALTER COLUMN "orcamentoId" TYPE UUID USING "orcamentoId"::uuid,
  ALTER COLUMN "oportunidadeId" TYPE UUID USING "oportunidadeId"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid,
  ALTER COLUMN "usuarioId" TYPE UUID USING "usuarioId"::uuid;
ALTER TABLE "notas_fiscais"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "orcamentoId" TYPE UUID USING "orcamentoId"::uuid,
  ALTER COLUMN "oportunidadeId" TYPE UUID USING "oportunidadeId"::uuid,
  ALTER COLUMN "pedidoId" TYPE UUID USING "pedidoId"::uuid,
  ALTER COLUMN "arquivoXmlId" TYPE UUID USING "arquivoXmlId"::uuid,
  ALTER COLUMN "arquivoPdfId" TYPE UUID USING "arquivoPdfId"::uuid,
  ALTER COLUMN "criadoPorId" TYPE UUID USING "criadoPorId"::uuid;
ALTER TABLE "eventos_nota_fiscal"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "notaFiscalId" TYPE UUID USING "notaFiscalId"::uuid,
  ALTER COLUMN "criadoPorId" TYPE UUID USING "criadoPorId"::uuid,
  ALTER COLUMN "tipo" TYPE "TipoEventoNotaFiscal" USING "tipo"::"TipoEventoNotaFiscal",
  ALTER COLUMN "status" TYPE "StatusEventoNotaFiscal" USING "status"::"StatusEventoNotaFiscal";
ALTER TABLE "itens_nota_fiscal"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "notaFiscalId" TYPE UUID USING "notaFiscalId"::uuid,
  ALTER COLUMN "itemPedidoId" TYPE UUID USING "itemPedidoId"::uuid,
  ALTER COLUMN "produtoId" TYPE UUID USING "produtoId"::uuid;
ALTER TABLE "logs_auditoria"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "usuarioId" TYPE UUID USING "usuarioId"::uuid;

-- Restabelecer integridade referencial após a conversão.
ALTER TABLE "atividades" ADD CONSTRAINT "atividades_contatoId_fkey" FOREIGN KEY ("contatoId") REFERENCES contatos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "atividades" ADD CONSTRAINT "atividades_obraId_fkey" FOREIGN KEY ("obraId") REFERENCES obras(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "atividades" ADD CONSTRAINT "atividades_oportunidadeId_fkey" FOREIGN KEY ("oportunidadeId") REFERENCES oportunidades(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "atividades" ADD CONSTRAINT "atividades_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES pedidos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "checklist_itens_pedido" ADD CONSTRAINT "checklist_itens_pedido_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES pedidos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "comissoes_pedido" ADD CONSTRAINT "comissoes_pedido_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES pedidos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "contatos_obras" ADD CONSTRAINT "contatos_obras_contatoId_fkey" FOREIGN KEY ("contatoId") REFERENCES contatos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "contatos_obras" ADD CONSTRAINT "contatos_obras_obraId_fkey" FOREIGN KEY ("obraId") REFERENCES obras(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_conexaoId_fkey" FOREIGN KEY ("conexaoId") REFERENCES conexoes_whatsapp(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_contatoId_fkey" FOREIGN KEY ("contatoId") REFERENCES contatos(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "eventos_nota_fiscal" ADD CONSTRAINT "eventos_nota_fiscal_notaFiscalId_fkey" FOREIGN KEY ("notaFiscalId") REFERENCES notas_fiscais(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "eventos_oportunidade" ADD CONSTRAINT "eventos_oportunidade_oportunidadeId_fkey" FOREIGN KEY ("oportunidadeId") REFERENCES oportunidades(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "historico_fase_pedido" ADD CONSTRAINT "historico_fase_pedido_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES pedidos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "historicos_etapa_oportunidade" ADD CONSTRAINT "historicos_etapa_oportunidade_oportunidadeId_fkey" FOREIGN KEY ("oportunidadeId") REFERENCES oportunidades(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "itens_compra_pedido" ADD CONSTRAINT "itens_compra_pedido_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES pedidos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "itens_nota_entrada" ADD CONSTRAINT "itens_nota_entrada_notaEntradaId_fkey" FOREIGN KEY ("notaEntradaId") REFERENCES notas_entrada(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "itens_nota_entrada" ADD CONSTRAINT "itens_nota_entrada_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES produtos(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "itens_nota_fiscal" ADD CONSTRAINT "itens_nota_fiscal_itemPedidoId_fkey" FOREIGN KEY ("itemPedidoId") REFERENCES itens_pedido(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "itens_nota_fiscal" ADD CONSTRAINT "itens_nota_fiscal_notaFiscalId_fkey" FOREIGN KEY ("notaFiscalId") REFERENCES notas_fiscais(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "itens_orcamento" ADD CONSTRAINT "itens_orcamento_orcamentoId_fkey" FOREIGN KEY ("orcamentoId") REFERENCES orcamentos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "itens_orcamento" ADD CONSTRAINT "itens_orcamento_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES produtos(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "itens_pedido" ADD CONSTRAINT "itens_pedido_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES pedidos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "itens_pedido" ADD CONSTRAINT "itens_pedido_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES produtos(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "itens_separacao_pedido" ADD CONSTRAINT "itens_separacao_pedido_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES pedidos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES conversas(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES produtos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "notas_entrada" ADD CONSTRAINT "notas_entrada_fornecedorId_fkey" FOREIGN KEY ("fornecedorId") REFERENCES fornecedores(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "notas_fiscais" ADD CONSTRAINT "notas_fiscais_oportunidadeId_fkey" FOREIGN KEY ("oportunidadeId") REFERENCES oportunidades(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "notas_fiscais" ADD CONSTRAINT "notas_fiscais_orcamentoId_fkey" FOREIGN KEY ("orcamentoId") REFERENCES orcamentos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "notas_fiscais" ADD CONSTRAINT "notas_fiscais_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES pedidos(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES categorias(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_contatoId_fkey" FOREIGN KEY ("contatoId") REFERENCES contatos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_etapaId_fkey" FOREIGN KEY ("etapaId") REFERENCES etapas_funil(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_obraId_fkey" FOREIGN KEY ("obraId") REFERENCES obras(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_parceiro2Id_fkey" FOREIGN KEY ("parceiro2Id") REFERENCES contatos(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_parceiroId_fkey" FOREIGN KEY ("parceiroId") REFERENCES contatos(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_oportunidadeId_fkey" FOREIGN KEY ("oportunidadeId") REFERENCES oportunidades(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_orcamentoOrigemId_fkey" FOREIGN KEY ("orcamentoOrigemId") REFERENCES orcamentos(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "pagamentos_pedido" ADD CONSTRAINT "pagamentos_pedido_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES pedidos(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_oportunidadeId_fkey" FOREIGN KEY ("oportunidadeId") REFERENCES oportunidades(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_orcamentoId_fkey" FOREIGN KEY ("orcamentoId") REFERENCES orcamentos(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_fornecedorId_fkey" FOREIGN KEY ("fornecedorId") REFERENCES fornecedores(id) ON UPDATE CASCADE ON DELETE SET NULL;

COMMIT;
