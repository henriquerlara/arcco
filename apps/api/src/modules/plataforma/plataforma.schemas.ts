import { z } from 'zod';
import {
  MODULOS_EMPRESA,
  SegmentoEmpresa,
} from '@arcco/contratos';

const chaveModulo = z.enum(
  MODULOS_EMPRESA as [typeof MODULOS_EMPRESA[number], ...typeof MODULOS_EMPRESA],
);

export const alterarModulosSchema = z
  .object({
    modulos: z
      .record(chaveModulo, z.boolean())
      .refine((v) => v.core !== false, 'O núcleo comercial está sempre ligado'),
  })
  .strict();

export const criarEmpresaPlataformaSchema = z
  .object({
    nome: z.string().trim().min(2).max(160),
    nomeFantasia: z.string().trim().min(1).max(160).optional().nullable(),
    segmento: z.nativeEnum(SegmentoEmpresa),
    telefone: z.string().trim().min(8).max(30).optional().nullable(),
    cidade: z.string().trim().min(2).max(80).optional().nullable(),
    estado: z.string().trim().length(2).optional().nullable(),
    limiteUsuarios: z.number().int().min(1).max(10_000).optional().nullable(),
    modulos: z.record(chaveModulo, z.boolean()).optional(),
    proprietario: z.object({
      nome: z.string().trim().min(2).max(120),
      email: z.string().email().max(180),
      senhaTemporaria: z.string().min(8).max(128).optional(),
    }),
  })
  .strict();

export const atualizarEmpresaPlataformaSchema = z
  .object({
    ativa: z.boolean().optional(),
    limiteUsuarios: z.number().int().min(1).max(10_000).nullable().optional(),
  })
  .strict()
  .refine(
    (v) => v.ativa !== undefined || v.limiteUsuarios !== undefined,
    'Informe ao menos um campo para atualizar',
  );

export type CriarEmpresaPlataformaInput = z.infer<typeof criarEmpresaPlataformaSchema>;
export type AtualizarEmpresaPlataformaInput = z.infer<typeof atualizarEmpresaPlataformaSchema>;
