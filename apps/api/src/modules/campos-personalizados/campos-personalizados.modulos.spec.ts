import { describe, expect, it, vi } from 'vitest';
import { CamposPersonalizadosService } from './campos-personalizados.service';

describe('campos obrigatórios e teto da empresa', () => {
  it.each([false, true])(
    'configurações avançadas %s: só exige campos personalizados quando disponíveis',
    async (ativo) => {
      const prisma = {
        campoPersonalizado: {
          findMany: vi.fn(async () => [
            {
              chave: 'prazo',
              rotulo: 'Prazo desejado',
              tipo: 'TEXTO',
              ativo: true,
              obrigatorio: true,
              opcoes: [],
            },
          ]),
        },
      };
      const platform = {
        empresa: { findUnique: vi.fn(async () => ({ modulos: { config_avancada: ativo } })) },
      };
      const servico = new CamposPersonalizadosService(prisma as never, platform as never);
      if (ativo) {
        await expect(servico.validarPara('a', 'CONTATO', {})).rejects.toMatchObject({
          codigo: 'CAMPOS_PERSONALIZADOS_INVALIDOS',
        });
        await expect(servico.validarPara('a', 'CONTATO', { prazo: 'Dezembro' })).resolves.toEqual({
          prazo: 'Dezembro',
        });
      } else {
        await expect(servico.validarPara('a', 'CONTATO', {})).resolves.toEqual({});
        expect(prisma.campoPersonalizado.findMany).not.toHaveBeenCalled();
      }
    },
  );
});
