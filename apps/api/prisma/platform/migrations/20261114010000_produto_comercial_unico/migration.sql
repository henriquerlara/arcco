BEGIN;
SET LOCAL lock_timeout = '10s';

-- Alterações de estrutura e conversões são atômicas. Nenhum registro comercial é excluído.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "empresas" WHERE "ramo"::text <> 'CONSTRUCAO') THEN
    RAISE EXCEPTION 'Separe as contas de produtos descontinuados antes de remover o discriminador de produto';
  END IF;
END $$;
UPDATE "empresas" SET "configuracoes" = "configuracoes" - 'personalizacaoComercial'
WHERE "configuracoes" ? 'personalizacaoComercial';

-- Soltar e recriar os mesmos vínculos, com as mesmas políticas de exclusão.
ALTER TABLE "concessoes_permissao" DROP CONSTRAINT "concessoes_permissao_empresaId_fkey";
ALTER TABLE "concessoes_permissao" DROP CONSTRAINT "concessoes_permissao_usuarioId_fkey";
ALTER TABLE "conjuntos_permissao" DROP CONSTRAINT "conjuntos_permissao_empresaId_fkey";
ALTER TABLE "usuarios" DROP CONSTRAINT "usuarios_empresaId_fkey";

-- Índices simples cobertos pelo prefixo de um índice mantido.
DROP INDEX IF EXISTS "conjuntos_permissao_empresaId_idx";

-- A concessão é identificada naturalmente por usuário + chave.
ALTER TABLE "concessoes_permissao" DROP CONSTRAINT "concessoes_permissao_pkey";
DROP INDEX "concessoes_permissao_usuarioId_chave_key";

-- UUID usa 16 bytes; os identificadores e vínculos existentes são preservados.
ALTER TABLE "empresas"
  DROP COLUMN "ramo",
  DROP COLUMN "databaseHost",
  DROP COLUMN "databasePort",
  DROP COLUMN "databaseName",
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "logoArquivoId" TYPE UUID USING "logoArquivoId"::uuid;
ALTER TABLE "usuarios"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid;
ALTER TABLE "conjuntos_permissao"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid;
ALTER TABLE "concessoes_permissao"
  DROP COLUMN "id",
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "usuarioId" TYPE UUID USING "usuarioId"::uuid,
  ALTER COLUMN "conjuntoId" TYPE UUID USING "conjuntoId"::uuid;
ALTER TABLE "logs_auditoria"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "empresaId" TYPE UUID USING "empresaId"::uuid,
  ALTER COLUMN "usuarioId" TYPE UUID USING "usuarioId"::uuid;
DROP TYPE "RamoProduto";
ALTER TABLE "concessoes_permissao" ADD CONSTRAINT "concessoes_permissao_pkey" PRIMARY KEY ("usuarioId", "chave");

-- Restabelecer integridade referencial após a conversão.
ALTER TABLE "concessoes_permissao" ADD CONSTRAINT "concessoes_permissao_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES empresas(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "concessoes_permissao" ADD CONSTRAINT "concessoes_permissao_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "conjuntos_permissao" ADD CONSTRAINT "conjuntos_permissao_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES empresas(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES empresas(id) ON UPDATE CASCADE ON DELETE CASCADE;

COMMIT;
