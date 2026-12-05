import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import cookie from '@fastify/cookie';
import { normalizarModulosEmpresa } from '@arcco/contratos';
import { PlatformPrismaService } from '../../database/platform-prisma.service';
import { PrismaService } from '../../database/prisma.service';
import { AuthGuard } from '../../common/guards/auth.guard';
import { JwtService, COOKIE_ACCESS, COOKIE_REFRESH } from '../../common/auth/jwt.service';
import { SenhaService } from '../../common/auth/senha.service';
import { FiltroExcecaoGlobal } from '../../common/erros/filtro-excecao';
import { PermissoesService } from '../permissoes/permissoes.service';
import { AutenticacaoService } from './autenticacao.service';
import { AutenticacaoController } from './autenticacao.controller';
vi.mock('../../config/env', () => ({
  carregarEnv: () => ({
    JWT_ACCESS_SECRET: 'access-comercial-teste-32-caracteres',
    JWT_REFRESH_SECRET: 'refresh-comercial-teste-32-caracteres',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
  }),
  ehProducao: () => false,
}));
const empresa = {
  id: 'empresa',
  nome: 'Loja demo',
  nomeFantasia: null,
  ativa: true,
  segmento: 'ILUMINACAO',
  configuracoes: { onboardingConcluido: true },
  modulos: normalizarModulosEmpresa(),
};
const usuario = {
  id: 'usuario',
  empresaId: 'empresa',
  nome: 'Proprietário',
  email: 'proprietario@demo.test',
  perfil: 'PROPRIETARIO',
  senhaHash: 'hash-de-teste',
  ativo: true,
  versaoSessao: 0,
  deveTrocarSenha: false,
  ultimoAcessoEm: null,
  empresa,
};
const platform = {
  usuario: { findUnique: vi.fn(async () => usuario), update: vi.fn(async () => usuario) },
  empresa: { findUniqueOrThrow: vi.fn(async () => empresa) },
};
@Controller('empresa')
class OperacaoComercialTeste {
  @Get()
  obter() {
    return { ok: true };
  }
}
@Module({
  controllers: [AutenticacaoController, OperacaoComercialTeste],
  providers: [
    AutenticacaoService,
    JwtService,
    { provide: PlatformPrismaService, useValue: platform },
    { provide: PrismaService, useValue: {} },
    {
      provide: SenhaService,
      useValue: {
        verificar: vi.fn(async (_hash: string, senha: string) => senha === 'senha-correta'),
      },
    },
    {
      provide: PermissoesService,
      useValue: { chavesDaSessao: vi.fn(async () => ['ABA_NEGOCIOS']) },
    },
    { provide: APP_FILTER, useClass: FiltroExcecaoGlobal },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
class TesteModule {}
describe('autenticação respeita a suspensão da empresa', () => {
  let app: NestFastifyApplication;
  let access: string;
  let refresh: string;
  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(TesteModule, new FastifyAdapter(), {
      logger: false,
    });
    await app.register(cookie as any);
    app.setGlobalPrefix('api');
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const conteudo = {
      sub: usuario.id,
      empresaId: empresa.id,
      perfil: usuario.perfil,
      versaoSessao: 0,
    };
    access = await app.get(JwtService).gerarAccessToken(conteudo);
    refresh = await app.get(JwtService).gerarRefreshToken(conteudo);
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    empresa.ativa = true;
    vi.clearAllMocks();
  });
  it('login comercial mantém sessão, módulos e produto padrão', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/autenticacao/entrar',
      payload: { email: usuario.email, senha: 'senha-correta' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      usuario: { id: usuario.id },
      empresa: { modulos: empresa.modulos },
    });
    expect(res.json().usuario).not.toHaveProperty('senhaHash');
    expect(String(res.headers['set-cookie'])).toContain(`${COOKIE_ACCESS}=`);
    expect(String(res.headers['set-cookie'])).toContain(`${COOKIE_REFRESH}=`);
  });
  it('recusa login de empresa suspensa antes de emitir sessão', async () => {
    empresa.ativa = false;
    const res = await app.inject({
      method: 'POST',
      url: '/api/autenticacao/entrar',
      payload: { email: usuario.email, senha: 'senha-correta' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().erro).toMatchObject({
      codigo: 'SEM_PERMISSAO',
      mensagem: expect.stringContaining('suspensa'),
    });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(platform.usuario.update).not.toHaveBeenCalled();
  });
  it('senha incorreta continua retornando credenciais inválidas', async () => {
    empresa.ativa = false;
    const res = await app.inject({
      method: 'POST',
      url: '/api/autenticacao/entrar',
      payload: { email: usuario.email, senha: 'incorreta' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().erro.codigo).toBe('CREDENCIAIS_INVALIDAS');
  });
  it('refresh válido de empresa suspensa não reabre sessão', async () => {
    empresa.ativa = false;
    const res = await app.inject({
      method: 'POST',
      url: '/api/autenticacao/renovar',
      headers: { cookie: `${COOKIE_REFRESH}=${refresh}` },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().erro.codigo).toBe('NAO_AUTENTICADO');
    expect(res.headers['set-cookie']).toBeUndefined();
  });
  it('access token antigo é recusado tanto em /eu quanto nas operações comerciais', async () => {
    empresa.ativa = false;
    for (const url of ['/api/autenticacao/eu', '/api/empresa']) {
      const res = await app.inject({ url, headers: { cookie: `${COOKIE_ACCESS}=${access}` } });
      expect(res.statusCode).toBe(401);
      expect(res.json().erro.codigo).toBe('NAO_AUTENTICADO');
    }
  });
  it('rota de sessão também rejeita o tenant suspenso sem depender do guard HTTP', async () => {
    empresa.ativa = false;
    await expect(app.get(AutenticacaoService).eu(usuario as never)).rejects.toMatchObject({
      codigo: 'NAO_AUTENTICADO',
    });
  });
  it('refresh e access comerciais continuam funcionando', async () => {
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/autenticacao/renovar',
          headers: { cookie: `${COOKIE_REFRESH}=${refresh}` },
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await app.inject({
          url: '/api/autenticacao/eu',
          headers: { cookie: `${COOKIE_ACCESS}=${access}` },
        })
      ).json().empresa.id,
    ).toBe(empresa.id);
    expect(
      (await app.inject({ url: '/api/empresa', headers: { authorization: `Bearer ${access}` } }))
        .statusCode,
    ).toBe(200);
  });
  it('endpoints do produto removido não existem, com ou sem token comercial', async () => {
    for (const url of [
      '/api/produto-removido',
      '/api/produto-removido/inicio',
      '/api/produto-removido/registros',
    ]) {
      expect((await app.inject({ url })).statusCode).toBe(404);
      expect(
        (await app.inject({ url, headers: { authorization: `Bearer ${access}` } })).statusCode,
      ).toBe(404);
    }
  });
});
