BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE "produto_fornecedores" (
  "id" UUID NOT NULL,
  "empresaId" UUID NOT NULL,
  "produtoId" UUID NOT NULL,
  "fornecedorId" UUID NOT NULL,
  "codigoFornecedor" TEXT,
  "principal" BOOLEAN NOT NULL DEFAULT false,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "produto_fornecedores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "produto_fornecedores_produtoId_fornecedorId_key"
  ON "produto_fornecedores"("produtoId", "fornecedorId");
CREATE INDEX "produto_fornecedores_empresaId_fornecedorId_idx"
  ON "produto_fornecedores"("empresaId", "fornecedorId");
CREATE INDEX "produto_fornecedores_produtoId_principal_idx"
  ON "produto_fornecedores"("produtoId", "principal");

ALTER TABLE "produto_fornecedores"
  ADD CONSTRAINT "produto_fornecedores_produtoId_fkey"
  FOREIGN KEY ("produtoId") REFERENCES "produtos"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "produto_fornecedores"
  ADD CONSTRAINT "produto_fornecedores_fornecedorId_fkey"
  FOREIGN KEY ("fornecedorId") REFERENCES "fornecedores"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Migra o vínculo único existente como principal.
INSERT INTO "produto_fornecedores" (
  "id", "empresaId", "produtoId", "fornecedorId", "codigoFornecedor", "principal", "criadoEm", "atualizadoEm"
)
SELECT
  gen_random_uuid(),
  p."empresaId",
  p."id",
  p."fornecedorId",
  p."codigoFornecedor",
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "produtos" p
WHERE p."fornecedorId" IS NOT NULL;

COMMIT;
