-- Cliente e parceiro podem coexistir; ehCliente controla a lista de Clientes.
ALTER TABLE "contatos" ADD COLUMN "ehCliente" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX "contatos_empresaId_ehCliente_idx" ON "contatos"("empresaId", "ehCliente");
