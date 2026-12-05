BEGIN;
SET LOCAL lock_timeout = '10s';

-- Fase, nota e comissão já têm registro próprio. O checklist guarda só o pago.
DELETE FROM "checklist_itens_pedido"
WHERE "tipo"::text <> 'PAGAMENTO_RECEBIDO';

CREATE TYPE "TipoChecklistPedido_new" AS ENUM ('PAGAMENTO_RECEBIDO');
ALTER TABLE "checklist_itens_pedido"
  ALTER COLUMN "tipo" TYPE "TipoChecklistPedido_new"
  USING ("tipo"::text::"TipoChecklistPedido_new");
DROP TYPE "TipoChecklistPedido";
ALTER TYPE "TipoChecklistPedido_new" RENAME TO "TipoChecklistPedido";

COMMIT;
