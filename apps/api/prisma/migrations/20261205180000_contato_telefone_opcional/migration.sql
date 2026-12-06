-- Telefone do cliente deixa de ser obrigatório (vários sem telefone por empresa).
ALTER TABLE "contatos" ALTER COLUMN "telefone" DROP NOT NULL;
ALTER TABLE "contatos" ALTER COLUMN "telefoneNormalizado" DROP NOT NULL;
