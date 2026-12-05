import { CanActivate, createParamDecorator, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { carregarEnv } from '../../config/env';
import { Erros } from '../../common/erros/erros';
import { OperadorAuthService, type OperadorAutenticado } from './operador-auth.service';

const CHAVE_PUBLICO = 'operador_publico';
export const OperadorPublico = () => SetMetadata(CHAVE_PUBLICO, true);
type RequisicaoOperador = FastifyRequest & { operador?: OperadorAutenticado };
export const OperadorAtual = createParamDecorator((_data: unknown, ctx: ExecutionContext) =>
  ctx.switchToHttp().getRequest<RequisicaoOperador>().operador,
);

@Injectable()
export class OperadorGuard implements CanActivate {
  constructor(private readonly auth: OperadorAuthService, private readonly reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<RequisicaoOperador>();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      // Cookies cross-site em produção exigem conferir a origem das mutações (CSRF).
      const env = carregarEnv();
      const permitidas = new Set([env.FRONTEND_URL.replace(/\/$/, '')]);
      if (env.NODE_ENV !== 'production') {
        for (const host of ['localhost', '127.0.0.1']) for (const porta of ['5173', '5174', '5175']) permitidas.add(`http://${host}:${porta}`);
      }
      if (req.headers.origin && !permitidas.has(req.headers.origin)) throw Erros.semPermissao('Origem não autorizada');
      if (!req.headers['content-type']?.startsWith('application/json')) throw Erros.semPermissao('Envie dados no formato JSON');
    }
    if (this.reflector.getAllAndOverride<boolean>(CHAVE_PUBLICO, [ctx.getHandler(), ctx.getClass()])) return true;
    req.operador = await this.auth.autenticar(req);
    return true;
  }
}
