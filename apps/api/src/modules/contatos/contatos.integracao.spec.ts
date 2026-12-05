import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { NaturezaPessoa, TipoContato } from '@arcco/contratos';
import { PrismaClient as PlatformClient } from '../../database/generated/platform';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PermissoesService } from '../permissoes/permissoes.service';
import { ContatosService } from './contatos.service';
import type { CamposPersonalizadosService } from '../campos-personalizados/campos-personalizados.service';
const ATIVO = process.env.TESTE_CONTATO === '1' || process.env.TESTE_PRODUTO === '1';
const operacional = new PrismaClient();
const platform = new PlatformClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
const CPF_OK = '52998224725';
const CNPJ_OK = '11222333000181';
describe.skipIf(!ATIVO)('no banco', () => {
  const auditoria = new AuditoriaService(platform as never);
  const permissoes = new PermissoesService(platform as never, auditoria);
  const campos = {
    validarPara: async (_e: string, _ent: unknown, dados: unknown) => dados ?? {},
  } as unknown as CamposPersonalizadosService;
  const contatos = new ContatosService(operacional as never, platform as never, campos, permissoes);
  let empresaPrincipalId = '';
  let outraId = '';
  let empresaSecundariaId = '';
  beforeAll(async () => {
    const comercial = await platform.empresa.create({
      data: {
        nome: `CLI09 ${sufixo}`,
        segmento: 'OUTRO',
        configuracoes: { onboardingConcluido: true },
        modulos: {
          core: true,
          agenda: true,
          clientes: true,
          parceiros: true,
          estoque: true,
          fiscal: true,
          whatsapp: true,
          config_avancada: true,
        },
      },
    });
    const outra = await platform.empresa.create({
      data: {
        nome: `CLI09B ${sufixo}`,
        segmento: 'OUTRO',
        configuracoes: { onboardingConcluido: true },
        modulos: {
          core: true,
          agenda: true,
          clientes: true,
          parceiros: true,
          estoque: true,
          fiscal: true,
          whatsapp: true,
          config_avancada: true,
        },
      },
    });
    const padrao = await platform.empresa.create({
      data: {
        nome: `CLI09P ${sufixo}`,
        segmento: 'OUTRO',
        configuracoes: { onboardingConcluido: true },
        modulos: {
          core: true,
          agenda: true,
          clientes: true,
          parceiros: true,
          estoque: true,
          fiscal: true,
          whatsapp: true,
          config_avancada: true,
        },
      },
    });
    empresas.push(comercial.id, outra.id, padrao.id);
    empresaPrincipalId = comercial.id;
    outraId = outra.id;
    empresaSecundariaId = padrao.id;
  });
  afterAll(async () => {
    for (const empresaId of empresas) {
      await operacional.contato.deleteMany({ where: { empresaId } });
      await platform.empresa.delete({ where: { id: empresaId } }).catch(() => undefined);
    }
    await operacional.$disconnect();
    await platform.$disconnect();
  });
  it('PF e PJ mínimos, busca e filtros', async () => {
    const pf = await contatos.criar(empresaPrincipalId, {
      nome: `Maria ${sufixo}`,
      telefone: '11981001001',
      natureza: NaturezaPessoa.PF,
      cidade: 'Campinas',
      uf: 'SP',
      tipo: TipoContato.OUTRO,
      dadosPersonalizados: {},
    });
    const pj = await contatos.criar(empresaPrincipalId, {
      nome: `Empresa ${sufixo} LTDA`,
      telefone: '11981001002',
      natureza: NaturezaPessoa.PJ,
      nomeFantasia: `Fantasia ${sufixo}`,
      documento: CNPJ_OK,
      cidade: 'Campinas',
      uf: 'SP',
      pessoasEmpresa: [{ nome: 'Contato PJ', cargo: 'Compras' }],
      tipo: TipoContato.EMPRESA,
      dadosPersonalizados: {},
    });
    expect(pf.natureza).toBe('PF');
    expect(pj.documento).toBe(CNPJ_OK);
    const listaPf = await contatos.listar(empresaPrincipalId, {
      pagina: 1,
      porPagina: 20,
      natureza: 'PF',
    });
    expect(listaPf.dados.some((c) => c.id === pf.id)).toBe(true);
    expect(listaPf.dados.every((c) => c.natureza === 'PF')).toBe(true);
    const busca = await contatos.listar(empresaPrincipalId, {
      pagina: 1,
      porPagina: 20,
      busca: `Fantasia ${sufixo}`,
    });
    expect(busca.dados.some((c) => c.id === pj.id)).toBe(true);
    const cidade = await contatos.listar(empresaPrincipalId, {
      pagina: 1,
      porPagina: 20,
      cidade: 'Campinas',
    });
    expect(cidade.dados.length).toBeGreaterThanOrEqual(2);
  });
  it('duplicidade por CPF e isolamento multiempresa', async () => {
    await contatos.criar(empresaPrincipalId, {
      nome: `Doc A ${sufixo}`,
      telefone: '11982002001',
      natureza: NaturezaPessoa.PF,
      documento: CPF_OK,
      tipo: TipoContato.OUTRO,
      dadosPersonalizados: {},
    });
    await expect(
      contatos.criar(empresaPrincipalId, {
        nome: 'Dup',
        telefone: '11982002002',
        natureza: NaturezaPessoa.PF,
        documento: CPF_OK,
        tipo: TipoContato.OUTRO,
        dadosPersonalizados: {},
      }),
    ).rejects.toMatchObject({ codigo: 'CONTATO_DUPLICADO' });
    const outra = await contatos.criar(outraId, {
      nome: `Doc B ${sufixo}`,
      telefone: '11982002001',
      natureza: NaturezaPessoa.PF,
      documento: CPF_OK,
      tipo: TipoContato.OUTRO,
      dadosPersonalizados: {},
    });
    expect(outra.empresaId).toBe(outraId);
    const legado = await contatos.criar(empresaSecundariaId, {
      nome: `Outra empresa ${sufixo}`,
      natureza: NaturezaPessoa.PF,
      telefone: '11983003001',
      tipo: TipoContato.ARQUITETO,
      dadosPersonalizados: {},
    });
    expect(legado.natureza).toBe(NaturezaPessoa.PF);
    expect(legado.tipo).toBe(TipoContato.ARQUITETO);
  });
  it('edita endereço sem alterar obra e rejeita CNPJ inválido', async () => {
    const criado = await contatos.criar(empresaPrincipalId, {
      nome: `Edit ${sufixo}`,
      telefone: '11984004001',
      natureza: NaturezaPessoa.PJ,
      tipo: TipoContato.EMPRESA,
      dadosPersonalizados: {},
    });
    const editado = await contatos.atualizar(empresaPrincipalId, criado.id, {
      cidade: 'Santos',
      uf: 'SP',
      logradouro: 'Rua da Praia',
      numero: '10',
    });
    expect(editado.cidade).toBe('Santos');
    expect(editado.logradouro).toBe('Rua da Praia');
    await expect(
      contatos.atualizar(empresaPrincipalId, criado.id, { documento: '11111111111111' }),
    ).rejects.toMatchObject({ codigo: 'CNPJ_INVALIDO' });
  });
});
