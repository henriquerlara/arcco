import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { PerfilUsuario, PermissaoComercial, TipoAuditoria } from '@arcco/contratos';
import { PrismaClient as PlatformClient } from '../../database/generated/platform';
import { AuditoriaService } from './auditoria.service';
import { FornecedoresService } from '../fornecedores/fornecedores.service';
import { PermissoesService } from '../permissoes/permissoes.service';
/**
 * Banco local. TESTE_AUDIT=1 (mesma flag da 27a) exercita consulta + ST + isolamentoência.
 */
const ATIVO = process.env.TESTE_AUDIT === '1';
const operacional = new PrismaClient();
const platform = new PlatformClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
const CNPJ = '11222333000181';
describe.skipIf(!ATIVO)('no banco', () => {
  const auditoria = new AuditoriaService(platform as never, operacional as never);
  const permissoes = new PermissoesService(platform as never, auditoria);
  const fornecedores = new FornecedoresService(operacional as never, auditoria);
  let empresaPrincipalId = '';
  let outraId = '';
  let adminId = '';
  let gestorId = '';
  let fornecedorId = '';
  afterAll(async () => {
    for (const empresaId of empresas) {
      await operacional.logAuditoria.deleteMany({ where: { empresaId } });
      await operacional.fornecedor.deleteMany({ where: { empresaId } });
      await platform.logAuditoria.deleteMany({ where: { empresaId } });
      await platform.concessaoPermissao.deleteMany({ where: { empresaId } });
      await platform.usuario.deleteMany({ where: { empresaId } });
      await platform.empresa.delete({ where: { id: empresaId } }).catch(() => undefined);
    }
    await operacional.$disconnect();
    await platform.$disconnect();
  });
  it('prepara empresas', async () => {
    const comercial = await platform.empresa.create({
      data: {
        nome: `AUD27b ${sufixo}`,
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
        nome: `AUD27bB ${sufixo}`,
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
    empresas.push(comercial.id, outra.id);
    empresaPrincipalId = comercial.id;
    outraId = outra.id;
    const admin = await platform.usuario.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Admin 27b',
        email: `teste27b.admin.${sufixo}@teste.arcco.local`,
        senhaHash: 'nao-e-segredo',
        perfil: PerfilUsuario.PROPRIETARIO,
        concessoes: { create: { empresaId: empresaPrincipalId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    const gestor = await platform.usuario.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Gestor 27b',
        email: `teste27b.gestor.${sufixo}@teste.arcco.local`,
        senhaHash: 'nao-e-segredo',
        perfil: PerfilUsuario.GESTOR,
        concessoes: { create: { empresaId: empresaPrincipalId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    adminId = admin.id;
    gestorId = gestor.id;
    const forn = await fornecedores.criar(empresaPrincipalId, {
      nome: 'ST Fornecedor',
      cnpj: CNPJ,
      aliquotaSt: 10,
    });
    fornecedorId = forn.id;
  });
  it('alteração de ST% grava log na mesma transação', async () => {
    await fornecedores.atualizar(empresaPrincipalId, fornecedorId, { aliquotaSt: 18 }, adminId);
    const logs = await operacional.logAuditoria.findMany({
      where: { empresaId: empresaPrincipalId, tipo: TipoAuditoria.ALTERACAO_ST_FORNECEDOR },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      usuarioId: adminId,
      entidade: 'fornecedor',
      entidadeId: fornecedorId,
    });
    expect(logs[0].anterior).toMatchObject({ aliquotaSt: 10 });
    expect(logs[0].posterior).toMatchObject({ aliquotaSt: 18 });
    // Mesmo ST% não gera segunda linha.
    await fornecedores.atualizar(empresaPrincipalId, fornecedorId, { aliquotaSt: 18 }, adminId);
    expect(
      await operacional.logAuditoria.count({
        where: { empresaId: empresaPrincipalId, tipo: TipoAuditoria.ALTERACAO_ST_FORNECEDOR },
      }),
    ).toBe(1);
  });
  it('falha do log de ST desfaz a alteração', async () => {
    const original = auditoria.registrar.bind(auditoria);
    auditoria.registrar = async () => {
      throw Object.assign(new Error('falha audit st'), { codigo: 'AUDITORIA_TESTE' });
    };
    await expect(
      fornecedores.atualizar(empresaPrincipalId, fornecedorId, { aliquotaSt: 22 }, adminId),
    ).rejects.toThrow(/falha audit st/);
    auditoria.registrar = original;
    const forn = await operacional.fornecedor.findFirst({ where: { id: fornecedorId } });
    expect(Number(forn?.aliquotaSt)).toBe(18);
    expect(
      await operacional.logAuditoria.count({
        where: { empresaId: empresaPrincipalId, tipo: TipoAuditoria.ALTERACAO_ST_FORNECEDOR },
      }),
    ).toBe(1);
  });
  it('consulta mescla, filtra, isola empresa e bloqueia gestor', async () => {
    await permissoes.conceder(
      empresaPrincipalId,
      gestorId,
      [PermissaoComercial.VER_CUSTOS],
      adminId,
    );
    const lista = await auditoria.listar(
      empresaPrincipalId,
      { id: adminId, perfil: PerfilUsuario.PROPRIETARIO },
      { pagina: 1, porPagina: 50 },
    );
    const tipos = lista.dados.map((d) => d.tipo);
    expect(tipos).toContain(TipoAuditoria.ALTERACAO_ST_FORNECEDOR);
    expect(tipos).toContain(TipoAuditoria.ALTERACAO_PERMISSAO);
    const soSt = await auditoria.listar(
      empresaPrincipalId,
      { id: adminId, perfil: PerfilUsuario.PROPRIETARIO },
      { pagina: 1, porPagina: 20, tipo: TipoAuditoria.ALTERACAO_ST_FORNECEDOR },
    );
    expect(soSt.dados.every((d) => d.tipo === TipoAuditoria.ALTERACAO_ST_FORNECEDOR)).toBe(true);
    const soUsuario = await auditoria.listar(
      empresaPrincipalId,
      { id: adminId, perfil: PerfilUsuario.PROPRIETARIO },
      { pagina: 1, porPagina: 20, usuarioId: adminId },
    );
    expect(soUsuario.dados.every((d) => d.usuarioId === adminId)).toBe(true);
    await expect(
      auditoria.listar(
        empresaPrincipalId,
        { id: gestorId, perfil: PerfilUsuario.GESTOR },
        { pagina: 1, porPagina: 20 },
      ),
    ).rejects.toMatchObject({ codigo: 'SEM_PERMISSAO' });
    const outra = await auditoria.listar(
      outraId,
      { id: adminId, perfil: PerfilUsuario.PROPRIETARIO },
      { pagina: 1, porPagina: 20 },
    );
    expect(outra.dados).toHaveLength(0);
    expect(outra.dados.every((d) => d.empresaId === outraId)).toBe(true);
  });
  it('detalhe e histórico preservados após desativar usuário', async () => {
    const st = await operacional.logAuditoria.findFirst({
      where: { empresaId: empresaPrincipalId, tipo: TipoAuditoria.ALTERACAO_ST_FORNECEDOR },
    });
    expect(st).toBeTruthy();
    const detalhe = await auditoria.obter(
      empresaPrincipalId,
      { id: adminId, perfil: PerfilUsuario.PROPRIETARIO },
      st!.id,
    );
    expect(detalhe.entidadeId).toBe(fornecedorId);
    expect(JSON.stringify(detalhe)).not.toContain('nao-e-segredo');
    await platform.usuario.update({
      where: { id: adminId },
      data: { ativo: false },
    });
    const lista = await auditoria.listar(
      empresaPrincipalId,
      { id: adminId, perfil: PerfilUsuario.PROPRIETARIO },
      { pagina: 1, porPagina: 50, usuarioId: adminId },
    );
    expect(lista.dados.length).toBeGreaterThan(0);
    expect(lista.dados[0].usuarioNome).toBe('Admin 27b');
  });
});
