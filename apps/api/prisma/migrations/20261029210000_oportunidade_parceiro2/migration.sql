-- ECOL-11+: até 2 parceiros no negócio, cada um com RT própria.
ALTER TABLE "oportunidades" ADD COLUMN IF NOT EXISTS "parceiro2Id" TEXT;
ALTER TABLE "oportunidades" ADD COLUMN IF NOT EXISTS "rtNegocio2" DECIMAL(7,4);

CREATE INDEX IF NOT EXISTS "oportunidades_parceiro2Id_idx" ON "oportunidades"("parceiro2Id");

DO $$ BEGIN
  ALTER TABLE "oportunidades"
    ADD CONSTRAINT "oportunidades_parceiro2Id_fkey"
    FOREIGN KEY ("parceiro2Id") REFERENCES "contatos"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Comissão: um pedido pode ter uma linha por parceiro.
ALTER TABLE "comissoes_pedido" DROP CONSTRAINT IF EXISTS "comissoes_pedido_pedidoId_key";

DO $$ BEGIN
  ALTER TABLE "comissoes_pedido"
    ADD CONSTRAINT "comissoes_pedido_pedidoId_parceiroId_key"
    UNIQUE ("pedidoId", "parceiroId");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
