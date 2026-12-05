import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { PerfilUsuario, digitosCnpj } from '@arcco/contratos';
import { PrismaClient as PlatformClient } from '../../database/generated/platform';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PermissoesService } from '../permissoes/permissoes.service';
import { FornecedoresService } from './fornecedores.service';
const ATIVO = process.env.TESTE_FORNECEDOR === '1' || process.env.TESTE_PRODUTO === '1';
const operacional = new PrismaClient();
const platform = new PlatformClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
/** CNPJ válido de teste (Receita formula). */
const CNPJ_A = '11222333000181';
const CNPJ_B = '34028316000103';
describe.skipIf(!ATIVO)('no banco', () => {
  const auditoria = new AuditoriaService(platform as never, operacional as never);
  const permissoes = new PermissoesService(platform as never, auditoria);
  const fornecedores = new FornecedoresService(operacional as never, auditoria);
  let empresaPrincipalId = '';
  let outraId = '';
  let empresaSecundariaId = '';
  beforeAll(async () => {
    const comercial = await platform.empresa.create({
      data: {
        nome: `FORN03 ${sufixo}`,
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
        nome: `FORN03B ${sufixo}`,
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
        nome: `FORN03P ${sufixo}`,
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
      await operacional.produto.updateMany({ where: { empresaId }, data: { fornecedorId: null } });
      await operacional.fornecedor.deleteMany({ where: { empresaId } });
      await operacional.produto.deleteMany({ where: { empresaId } });
      await platform.empresa.delete({ where: { id: empresaId } }).catch(() => undefined);
    }
    await operacional.$disconnect();
    await platform.$disconnect();
  });
  it('cria e lê fornecedor com ST%', async () => {
    const criado = await fornecedores.criar(empresaPrincipalId, {
      nome: 'Lumina LTDA',
      nomeCurto: 'Lumina',
      cnpj: CNPJ_A,
      aliquotaSt: 18,
      contatoNome: 'Ana',
      telefone: '11999990000',
      email: 'ana@teste.local',
      observacoes: 'principal',
      ativo: true,
    });
    expect(criado.cnpj).toBe(digitosCnpj(CNPJ_A));
    expect(criado.aliquotaSt).toBe(18);
    const lido = await fornecedores.obter(empresaPrincipalId, criado.id);
    expect(lido.nome).toBe('Lumina LTDA');
    const lista = await fornecedores.listar(empresaPrincipalId, 'Lumina');
    expect(lista.some((item) => item.id === criado.id)).toBe(true);
  });
  it('edita e recusa CNPJ inválido ou duplicado', async () => {
    const base = await fornecedores.criar(empresaPrincipalId, {
      nome: 'Outro',
      cnpj: CNPJ_B,
      aliquotaSt: 0,
      ativo: true,
    });
    await expect(
      fornecedores.criar(empresaPrincipalId, {
        nome: 'Dup',
        cnpj: CNPJ_A,
        aliquotaSt: 1,
        ativo: true,
      }),
    ).rejects.toMatchObject({ codigo: 'CNPJ_DUPLICADO' });
    await expect(
      fornecedores.criar(empresaPrincipalId, {
        nome: 'X',
        cnpj: '11111111111111',
        aliquotaSt: 0,
        ativo: true,
      }),
    ).rejects.toMatchObject({ codigo: 'CNPJ_INVALIDO' });
    const editado = await fornecedores.atualizar(empresaPrincipalId, base.id, {
      nome: 'Outro SA',
      aliquotaSt: 12.5,
    });
    expect(editado.nome).toBe('Outro SA');
    expect(editado.aliquotaSt).toBe(12.5);
  });
  it('exclusão bloqueada com produto vinculado e libera sem vínculo', async () => {
    const forn = await fornecedores.criar(empresaPrincipalId, {
      nome: 'Temp',
      cnpj: '60746948000112',
      aliquotaSt: 4,
      ativo: true,
    });
    const produto = await operacional.produto.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Spot',
        sku: `F3-${sufixo}`,
        precoVenda: 10,
        estoqueAtual: 2,
        codigoFornecedor: 'SKU-FORN',
        fornecedorId: forn.id,
      },
    });
    expect(produto.codigoFornecedor).toBe('SKU-FORN');
    await expect(fornecedores.remover(empresaPrincipalId, forn.id)).rejects.toMatchObject({
      codigo: 'FORNECEDOR_EM_USO',
    });
    const desv = await fornecedores.vincularProduto(empresaPrincipalId, produto.id, null);
    expect(desv.fornecedorId).toBeNull();
    expect(desv.codigoFornecedor).toBe('SKU-FORN');
    expect(desv.precoVenda).toBe(10);
    expect(desv.estoqueAtual).toBe(2);
    await fornecedores.remover(empresaPrincipalId, forn.id);
    await expect(fornecedores.obter(empresaPrincipalId, forn.id)).rejects.toMatchObject({
      codigo: 'FORNECEDOR_NAO_ENCONTRADO',
    });
  });
  it('isola empresas e omite na segunda empresa', async () => {
    const daA = (await fornecedores.listar(empresaPrincipalId))[0]!;
    await expect(fornecedores.obter(outraId, daA.id)).rejects.toMatchObject({
      codigo: 'FORNECEDOR_NAO_ENCONTRADO',
    });
    // Fornecedores são globais: PADRAO lista (pode estar vazio).
    await expect(fornecedores.listar(empresaSecundariaId)).resolves.toEqual([]);
    const daB = await fornecedores.criar(outraId, {
      nome: 'B',
      cnpj: CNPJ_A,
      aliquotaSt: 5,
      ativo: true,
    });
    expect(daB.cnpj).toBe(CNPJ_A);
    expect(
      (await fornecedores.listar(empresaPrincipalId)).every((item) => item.id !== daB.id),
    ).toBe(true);
  });
  it('ST% some sem VER_CUSTOS e vínculo não altera preço', async () => {
    const forn = await fornecedores.criar(empresaPrincipalId, {
      nome: 'Perm',
      cnpj: '00000000000191',
      aliquotaSt: 9,
      ativo: true,
    });
    const vendedor = await platform.usuario.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'v',
        email: `forn.${sufixo}@teste.arcco.local`,
        senhaHash: 'x',
        perfil: PerfilUsuario.VENDEDOR,
        concessoes: { create: { empresaId: empresaPrincipalId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    const oculto = await permissoes.filtrar(
      { id: vendedor.id, empresaId: empresaPrincipalId, perfil: PerfilUsuario.VENDEDOR },
      forn,
    );
    expect(oculto).not.toHaveProperty('aliquotaSt');
    expect(oculto.nome).toBe('Perm');
    const produto = await operacional.produto.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'P',
        sku: `FP-${sufixo}`,
        precoVenda: 55,
        estoqueAtual: 3,
        codigoFornecedor: 'ABC',
      },
    });
    const vinculo = await fornecedores.vincularProduto(empresaPrincipalId, produto.id, forn.id);
    expect(vinculo.fornecedorId).toBe(forn.id);
    expect(vinculo.codigoFornecedor).toBe('ABC');
    expect(vinculo.precoVenda).toBe(55);
  });
});
