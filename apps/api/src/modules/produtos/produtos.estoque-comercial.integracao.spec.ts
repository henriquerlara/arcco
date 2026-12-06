import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import {
  PerfilUsuario,
  PermissaoComercial,
  StatusEstoqueComercial,
  TipoMovimentacaoEstoque,
  publicarResposta,
  resolverPermissoes,
} from '@arcco/contratos';
import { PrismaClient as PlatformClient } from '../../database/generated/platform';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PermissoesService } from '../permissoes/permissoes.service';
import { ProdutosService } from './produtos.service';
const ATIVO = process.env.TESTE_ESTOQUE === '1' || process.env.TESTE_PRODUTO === '1';
const operacional = new PrismaClient();
const platform = new PlatformClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
describe.skipIf(!ATIVO)('estoque no banco', () => {
  const auditoria = new AuditoriaService(platform as never);
  const permissoes = new PermissoesService(platform as never, auditoria);
  const produtos = new ProdutosService(operacional as never, auditoria, permissoes);
  let empresaPrincipalId = '';
  let empresaSecundariaId = '';
  let fornId = '';
  let ids: Record<string, string> = {};
  beforeAll(async () => {
    const comercial = await platform.empresa.create({
      data: {
        nome: `EST08 ${sufixo}`,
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
        nome: `EST08P ${sufixo}`,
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
    const forn = await operacional.fornecedor.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Forn Estoque',
        cnpj: '11222333000181',
        aliquotaSt: 10,
      },
    });
    fornId = forn.id;
    const ok = await operacional.produto.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'OK item',
        descricaoComercial: 'Spot comercial OK',
        nomeFiscal: 'Spot fiscal',
        codigoInterno: `CI-OK-${sufixo}`,
        codigoFornecedor: 'CF-OK',
        ean: '7891000100103',
        precoVenda: 50,
        estoqueAtual: 20,
        estoqueMinimo: 5,
        controlaEstoque: true,
        fornecedorId: fornId,
        ultimoPreco: 10,
        custoMedio: 9,
        ipi: 5,
        margem: 1.6,
      },
    });
    const baixo = await operacional.produto.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Baixo',
        descricaoComercial: 'Baixo comercial',
        precoVenda: 10,
        estoqueAtual: 2,
        estoqueMinimo: 5,
        controlaEstoque: true,
        fornecedorId: fornId,
      },
    });
    const comprar = await operacional.produto.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Negativo',
        descricaoComercial: 'Item a comprar',
        precoVenda: 10,
        estoqueAtual: -3,
        estoqueMinimo: 0,
        controlaEstoque: true,
        fornecedorId: fornId,
        codigoFornecedor: 'CF-NEG',
      },
    });
    const encomenda = await operacional.produto.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Servico',
        descricaoComercial: 'Sob encomenda',
        precoVenda: 100,
        estoqueAtual: 0,
        controlaEstoque: false,
      },
    });
    ids = { ok: ok.id, baixo: baixo.id, comprar: comprar.id, encomenda: encomenda.id };
    await operacional.movimentacaoEstoque.create({
      data: {
        empresaId: empresaPrincipalId,
        produtoId: ok.id,
        tipo: TipoMovimentacaoEstoque.ENTRADA,
        quantidade: 20,
        saldoApos: 20,
        observacao: 'seed',
        usuarioId: null,
      },
    });
  });
  afterAll(async () => {
    for (const empresaId of empresas) {
      await operacional.movimentacaoEstoque.deleteMany({ where: { empresaId } });
      await operacional.produto.deleteMany({ where: { empresaId } });
      await operacional.fornecedor.deleteMany({ where: { empresaId } });
      await platform.empresa.delete({ where: { id: empresaId } }).catch(() => undefined);
    }
    await operacional.$disconnect();
    await platform.$disconnect();
  });
  it('status, cards, busca e filtros', async () => {
    const lista = (await produtos.listarEstoque(empresaPrincipalId, {})) as Array<{
      id: string;
      status: string;
      precoSugerido?: number;
      ultimoPreco?: number;
    }>;
    const porId = Object.fromEntries(lista.map((p) => [p.id, p]));
    expect(porId[ids.ok]!.status).toBe(StatusEstoqueComercial.OK);
    expect(porId[ids.baixo]!.status).toBe(StatusEstoqueComercial.BAIXO);
    expect(porId[ids.comprar]!.status).toBe(StatusEstoqueComercial.A_COMPRAR);
    expect(porId[ids.encomenda]!.status).toBe(StatusEstoqueComercial.BAIXO);
    // 10 * 1.05 * 1.10 * 1.6 = 18.48
    expect(porId[ids.ok]!.precoSugerido).toBe(18.48);
    const resumo = await produtos.resumoEstoque(empresaPrincipalId);
    expect(resumo.produtosCadastrados).toBe(4);
    expect(resumo.abaixoMinimo).toBe(2);
    expect(resumo.aComprar).toBe(1);
    expect(resumo).not.toHaveProperty('sobEncomenda');
    const porEan = await produtos.listarEstoque(empresaPrincipalId, { busca: '7891000100103' });
    expect(porEan.some((p: { id: string }) => p.id === ids.ok)).toBe(true);
    const porFiscal = await produtos.listarEstoque(empresaPrincipalId, { busca: 'Spot fiscal' });
    expect(porFiscal.some((p: { id: string }) => p.id === ids.ok)).toBe(true);
    const porStatus = await produtos.listarEstoque(empresaPrincipalId, {
      status: StatusEstoqueComercial.A_COMPRAR,
    });
    expect(porStatus).toHaveLength(1);
    expect(porStatus[0]!.id).toBe(ids.comprar);
    const porForn = await produtos.listarEstoque(empresaPrincipalId, { fornecedorId: fornId });
    expect(porForn.every((p: { fornecedorId?: string }) => p.fornecedorId === fornId)).toBe(true);
  });
  it('lista de compra atualiza apos entrada e omite sob encomenda', async () => {
    const antes = await produtos.listaCompra(empresaPrincipalId);
    expect(antes).toHaveLength(1);
    expect(antes[0]!.itens[0]!.quantidadeFaltante).toBe(3);
    expect(antes[0]!.itens.some((i) => i.produtoId === ids.encomenda)).toBe(false);
    await produtos.entrada(empresaPrincipalId, ids.comprar, {
      quantidade: 5,
      precoUnitarioCusto: 12,
    });
    const depois = await produtos.listaCompra(empresaPrincipalId);
    expect(depois).toHaveLength(0);
    const atualizado = await operacional.produto.findFirstOrThrow({ where: { id: ids.comprar } });
    expect(atualizado.estoqueAtual).toBe(2);
  });
  it('movimentacoes globais, permissao de custo e PADRAO', async () => {
    const movs = await produtos.listarMovimentacoesEstoque(empresaPrincipalId, {
      tipo: TipoMovimentacaoEstoque.ENTRADA,
    });
    expect(movs.length).toBeGreaterThan(0);
    const listaPadrao = await produtos.listaCompra(empresaSecundariaId);
    expect(Array.isArray(listaPadrao)).toBe(true);
    const movsPadrao = await produtos.listarMovimentacoesEstoque(empresaSecundariaId, {});
    expect(Array.isArray(movsPadrao)).toBe(true);
    const legado = await produtos.listarEstoque(empresaSecundariaId, {});
    expect(Array.isArray(legado)).toBe(true);
    const resumoPadrao = await produtos.resumoEstoque(empresaSecundariaId);
    expect(resumoPadrao).toHaveProperty('zerados');
    expect(resumoPadrao).toHaveProperty('aComprar');
    const ctx = resolverPermissoes({
      perfil: PerfilUsuario.VENDEDOR,
      concedidas: [PermissaoComercial.ABA_NEGOCIOS],
    });
    const linha = (await produtos.listarEstoque(empresaPrincipalId, {}))[0]!;
    const publicado = publicarResposta(ctx, linha);
    expect(publicado).not.toHaveProperty('custoMedio');
    expect(publicado).not.toHaveProperty('ultimoPreco');
    // §10.3 / preço sugerido comercial não exige VER_CUSTOS.
    expect(publicado).toHaveProperty('precoSugerido');
    expect(publicado).toHaveProperty('precoVenda');
    const comCusto = resolverPermissoes({
      perfil: PerfilUsuario.VENDEDOR,
      concedidas: [PermissaoComercial.VER_CUSTOS],
    });
    expect(publicarResposta(comCusto, linha)).toHaveProperty('precoSugerido');
    expect(publicarResposta(comCusto, linha)).toHaveProperty('custoMedio');
  });
});
