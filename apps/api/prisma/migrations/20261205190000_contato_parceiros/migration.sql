-- Vínculos N:N entre cliente e parceiros (ambos Contato).
CREATE TABLE "contato_parceiros" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "clienteId" UUID NOT NULL,
    "parceiroId" UUID NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contato_parceiros_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "contato_parceiros_clienteId_parceiroId_key" ON "contato_parceiros"("clienteId", "parceiroId");
CREATE INDEX "contato_parceiros_empresaId_parceiroId_idx" ON "contato_parceiros"("empresaId", "parceiroId");
CREATE INDEX "contato_parceiros_clienteId_idx" ON "contato_parceiros"("clienteId");

ALTER TABLE "contato_parceiros" ADD CONSTRAINT "contato_parceiros_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "contatos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "contato_parceiros" ADD CONSTRAINT "contato_parceiros_parceiroId_fkey" FOREIGN KEY ("parceiroId") REFERENCES "contatos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
