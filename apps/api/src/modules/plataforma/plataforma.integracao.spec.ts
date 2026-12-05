import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Body, Controller, Get, Module, Patch, Post, Query } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import cookie from '@fastify/cookie';
import { normalizarModulosEmpresa } from '@arcco/contratos';
import { PlatformPrismaService } from '../../database/platform-prisma.service';
import { PrismaService } from '../../database/prisma.service';
import { AuthGuard } from '../../common/guards/auth.guard';
import { PerfilGuard } from '../../common/guards/perfil.guard';
import { JwtService, COOKIE_ACCESS } from '../../common/auth/jwt.service';
import { FiltroExcecaoGlobal } from '../../common/erros/filtro-excecao';
import { ModulosEmpresaGuard, modulosExigidosApi } from '../permissoes/modulos-empresa.guard';
import { PermissoesService } from '../permissoes/permissoes.service';
import { PermissoesController } from '../permissoes/permissoes.controller';
import { PermissaoFinanceiraInterceptor } from '../permissoes/permissoes.interceptor';
import { SenhaService } from '../../common/auth/senha.service';
import { PlataformaController } from './plataforma.controller';
import { PlataformaService } from './plataforma.service';
import { COOKIE_OPERADOR, OperadorAuthService } from './operador-auth.service';
import { OperadorGuard } from './operador.guard';
const env = vi.hoisted(() => ({
  NODE_ENV: 'test',
  FRONTEND_URL: 'http://localhost:5173',
  PLATFORM_OPERATOR_EMAILS: 'operador@arcco.test',
  PLATFORM_OPERATOR_SECRET: 'segredo-isolado-da-plataforma-com-32-caracteres',
  JWT_ACCESS_SECRET: 'jwt-comercial-access-distinto-32car',
  JWT_REFRESH_SECRET: 'jwt-comercial-refresh-distinto-32car',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
}));
vi.mock('../../config/env', () => ({ carregarEnv: () => env }));
const agora = new Date('2026-11-12T12:00:00.000Z');
const empresas: any[] = [
  {
    id: 'a',
    nome: 'Loja A',
    nomeFantasia: null,
    segmento: 'ILUMINACAO',
    telefone: null,
    cidade: null,
    estado: null,
    ativa: true,
    limiteUsuarios: null,
    modulos: normalizarModulosEmpresa(),
    configuracoes: {},
    atualizadoEm: agora,
    criadoEm: agora,
  },
  {
    id: 'b',
    nome: 'Loja B',
    nomeFantasia: null,
    segmento: 'CONCRETO',
    telefone: null,
    cidade: null,
    estado: null,
    ativa: true,
    limiteUsuarios: 5,
    modulos: normalizarModulosEmpresa({ fiscal: true }),
    configuracoes: {},
    atualizadoEm: agora,
    criadoEm: agora,
  },
];
const usuariosTenant: any[] = [
  {
    id: 'prop-a',
    empresaId: 'a',
    nome: 'Dona A',
    email: 'dona.a@loja.test',
    perfil: 'PROPRIETARIO',
    ativo: true,
    deveTrocarSenha: false,
    ultimoAcessoEm: null,
    criadoEm: agora,
    senhaHash: 'x',
    versaoSessao: 0,
  },
];
const logs: Array<Record<string, unknown>> = [];
const concessoes: Array<{
  empresaId: string;
  usuarioId: string;
  chave: string;
}> = [];
const conjuntos = [{ id: 'antigo', empresaId: 'a', nome: 'Fiscal antigo', chaves: ['EMITIR_NF'] }];
const alterar = vi.fn((body: unknown) => body);
const emitir = vi.fn(() => ({ ok: true }));
const plataforma: any = {
  empresa: {
    findUnique: vi.fn(async ({ where }: any) => empresas.find((e) => e.id === where.id) ?? null),
    findFirst: vi.fn(async ({ where }: any) => empresas.find((e) => e.id === where.id) ?? null),
    findMany: vi.fn(async () => empresas),
    create: vi.fn(async ({ data }: any) => {
      const criada = {
        id: `e-${empresas.length + 1}`,
        ativa: true,
        limiteUsuarios: null,
        telefone: null,
        cidade: null,
        estado: null,
        atualizadoEm: agora,
        criadoEm: agora,
        ...data,
      };
      empresas.push(criada);
      return criada;
    }),
    update: vi.fn(async ({ where, data }: any) =>
      Object.assign(
        empresas.find((e) => e.id === where.id)!,
        data,
        { atualizadoEm: agora },
      ),
    ),
  },
  usuario: {
    findUnique: vi.fn(async ({ where }: any) => {
      if (where.email) return usuariosTenant.find((u) => u.email === where.email) ?? null;
      return {
        id: where.id,
        empresaId: where.id.endsWith('-b') ? 'b' : 'a',
        empresa: { ativa: true },
        nome: 'Usuário',
        email: 'tenant@loja.test',
        perfil: where.id.startsWith('dono')
          ? 'PROPRIETARIO'
          : where.id.startsWith('gestor')
            ? 'GESTOR'
            : 'VENDEDOR',
        ativo: true,
        versaoSessao: 0,
      };
    }),
    findFirst: vi.fn(async ({ where }: any) => {
      if (where?.perfil === 'PROPRIETARIO') {
        return (
          usuariosTenant.find(
            (u) =>
              u.empresaId === where.empresaId &&
              u.perfil === 'PROPRIETARIO' &&
              (where.ativo === undefined || u.ativo === where.ativo),
          ) ?? null
        );
      }
      return where.id === 'vend' && where.empresaId === 'a'
        ? { id: 'vend', perfil: 'VENDEDOR' }
        : null;
    }),
    findMany: vi.fn(async ({ where }: any) =>
      usuariosTenant.filter((u) => u.empresaId === where.empresaId),
    ),
    groupBy: vi.fn(async ({ where }: any) => {
      const ids: string[] = where.empresaId.in;
      return ids.flatMap((empresaId) => {
        const doTenant = usuariosTenant.filter((u) => u.empresaId === empresaId);
        const ativos = doTenant.filter((u) => u.ativo).length;
        const inativos = doTenant.length - ativos;
        const out = [];
        if (ativos) out.push({ empresaId, ativo: true, _count: { _all: ativos } });
        if (inativos) out.push({ empresaId, ativo: false, _count: { _all: inativos } });
        return out;
      });
    }),
    create: vi.fn(async ({ data }: any) => {
      const u = {
        id: `u-${usuariosTenant.length + 1}`,
        ativo: true,
        deveTrocarSenha: true,
        ultimoAcessoEm: null,
        criadoEm: agora,
        versaoSessao: 0,
        ...data,
      };
      usuariosTenant.push(u);
      return u;
    }),
    update: vi.fn(async ({ where, data }: any) =>
      Object.assign(usuariosTenant.find((u) => u.id === where.id) ?? { id: where.id }, data),
    ),
    updateMany: vi.fn(async ({ where, data }: any) => {
      for (const u of usuariosTenant.filter((x) => x.empresaId === where.empresaId))
        Object.assign(u, {
          versaoSessao: data.versaoSessao?.increment
            ? u.versaoSessao + data.versaoSessao.increment
            : u.versaoSessao,
        });
      return { count: 1 };
    }),
    count: vi.fn(
      async ({ where }: any) =>
        usuariosTenant.filter(
          (u) =>
            u.empresaId === where.empresaId &&
            (where.ativo === undefined || u.ativo === where.ativo),
        ).length,
    ),
  },
  concessaoPermissao: {
    findMany: vi.fn(async ({ where }: any) =>
      concessoes.filter((c) => c.empresaId === where.empresaId && c.usuarioId === where.usuarioId),
    ),
    deleteMany: vi.fn(async () => undefined),
    create: vi.fn(async ({ data }: any) => data),
  },
  conjuntoPermissao: {
    findMany: vi.fn(async ({ where }: any) =>
      conjuntos.filter((c) => c.empresaId === where.empresaId),
    ),
    findFirst: vi.fn(
      async ({ where }: any) =>
        conjuntos.find((c) => c.id === where.id && c.empresaId === where.empresaId) ?? null,
    ),
    create: vi.fn(async ({ data }: any) => data),
    update: vi.fn(async ({ data }: any) => data),
  },
  logAuditoria: {
    create: vi.fn(async ({ data }: any) => {
      logs.push(data);
      return data;
    }),
  },
  $executeRaw: vi.fn(async () => undefined),
  $transaction: vi.fn(async (fn: any) => fn(plataforma)),
};
const prisma = {
  contato: { findFirst: vi.fn(async () => ({ ehParceiro: false })) },
  categoria: { createMany: vi.fn(async () => ({ count: 0 })) },
  etapaFunil: { createMany: vi.fn(async () => ({ count: 0 })) },
  campoPersonalizado: { createMany: vi.fn(async () => ({ count: 0 })) },
};
/** Sentinelas: nenhum handler de negócio deve executar quando o teto nega a rota. */
@Controller()
class ComercialTesteController {
  @Get('sessao-comercial')
  sessao() {
    return { empresa: { modulos: empresas[0]!.modulos } };
  }
  @Post('pedidos/:id/emitir-nf')
  emitir() {
    return emitir();
  }
  @Get('produtos')
  produtos() {
    return [];
  }
  @Get('fornecedores')
  fornecedores() {
    return [];
  }
  @Get('conversas')
  conversas() {
    return [];
  }
  @Get('contatos')
  contatos(
    @Query()
    q: unknown,
  ) {
    return q;
  }
  @Get('contatos/:id')
  contato() {
    return { nome: 'Marina' };
  }
  @Patch('empresa')
  empresa(
    @Body()
    body: unknown,
  ) {
    return alterar(body);
  }
}
@Module({
  controllers: [PlataformaController, ComercialTesteController, PermissoesController],
  providers: [
    OperadorAuthService,
    OperadorGuard,
    PlataformaService,
    JwtService,
    SenhaService,
    { provide: PlatformPrismaService, useValue: plataforma },
    { provide: PrismaService, useValue: prisma },
    {
      provide: PermissoesService,
      useValue: new PermissoesService(plataforma, { registrarPermissao: vi.fn() } as any),
    },
    { provide: APP_FILTER, useClass: FiltroExcecaoGlobal },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PerfilGuard },
    { provide: APP_GUARD, useClass: ModulosEmpresaGuard },
    { provide: APP_INTERCEPTOR, useClass: PermissaoFinanceiraInterceptor },
  ],
})
class TesteModule {}
describe('HTTP: operador isolado e teto comercial (sem banco externo)', () => {
  let app: NestFastifyApplication;
  let dono: string;
  let gestor: string;
  let vendedor: string;
  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(TesteModule, new FastifyAdapter(), {
      logger: false,
    });
    await app.register(cookie as any);
    app.setGlobalPrefix('api');
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const jwt = app.get(JwtService);
    const token = (sub: string, perfil: string) =>
      jwt.gerarAccessToken({ sub, empresaId: 'a', perfil, versaoSessao: 0 });
    dono = await token('dono', 'PROPRIETARIO');
    gestor = await token('gestor', 'GESTOR');
    vendedor = await token('vend', 'VENDEDOR');
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    empresas.splice(
      0,
      empresas.length,
      {
        id: 'a',
        nome: 'Loja A',
        nomeFantasia: null,
        segmento: 'ILUMINACAO',
        telefone: null,
        cidade: null,
        estado: null,
        ativa: true,
        limiteUsuarios: null,
        modulos: normalizarModulosEmpresa(),
        configuracoes: {},
        atualizadoEm: agora,
        criadoEm: agora,
      },
      {
        id: 'b',
        nome: 'Loja B',
        nomeFantasia: null,
        segmento: 'CONCRETO',
        telefone: null,
        cidade: null,
        estado: null,
        ativa: true,
        limiteUsuarios: 5,
        modulos: normalizarModulosEmpresa({ fiscal: true }),
        configuracoes: {},
        atualizadoEm: agora,
        criadoEm: agora,
      },
    );
    usuariosTenant.splice(0, usuariosTenant.length, {
      id: 'prop-a',
      empresaId: 'a',
      nome: 'Dona A',
      email: 'dona.a@loja.test',
      perfil: 'PROPRIETARIO',
      ativo: true,
      deveTrocarSenha: false,
      ultimoAcessoEm: null,
      criadoEm: agora,
      senhaHash: 'x',
      versaoSessao: 0,
    });
    concessoes.length = 0;
    logs.length = 0;
    env.PLATFORM_OPERATOR_EMAILS = 'operador@arcco.test';
    env.PLATFORM_OPERATOR_SECRET = 'segredo-isolado-da-plataforma-com-32-caracteres';
    vi.clearAllMocks();
  });
  const tenant = (token: string) => ({ authorization: `Bearer ${token}` });
  async function entrar() {
    const res = await app.inject({
      method: 'POST',
      url: '/api/plataforma/entrar',
      payload: { email: 'OPERADOR@ARCCO.TEST', senha: env.PLATFORM_OPERATOR_SECRET },
    });
    expect(res.statusCode).toBe(201);
    const setCookie = String(res.headers['set-cookie']);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Path=/api/plataforma');
    expect(res.json()).toEqual({ email: 'operador@arcco.test' });
    return setCookie.split(';')[0]!;
  }
  it('login comercial, inclusive proprietário, não acessa a plataforma', async () => {
    for (const headers of [
      {},
      tenant(dono),
      { cookie: `${COOKIE_ACCESS}=${dono}` },
      { cookie: `${COOKIE_OPERADOR}=${dono}` },
    ]) {
      expect((await app.inject({ url: '/api/plataforma/empresas', headers })).statusCode).toBe(401);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: '/api/plataforma/empresas/a/modulos',
            headers,
            payload: { modulos: { fiscal: true } },
          })
        ).statusCode,
      ).toBe(401);
    }
    expect(plataforma.empresa.update).not.toHaveBeenCalled();
  });
  it('operador autentica sem usuário de tenant, lista só comerciais e não entra no app comercial', async () => {
    const cookieHeader = await entrar();
    const res = await app.inject({
      url: '/api/plataforma/empresas',
      headers: { cookie: cookieHeader },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().map((e: any) => e.id)).toEqual(['a', 'b']);
    expect(plataforma.usuario.findUnique).not.toHaveBeenCalled();
    expect(
      (await app.inject({ url: '/api/produtos', headers: { cookie: cookieHeader } })).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          url: '/api/produtos',
          headers: tenant(cookieHeader.slice(cookieHeader.indexOf('=') + 1)),
        })
      ).statusCode,
    ).toBe(401);
  });
  it('recusa senha/e-mail incorretos, segredo ausente e sessão revogada pela allowlist', async () => {
    for (const payload of [
      { email: 'operador@arcco.test', senha: 'incorreta' },
      { email: 'dono@loja.test', senha: env.PLATFORM_OPERATOR_SECRET },
    ])
      expect(
        (await app.inject({ method: 'POST', url: '/api/plataforma/entrar', payload })).statusCode,
      ).toBe(401);
    const cookieHeader = await entrar();
    env.PLATFORM_OPERATOR_EMAILS = '';
    expect(
      (await app.inject({ url: '/api/plataforma/sessao', headers: { cookie: cookieHeader } }))
        .statusCode,
    ).toBe(401);
    env.PLATFORM_OPERATOR_EMAILS = 'operador@arcco.test';
    env.PLATFORM_OPERATOR_SECRET = '';
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/plataforma/entrar',
          payload: { email: 'operador@arcco.test', senha: 'qualquer' },
        })
      ).statusCode,
    ).toBe(401);
  });
  it('operador altera só a empresa alvo, preserva core e registra antes/depois com seu e-mail', async () => {
    const cookieHeader = await entrar();
    const antesB = { ...empresas[1]!.modulos };
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/plataforma/empresas/a/modulos',
      headers: { cookie: cookieHeader },
      payload: { modulos: { fiscal: true, estoque: false } },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().modulos).toMatchObject({
      core: true,
      fiscal: true,
      estoque: false,
      agenda: true,
    });
    expect(empresas[1]!.modulos).toEqual(antesB);
    expect(logs).toEqual([
      expect.objectContaining({
        empresaId: 'a',
        tipo: 'ALTERACAO_MODULOS',
        anterior: { modulos: normalizarModulosEmpresa() },
        posterior: {
          modulos: normalizarModulosEmpresa({ fiscal: true, estoque: false }),
          operadorEmail: 'operador@arcco.test',
        },
      }),
    ]);
    expect(JSON.stringify(logs)).not.toContain(env.PLATFORM_OPERATOR_SECRET);
    expect(logs[0]).not.toHaveProperty('usuarioId');
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: '/api/plataforma/empresas/inexistente/modulos',
          headers: { cookie: cookieHeader },
          payload: { modulos: { fiscal: true } },
        })
      ).statusCode,
    ).toBe(404);
  });
  it('rejeita core off, chaves desconhecidas e CSRF', async () => {
    const cookieHeader = await entrar();
    for (const modulos of [{ core: false }, { inventado: true }, { fiscal: 'sim' }]) {
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: '/api/plataforma/empresas/a/modulos',
            headers: { cookie: cookieHeader },
            payload: { modulos },
          })
        ).statusCode,
      ).toBe(422);
    }
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: '/api/plataforma/empresas/a/modulos',
          headers: { cookie: cookieHeader, origin: 'https://terceiro.test' },
          payload: { modulos: { fiscal: true } },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/plataforma/sair',
          headers: { cookie: cookieHeader, 'content-type': 'text/plain' },
          payload: '{}',
        })
      ).statusCode,
    ).toBe(403);
    expect(plataforma.empresa.update).not.toHaveBeenCalled();
  });
  it('fiscal off dá 403 na emissão até para proprietário e concessão antiga não ultrapassa o teto', async () => {
    concessoes.push({ empresaId: 'a', usuarioId: 'vend', chave: 'EMITIR_NF' });
    for (const token of [dono, vendedor])
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/pedidos/ped/emitir-nf',
            headers: tenant(token),
            payload: {},
          })
        ).statusCode,
      ).toBe(403);
    expect(emitir).not.toHaveBeenCalled();
    const cookieHeader = await entrar();
    await app.inject({
      method: 'PATCH',
      url: '/api/plataforma/empresas/a/modulos',
      headers: { cookie: cookieHeader },
      payload: { modulos: { fiscal: true } },
    });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/pedidos/ped/emitir-nf',
          headers: tenant(dono),
          payload: {},
        })
      ).statusCode,
    ).toBe(201);
    expect(emitir).toHaveBeenCalledOnce();
    await app.inject({
      method: 'PATCH',
      url: '/api/plataforma/empresas/a/modulos',
      headers: { cookie: cookieHeader },
      payload: { modulos: { fiscal: false } },
    });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/pedidos/ped/emitir-nf',
          headers: tenant(dono),
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
  });
  it('estoque e WhatsApp off bloqueiam acesso direto, e tenant não altera os módulos', async () => {
    empresas[0]!.modulos = normalizarModulosEmpresa({ estoque: false });
    for (const url of ['/api/produtos', '/api/fornecedores', '/api/conversas'])
      expect((await app.inject({ url, headers: tenant(dono) })).statusCode).toBe(403);
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: '/api/empresa',
          headers: tenant(dono),
          payload: { modulos: { fiscal: true } },
        })
      ).statusCode,
    ).toBe(403);
    expect(alterar).not.toHaveBeenCalled();
  });
  it('interceptor comercial preserva módulos off da sessão e logout só encerra cookie do operador', async () => {
    empresas[0]!.modulos = normalizarModulosEmpresa({ parceiros: false, fiscal: false });
    const sessao = await app.inject({ url: '/api/sessao-comercial', headers: tenant(dono) });
    expect(sessao.statusCode).toBe(200);
    expect(sessao.json().empresa.modulos).toEqual(empresas[0]!.modulos);
    const cookieHeader = await entrar();
    const sair = await app.inject({
      method: 'POST',
      url: '/api/plataforma/sair',
      headers: { cookie: `${cookieHeader}; ${COOKIE_ACCESS}=${dono}` },
      payload: {},
    });
    expect(sair.statusCode).toBe(201);
    expect(String(sair.headers['set-cookie'])).toContain(`${COOKIE_OPERADOR}=`);
    expect(String(sair.headers['set-cookie'])).not.toContain(`${COOKIE_ACCESS}=`);
  });
  it('gestor pode distribuir permissões, mas catálogo, concessões e conjuntos respeitam o teto', async () => {
    for (const token of [dono, gestor]) {
      const res = await app.inject({ url: '/api/permissoes/catalogo', headers: tenant(token) });
      expect(res.statusCode).toBe(200);
      expect(res.json().chaves).not.toContain('EMITIR_NF');
      expect(res.json().grupos.every((g: any) => g.chaves.length > 0)).toBe(true);
      expect(
        (
          await app.inject({
            method: 'PUT',
            url: '/api/permissoes/usuarios/vend',
            headers: tenant(token),
            payload: { chaves: ['EMITIR_NF'] },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/permissoes/conjuntos',
            headers: tenant(token),
            payload: { nome: 'Fiscal', chaves: ['EMITIR_NF'] },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/permissoes/conjuntos/antigo/aplicar',
            headers: tenant(token),
            payload: { usuarioId: '11111111-1111-4111-8111-111111111111' },
          })
        ).statusCode,
      ).toBe(403);
    }
    expect(plataforma.concessaoPermissao.deleteMany).not.toHaveBeenCalled();
    const svc = app.get(PermissoesService);
    await expect(
      svc.assertAdministraPermissoes({ id: 'gestor', empresaId: 'a', perfil: 'GESTOR' }),
    ).resolves.toBeUndefined();
    await expect(
      svc.afirmar({ id: 'dono', empresaId: 'a', perfil: 'PROPRIETARIO' }, 'EMITIR_NF'),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      svc.definir('b', 'vend', ['ABA_NEGOCIOS'], {
        id: 'dono',
        empresaId: 'a',
        perfil: 'PROPRIETARIO',
      }),
    ).rejects.toMatchObject({ codigo: 'USUARIO_NAO_ENCONTRADO' });
    await expect(
      svc.definir(
        'a',
        'vend',
        ['ABA_NEGOCIOS'],
        { id: 'dono', empresaId: 'a', perfil: 'PROPRIETARIO' },
        { conjuntoId: 'de-outra-empresa' },
      ),
    ).rejects.toMatchObject({ codigo: 'CONJUNTO_NAO_ENCONTRADO' });
    await expect(
      svc.atualizarConjunto(
        'a',
        'antigo',
        { nome: 'Novo nome' },
        { id: 'dono', empresaId: 'a', perfil: 'PROPRIETARIO' },
      ),
    ).rejects.toMatchObject({ status: 403 });
  });
  it('sem Clientes, listagem compartilhada limita parceiros e detalhe de cliente dá 403', async () => {
    empresas[0]!.modulos = normalizarModulosEmpresa({ clientes: false, parceiros: true });
    expect((await app.inject({ url: '/api/contatos', headers: tenant(dono) })).json()).toEqual({
      parceiro: 'true',
    });
    expect(
      (await app.inject({ url: '/api/contatos?parceiro=false', headers: tenant(dono) })).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ url: '/api/contatos/cliente', headers: tenant(dono) })).statusCode,
    ).toBe(403);
  });
  it('classifica também portas contextuais e parâmetros sem bloquear condições comerciais básicas', () => {
    expect(modulosExigidosApi('/pedidos/p/nfe/preparar')).toEqual(['fiscal']);
    expect(modulosExigidosApi('/notas-entrada/importar')).toEqual(['fiscal', 'estoque']);
    expect(modulosExigidosApi('/orcamentos/o/enviar')).toEqual(['whatsapp']);
    expect(modulosExigidosApi('/oportunidades', {}, { parceiroId: 'arq' })).toEqual(['parceiros']);
    expect(modulosExigidosApi('/orcamentos/o/itens', { itens: [{ produtoId: 'spot' }] })).toEqual([
      'estoque',
    ]);
    expect(modulosExigidosApi('/orcamentos', { itens: [{ salvarNoCadastro: true }] })).toEqual([
      'estoque',
    ]);
    expect(modulosExigidosApi('/empresa/parametros-comerciais', { cfopPadrao: null })).toEqual([
      'fiscal',
    ]);
    expect(modulosExigidosApi('/pedidos/converter', { modeloPagamento: 'PIX_AVISTA' })).toEqual([]);
  });
  it('operador cria empresa com proprietário, senha temporária e seed operacional', async () => {
    const cookieHeader = await entrar();
    const res = await app.inject({
      method: 'POST',
      url: '/api/plataforma/empresas',
      headers: { cookie: cookieHeader },
      payload: {
        nome: 'Nova Loja',
        segmento: 'ILUMINACAO',
        limiteUsuarios: 3,
        proprietario: { nome: 'Marina', email: 'marina.nova@loja.test' },
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.nome).toBe('Nova Loja');
    expect(body.limiteUsuarios).toBe(3);
    expect(body.senhaTemporariaProprietario).toEqual(expect.any(String));
    expect(body.senhaTemporariaProprietario.length).toBeGreaterThanOrEqual(8);
    expect(prisma.etapaFunil.createMany).toHaveBeenCalled();
    expect(logs.some((l) => l.tipo === 'EMPRESA_CRIADA_PLATAFORMA')).toBe(true);
  });
  it('operador suspende empresa, define limite e redefine senha do proprietário', async () => {
    const cookieHeader = await entrar();
    const suspensa = await app.inject({
      method: 'PATCH',
      url: '/api/plataforma/empresas/a',
      headers: { cookie: cookieHeader },
      payload: { ativa: false, limiteUsuarios: 2 },
    });
    expect(suspensa.statusCode).toBe(200);
    expect(suspensa.json()).toMatchObject({ ativa: false, limiteUsuarios: 2 });
    expect(plataforma.usuario.updateMany).toHaveBeenCalled();
    const reset = await app.inject({
      method: 'POST',
      url: '/api/plataforma/empresas/a/redefinir-senha-proprietario',
      headers: { cookie: cookieHeader },
      payload: {},
    });
    expect(reset.statusCode).toBe(201);
    expect(reset.json()).toMatchObject({
      email: 'dona.a@loja.test',
      senhaTemporaria: expect.any(String),
    });
    expect(logs.some((l) => l.tipo === 'RESET_SENHA_PROPRIETARIO_PLATAFORMA')).toBe(true);
  });
});
