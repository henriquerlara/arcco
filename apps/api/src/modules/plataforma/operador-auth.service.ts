import { Injectable } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { carregarEnv } from '../../config/env';
import { Erros } from '../../common/erros/erros';
import { RateLimiterMemoria } from '../../common/utils/rate-limit';

export const COOKIE_OPERADOR = 'arcco_platform';
const COOKIE_PATH = '/api/plataforma';
export type OperadorAutenticado = { email: string };

@Injectable()
export class OperadorAuthService {
  private readonly limiter = new RateLimiterMemoria(8, 5 * 60_000);
  private configuracao() {
    const env = carregarEnv();
    const emails = env.PLATFORM_OPERATOR_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    return { env, emails, secret: env.PLATFORM_OPERATOR_SECRET };
  }
  private chave(secret: string) {
    return createHash('sha256').update(`arcco-plataforma:${secret}`).digest();
  }
  private cookie() {
    const producao = carregarEnv().NODE_ENV === 'production';
    return { path: COOKIE_PATH, httpOnly: true, secure: producao, sameSite: producao ? 'none' as const : 'lax' as const };
  }
  async entrar(emailRaw: string, senha: string, ip: string, resposta: FastifyReply) {
    this.limiter.consumir(ip);
    const { emails, secret } = this.configuracao();
    const email = emailRaw.trim().toLowerCase();
    const igual = timingSafeEqual(createHash('sha256').update(senha).digest(), createHash('sha256').update(secret).digest());
    if (secret.length < 32 || !emails.includes(email) || !igual) throw Erros.credenciaisInvalidas();
    const token = await new SignJWT({ tipo: 'operador-plataforma' })
      .setProtectedHeader({ alg: 'HS256' }).setSubject(email).setIssuer('arcco-plataforma')
      .setAudience('console-plataforma').setIssuedAt().setExpirationTime('4h').sign(this.chave(secret));
    resposta.setCookie(COOKIE_OPERADOR, token, { ...this.cookie(), maxAge: 4 * 3600 });
    this.limiter.reiniciar(ip);
    return { email };
  }
  async autenticar(req: FastifyRequest): Promise<OperadorAutenticado> {
    const token = req.cookies?.[COOKIE_OPERADOR];
    const { emails, secret } = this.configuracao();
    if (!token || secret.length < 32) throw Erros.naoAutenticado();
    try {
      const { payload } = await jwtVerify(token, this.chave(secret), {
        algorithms: ['HS256'], issuer: 'arcco-plataforma', audience: 'console-plataforma',
      });
      if (payload.tipo !== 'operador-plataforma' || !payload.sub || !emails.includes(payload.sub)) throw new Error('Sessão inválida');
      return { email: payload.sub };
    } catch { throw Erros.naoAutenticado(); }
  }
  sair(resposta: FastifyReply) { resposta.clearCookie(COOKIE_OPERADOR, this.cookie()); return { ok: true }; }
}
