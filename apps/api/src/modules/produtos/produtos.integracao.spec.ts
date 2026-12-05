import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { MotivoAjusteEstoque, PerfilUsuario, PermissaoComercial } from '@arcco/contratos';
import { PrismaClient as PlatformClient } from '../../database/generated/platform';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PermissoesService } from '../permissoes/permissoes.service';
import { ProdutosService } from './produtos.service';
/** Banco local. Usa apenas empresas descartáveis, inclusive para conferir isolamento do catálogo preexistente. */
const ATIVO = process.env.TESTE_PRODUTO === '1';
const operacional = new PrismaClient();
const platform = new PlatformClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
const SEED = [
  { sku: 'SPOT-01', precoVenda: 89.9, estoqueAtual: 40 },
  { sku: 'FITA-5M', precoVenda: 149, estoqueAtual: 3 },
  { sku: 'PERF-AL', precoVenda: 62.5, estoqueAtual: 25 },
];
describe.skipIf(!ATIVO)('no banco', { timeout: 30000 }, () => {
  const auditoria = new AuditoriaService(platform as never);
  const permissoes = new PermissoesService(platform as never, auditoria);
  const produtos = new ProdutosService(operacional as never, auditoria, permissoes);
  let empresaBaseId = '';
  let empresaPrincipalId = '';
  let empresaSecundariaId = '';
  let usuarioId = '';
  afterAll(async () => {
    for (const empresaId of empresas) {
      await operacional.movimentacaoEstoque.deleteMany({ where: { empresaId } });
      await operacional.produto.deleteMany({ where: { empresaId } });
      await platform.empresa.delete({ where: { id: empresaId } }).catch(() => undefined);
    }
    await operacional.$disconnect();
    await platform.$disconnect();
  }, 120000);
  beforeAll(async () => {
    const base = await platform.empresa.create({
      data: {
        nome: `Base preexistente ${sufixo}`,
        segmento: 'OUTRO',
      },
    });
    empresas.push(base.id);
    empresaBaseId = base.id;
    for (const item of SEED) {
      const produto = await operacional.produto.create({
        data: { ...item, empresaId: base.id, nome: item.sku, codigoInterno: null },
      });
      await operacional.movimentacaoEstoque.create({
        data: {
          empresaId: base.id,
          produtoId: produto.id,
          tipo: 'ENTRADA',
          quantidade: item.estoqueAtual,
          saldoApos: item.estoqueAtual,
        },
      });
    }
  });
  it('cria produto com código interno sem mexer em produtos preexistentes de outra empresa', async () => {
    const antes = await operacional.produto.findFirstOrThrow({
      where: { empresaId: empresaBaseId, sku: 'SPOT-01' },
    });
    const comercial = await platform.empresa.create({
      data: {
        nome: `PROD04 ${sufixo}`,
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
        nome: `PAD04 ${sufixo}`,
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
    empresas.push(comercial.id, padrao.id);
    empresaPrincipalId = comercial.id;
    empresaSecundariaId = padrao.id;
    const usuario = await platform.usuario.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'ator',
        email: `teste04a.${sufixo}@teste.arcco.local`,
        senhaHash: 'nao-e-segredo-de-login',
        perfil: PerfilUsuario.VENDEDOR,
        concessoes: { create: { empresaId: empresaPrincipalId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    usuarioId = usuario.id;
    const criado = await produtos.criar(
      empresaPrincipalId,
      {
        nome: `Luminaria ${sufixo}`,
        precoVenda: 20,
        nomeFiscal: 'Luminaria fiscal',
        saldoInicial: 2,
      },
      usuarioId,
    );
    expect(criado.codigoInterno).toBe('CI-000001');
    expect(criado.nomeFiscal).toBe('Luminaria fiscal');
    expect(criado.estoqueAtual).toBe(2);
    expect(criado.custoMedio).toBeNull();
    const depois = await operacional.produto.findFirstOrThrow({ where: { id: antes.id } });
    expect(depois.estoqueAtual).toBe(antes.estoqueAtual);
    expect(depois.precoVenda).toBe(antes.precoVenda);
  });
  it('gera códigos vazios sem renomear e sem alterar saldo, inclusive negativo', async () => {
    const semMovimento = await operacional.produto.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Sem movimento',
        precoVenda: 8,
        estoqueAtual: 0,
        criadoEm: new Date('2026-01-01T00:00:01.000Z'),
      },
    });
    const comMovimento = await operacional.produto.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Com movimento',
        precoVenda: 9,
        estoqueAtual: 5,
        criadoEm: new Date('2026-01-01T00:00:02.000Z'),
      },
    });
    await operacional.movimentacaoEstoque.create({
      data: {
        empresaId: empresaPrincipalId,
        produtoId: comMovimento.id,
        tipo: 'ENTRADA',
        quantidade: 5,
        saldoApos: 5,
      },
    });
    const negativo = await operacional.produto.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Negativo',
        precoVenda: 4,
        estoqueAtual: -2,
        criadoEm: new Date('2026-01-01T00:00:03.000Z'),
      },
    });
    expect(await produtos.garantirCodigosInternos(empresaPrincipalId)).toBe(3);
    expect(await produtos.garantirCodigosInternos(empresaPrincipalId)).toBe(0);
    const linhas = await operacional.produto.findMany({
      where: { id: { in: [semMovimento.id, comMovimento.id, negativo.id] } },
      orderBy: { criadoEm: 'asc' },
    });
    expect(linhas.map((item) => item.codigoInterno)).toEqual([
      'CI-000002',
      'CI-000003',
      'CI-000004',
    ]);
    expect(linhas.map((item) => item.estoqueAtual)).toEqual([0, 5, -2]);
    expect(linhas.map((item) => item.precoVenda)).toEqual([8, 9, 4]);
    expect(
      await operacional.movimentacaoEstoque.count({ where: { produtoId: comMovimento.id } }),
    ).toBe(1);
    await expect(
      produtos.atualizar(
        empresaPrincipalId,
        semMovimento.id,
        { codigoInterno: 'CI-999999', nome: 'Sem movimento' },
        usuarioId,
      ),
    ).rejects.toMatchObject({ codigo: 'CODIGO_INTERNO_IMUTAVEL' });
    const intacto = await operacional.produto.findFirstOrThrow({ where: { id: semMovimento.id } });
    expect(intacto.codigoInterno).toBe('CI-000002');
    expect(intacto.estoqueAtual).toBe(0);
  });
  it('todas as empresas usam código e estrutura de estoque com isolamento', async () => {
    const outro = await produtos.criar(empresaSecundariaId, {
      nome: `Legado ${sufixo}`,
      precoVenda: 15,
      saldoInicial: 1,
    });
    expect(outro).toHaveProperty('codigoInterno');
    expect(outro).toHaveProperty('nomeFiscal');
    expect(outro).toHaveProperty('custoMedio');
    expect(outro.estoqueAtual).toBe(1);
    expect(outro.precoVenda).toBe(15);
    expect(await produtos.garantirCodigosInternos(empresaSecundariaId)).toBe(0);
    const gravado = await operacional.produto.findFirstOrThrow({ where: { id: outro.id } });
    expect(gravado.codigoInterno).toBe('CI-000001');
    const segunda = await produtos.criar(empresaPrincipalId, {
      nome: `Outra ${sufixo}`,
      precoVenda: 3,
    });
    expect(segunda.codigoInterno).toBe('CI-000005');
    const daPadrao = await operacional.produto.findMany({
      where: { empresaId: empresaSecundariaId, codigoInterno: 'CI-000001' },
    });
    expect(daPadrao).toHaveLength(1);
  });
  it('esconde custo, IPI e margem de quem não tem a permissão', async () => {
    const produto = await operacional.produto.findFirstOrThrow({
      where: { empresaId: empresaPrincipalId, codigoInterno: 'CI-000001' },
    });
    await operacional.produto.update({
      where: { id: produto.id },
      data: { custoMedio: 7, ultimoPreco: 6, ipi: 1, margem: 20 },
    });
    const bruto = await produtos.obter(empresaPrincipalId, produto.id);
    const semPermissao = await permissoes.filtrar(
      { id: usuarioId, empresaId: empresaPrincipalId, perfil: PerfilUsuario.VENDEDOR },
      bruto,
    );
    expect(semPermissao).not.toHaveProperty('custoMedio');
    expect(semPermissao).not.toHaveProperty('ultimoPreco');
    expect(semPermissao).not.toHaveProperty('ipi');
    expect(semPermissao).not.toHaveProperty('margem');
    expect(semPermissao.precoVenda).toBe(20);
    expect(semPermissao.codigoInterno).toBe('CI-000001');
    await permissoes.conceder(
      empresaPrincipalId,
      usuarioId,
      [PermissaoComercial.VER_CUSTOS],
      usuarioId,
    );
    const comPermissao = await permissoes.filtrar(
      { id: usuarioId, empresaId: empresaPrincipalId, perfil: PerfilUsuario.VENDEDOR },
      await produtos.obter(empresaPrincipalId, produto.id),
    );
    expect(comPermissao.custoMedio).toBe(7);
    expect(comPermissao.precoVenda).toBe(20);
    const saldo = await operacional.produto.findFirstOrThrow({ where: { id: produto.id } });
    expect(saldo.estoqueAtual).toBe(2);
  });
  it('entrada e ajuste continuam só no saldo', async () => {
    const produto = await operacional.produto.findFirstOrThrow({
      where: { empresaId: empresaPrincipalId, codigoInterno: 'CI-000001' },
    });
    const movimentosAntes = await operacional.movimentacaoEstoque.count({
      where: { produtoId: produto.id },
    });
    const atualizado = await produtos.entrada(
      empresaPrincipalId,
      produto.id,
      { quantidade: 1 },
      usuarioId,
    );
    expect(atualizado.estoqueAtual).toBe(3);
    expect(atualizado.custoMedio).toBe(7);
    const ajustado = await produtos.ajuste(
      empresaPrincipalId,
      produto.id,
      {
        saldoContado: 3,
        saldoAnteriorEsperado: 3,
        motivo: MotivoAjusteEstoque.INVENTARIO,
        observacao: 'conferencia',
      },
      { id: usuarioId, perfil: PerfilUsuario.PROPRIETARIO },
    );
    expect(ajustado.estoqueAtual).toBe(3);
    expect(await operacional.movimentacaoEstoque.count({ where: { produtoId: produto.id } })).toBe(
      movimentosAntes + 1,
    );
    const spot = await operacional.produto.findFirstOrThrow({
      where: { empresaId: empresaBaseId, sku: 'SPOT-01' },
    });
    expect(spot.estoqueAtual).toBe(40);
    expect(spot.precoVenda).toBe(89.9);
  });
});
