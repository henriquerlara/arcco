import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { empresaTemModulo, normalizarModulosEmpresa, type ModuloEmpresa } from '@arcco/contratos';
import type { FastifyRequest } from 'fastify';
import { PlatformPrismaService } from '../../database/platform-prisma.service';
import { PrismaService } from '../../database/prisma.service';
import { Erros } from '../../common/erros/erros';

/** Classifica os acessos HTTP, inclusive as portas contextuais fora do controller do módulo. */
export function modulosExigidosApi(path: string, corpo?: unknown, query?: unknown): ModuloEmpresa[] {
  const requer = new Set<ModuloEmpresa>();
  if (/^\/(produtos|fornecedores)(\/|$)/.test(path)) requer.add('estoque');
  if (/^\/(fiscal|notas-fiscais|integrations\/focus-nfe)(\/|$)/.test(path) ||
      /^\/(pedidos|orcamentos|oportunidades)\/[^/]+\/(emitir-nf|notas-fiscais|nfe)(\/|$)/.test(path)) requer.add('fiscal');
  if (/^\/notas-entrada(\/|$)/.test(path)) { requer.add('fiscal'); requer.add('estoque'); }
  if (/^\/atividades(\/|$)/.test(path)) requer.add('agenda');
  if (/^\/(conversas|whatsapp|chatbot|integrations\/meta-whatsapp)(\/|$)/.test(path) ||
      /^\/orcamentos\/[^/]+\/enviar$/.test(path)) requer.add('whatsapp');
  if (/^\/(funil|categorias|campos-personalizados)(\/|$)/.test(path)) requer.add('config_avancada');
  if (/^\/contatos\/comissoes(\/|$)/.test(path) || /^\/pedidos\/[^/]+\/comissao(\/|$)/.test(path)) requer.add('parceiros');
  const q = (query ?? {}) as Record<string, unknown>;
  if (path === '/contatos' && (q.parceiro === true || q.parceiro === 'true')) requer.add('parceiros');
  if (path === '/contatos' && (q.parceiro === false || q.parceiro === 'false')) requer.add('clientes');
  function percorrer(valor: unknown) {
    if (!valor || typeof valor !== 'object') return;
    if (Array.isArray(valor)) { valor.forEach(percorrer); return; }
    for (const [k, v] of Object.entries(valor)) {
      const informado = v !== undefined && v !== null && v !== '' && v !== false;
      if (informado && ['parceiroId', 'parceiro2Id', 'rtNegocio', 'rtNegocio2', 'tipoParceiro', 'rtPadrao', 'rtPadraoParceiro', 'ehParceiro'].includes(k)) requer.add('parceiros');
      if (k === 'origemNegocio' && v === 'VIA_PARCEIRO') requer.add('parceiros');
      if (k === 'dadosPersonalizados' && v && typeof v === 'object' && Object.keys(v).length > 0) requer.add('config_avancada');
      if (path.startsWith('/empresa') && ['regimeTributario', 'naturezaOperacao', 'cfopPadrao', 'csosnPadrao', 'cstPadrao', 'tratamentoSt', 'informacoesComplementaresNfe'].includes(k)) requer.add('fiscal');
      if (path.startsWith('/empresa') && ['chatbot', 'horarioAtendimento'].includes(k)) requer.add('whatsapp');
      if (path.startsWith('/orcamentos') && informado && ['produtoId', 'fornecedorId', 'salvarNoCadastro'].includes(k)) requer.add('estoque');
      percorrer(v);
    }
  }
  percorrer(corpo);
  percorrer(query);
  return [...requer];
}

@Injectable()
export class ModulosEmpresaGuard implements CanActivate {
  constructor(private readonly platform: PlatformPrismaService, private readonly prisma: PrismaService) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const req = contexto.switchToHttp().getRequest<FastifyRequest>();
    // Rotas públicas, incluindo a autenticação da plataforma, não usam o RBAC comercial.
    if (!req.usuario) return true;
    const empresa = await this.platform.empresa.findUnique({
      where: { id: req.usuario.empresaId }, select: { modulos: true },
    });
    if (!empresa) throw Erros.naoAutenticado();
    const modulos = normalizarModulosEmpresa(empresa.modulos);
    const path = decodeURIComponent(req.url.split('?')[0] ?? '').replace(/^\/api(?=\/|$)/, '');
    if (path.startsWith('/empresa') && req.body && typeof req.body === 'object' && 'modulos' in req.body) {
      throw Erros.semPermissao('Os módulos da empresa são definidos pela plataforma ARCCO');
    }
    if (/^\/contatos(\/|$)/.test(path)) {
      if (!modulos.clientes && !modulos.parceiros) throw Erros.semPermissao('Módulo indisponível para esta empresa');
      // O cadastro é compartilhado, mas a listagem sem Clientes só pode trazer parceiros.
      if (!modulos.clientes) {
        if (path === '/contatos' && req.method === 'GET') {
          const query = req.query as Record<string, unknown>;
          if (query.parceiro === undefined) query.parceiro = 'true';
        } else if (path === '/contatos' && req.method === 'POST') {
          if ((req.body as Record<string, unknown>)?.ehParceiro !== true) throw Erros.semPermissao('Módulo Clientes indisponível para esta empresa');
        } else if (/^\/contatos\/[^/]+$/.test(path) && path !== '/contatos/comissoes') {
          const contato = await this.prisma.contato.findFirst({
            where: { id: path.split('/')[2], empresaId: req.usuario.empresaId }, select: { ehParceiro: true },
          });
          if (contato && !contato.ehParceiro) throw Erros.semPermissao('Módulo Clientes indisponível para esta empresa');
        }
      }
    }
    if (modulosExigidosApi(path, req.body, req.query).some((m) => !empresaTemModulo(modulos, m))) {
      throw Erros.semPermissao('Módulo indisponível para esta empresa');
    }
    return true;
  }
}
