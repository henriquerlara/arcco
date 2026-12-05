import { describe, expect, it } from 'vitest';
import { configuracoesEmpresaPadrao } from '@arcco/contratos';
import { EmpresasService } from './empresas.service';
import type { PlatformPrismaService } from '../../database/platform-prisma.service';
interface EmpresaFake {
  id: string;
  configuracoes: Record<string, unknown>;
}
function prismaFake(empresas: EmpresaFake[]): PlatformPrismaService {
  return {
    empresa: {
      findUnique: async ({
        where,
      }: {
        where: {
          id: string;
        };
      }) => empresas.find((empresa) => empresa.id === where.id) ?? null,
      update: async ({
        where,
        data,
      }: {
        where: {
          id: string;
        };
        data: {
          configuracoes: Record<string, unknown>;
        };
      }) => {
        const empresa = empresas.find((item) => item.id === where.id);
        if (!empresa) throw new Error('empresa ausente');
        empresa.configuracoes = data.configuracoes;
        return empresa;
      },
    },
  } as unknown as PlatformPrismaService;
}
describe('EmpresasService configurações', () => {
  it('grava onboarding sem afetar outra empresa e preserva o isolamento entre empresas', async () => {
    const base = configuracoesEmpresaPadrao();
    const empresas: EmpresaFake[] = [
      {
        id: 'empresa-a',
        configuracoes: { ...base },
      },
      {
        id: 'empresa-b',
        configuracoes: { ...base },
      },
    ];
    const servico = new EmpresasService(
      prismaFake(empresas),
      {} as never,
      { registrar: async () => undefined } as never,
    );
    await servico.atualizarOnboarding('empresa-a', {
      onboardingConcluido: true,
      chatbot: { nome: 'Não deve ligar a outra empresa' },
    });
    expect(empresas[0]?.configuracoes.onboardingConcluido).toBe(true);
    expect(empresas[1]?.configuracoes.onboardingConcluido).toBe(false);
    const lida = await servico.obterConfiguracoes('empresa-a');
    expect(lida.onboardingConcluido).toBe(true);
    const outra = await servico.obterConfiguracoes('empresa-b');
    expect(outra.onboardingConcluido).toBe(false);
  });
});
