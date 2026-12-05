ALTER TABLE "empresas" ADD COLUMN "modulos" JSONB NOT NULL DEFAULT '{}';

-- Preserva as capacidades comerciais existentes; novas empresas usam os defaults normalizados.
UPDATE "empresas"
SET "modulos" = '{"core":true,"agenda":true,"clientes":true,"parceiros":true,"estoque":true,"fiscal":true,"whatsapp":false,"config_avancada":true}'::jsonb
WHERE "ramo" = 'CONSTRUCAO';
