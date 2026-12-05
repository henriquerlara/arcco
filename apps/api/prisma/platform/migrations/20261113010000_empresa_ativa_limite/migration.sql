-- AlterTable
ALTER TABLE "empresas" ADD COLUMN "ativa" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "empresas" ADD COLUMN "limiteUsuarios" INTEGER;
