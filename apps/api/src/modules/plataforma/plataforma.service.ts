import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  configuracoesEmpresaPadrao,
  normalizarModulosEmpresa,
  PerfilUsuario,
  type ModulosEmpresa,
  type SegmentoEmpresa,
} from '@arcco/contratos';
import { PlatformPrismaService } from '../../database/platform-prisma.service';
import { PrismaService } from '../../database/prisma.service';
import { SenhaService } from '../../common/auth/senha.service';
import { Erros } from '../../common/erros/erros';
import { templatePorSegmento } from '../empresas/templates-segmento';
import type {
  AtualizarEmpresaPlataformaInput,
  CriarEmpresaPlataformaInput,
} from './plataforma.schemas';
type ConfigEmpresa = {
  onboardingConcluido?: boolean;
};
@Injectable()
export class PlataformaService {
  constructor(
    private readonly platform: PlatformPrismaService,
    private readonly prisma: PrismaService,
    private readonly senha: SenhaService,
  ) {}
  private onboardingDe(configuracoes: unknown): boolean {
    return Boolean((configuracoes as ConfigEmpresa | null)?.onboardingConcluido);
  }
  private async contagensUsuarios(empresaIds: string[]) {
    if (!empresaIds.length)
      return new Map<
        string,
        {
          ativos: number;
          total: number;
        }
      >();
    const linhas = await this.platform.usuario.groupBy({
      by: ['empresaId', 'ativo'],
      where: { empresaId: { in: empresaIds } },
      _count: { _all: true },
    });
    const mapa = new Map<
      string,
      {
        ativos: number;
        total: number;
      }
    >();
    for (const id of empresaIds) mapa.set(id, { ativos: 0, total: 0 });
    for (const linha of linhas) {
      const atual = mapa.get(linha.empresaId) ?? { ativos: 0, total: 0 };
      atual.total += linha._count._all;
      if (linha.ativo) atual.ativos += linha._count._all;
      mapa.set(linha.empresaId, atual);
    }
    return mapa;
  }
  private resumirEmpresa(
    e: {
      id: string;
      nome: string;
      nomeFantasia: string | null;
      segmento: string;
      telefone: string | null;
      cidade: string | null;
      estado: string | null;
      ativa: boolean;
      limiteUsuarios: number | null;
      modulos: unknown;
      configuracoes: unknown;
      atualizadoEm: Date;
      criadoEm?: Date;
    },
    contagem?: {
      ativos: number;
      total: number;
    },
  ) {
    return {
      id: e.id,
      nome: e.nome,
      nomeFantasia: e.nomeFantasia,
      segmento: e.segmento,
      telefone: e.telefone,
      cidade: e.cidade,
      estado: e.estado,
      ativa: e.ativa,
      limiteUsuarios: e.limiteUsuarios,
      usuariosAtivos: contagem?.ativos ?? 0,
      usuariosTotal: contagem?.total ?? 0,
      onboardingConcluido: this.onboardingDe(e.configuracoes),
      modulos: normalizarModulosEmpresa(e.modulos),
      atualizadoEm: e.atualizadoEm,
      criadoEm: e.criadoEm,
    };
  }
  async listar() {
    const empresas = await this.platform.empresa.findMany({
      orderBy: { nome: 'asc' },
      select: {
        id: true,
        nome: true,
        nomeFantasia: true,
        segmento: true,
        telefone: true,
        cidade: true,
        estado: true,
        ativa: true,
        limiteUsuarios: true,
        modulos: true,
        configuracoes: true,
        atualizadoEm: true,
        criadoEm: true,
      },
    });
    const contagens = await this.contagensUsuarios(empresas.map((e) => e.id));
    return empresas.map((e) => this.resumirEmpresa(e, contagens.get(e.id)));
  }
  async obter(empresaId: string) {
    const empresa = await this.platform.empresa.findFirst({
      where: { id: empresaId },
      select: {
        id: true,
        nome: true,
        nomeFantasia: true,
        segmento: true,
        telefone: true,
        cidade: true,
        estado: true,
        ativa: true,
        limiteUsuarios: true,
        modulos: true,
        configuracoes: true,
        atualizadoEm: true,
        criadoEm: true,
      },
    });
    if (!empresa)
      throw Erros.naoEncontrado('EMPRESA_NAO_ENCONTRADA', 'Empresa comercial não encontrada');
    const contagens = await this.contagensUsuarios([empresa.id]);
    const usuarios = await this.platform.usuario.findMany({
      where: { empresaId: empresa.id },
      orderBy: [{ perfil: 'asc' }, { nome: 'asc' }],
      select: {
        id: true,
        nome: true,
        email: true,
        perfil: true,
        ativo: true,
        deveTrocarSenha: true,
        ultimoAcessoEm: true,
        criadoEm: true,
      },
    });
    return { ...this.resumirEmpresa(empresa, contagens.get(empresa.id)), usuarios };
  }
  async criar(dto: CriarEmpresaPlataformaInput, operadorEmail: string) {
    const email = dto.proprietario.email.trim().toLowerCase();
    const existente = await this.platform.usuario.findUnique({ where: { email } });
    if (existente) throw Erros.conflito('EMAIL_EM_USO', 'Este e-mail já está cadastrado');
    const senhaTemporaria =
      dto.proprietario.senhaTemporaria?.trim() ||
      `${randomBytes(9).toString('base64url').slice(0, 10)}Aa1!`;
    const senhaHash = await this.senha.hash(senhaTemporaria);
    const template = templatePorSegmento(dto.segmento as SegmentoEmpresa);
    const config = configuracoesEmpresaPadrao();
    const modulos = normalizarModulosEmpresa({
      ...normalizarModulosEmpresa(),
      ...(dto.modulos ?? {}),
      core: true,
    });
    const { empresa, usuario } = await this.platform.$transaction(async (tx) => {
      const empresa = await tx.empresa.create({
        data: {
          nome: dto.nome,
          nomeFantasia: dto.nomeFantasia?.trim() || null,
          segmento: dto.segmento,
          telefone: dto.telefone?.trim() || null,
          cidade: dto.cidade?.trim() || null,
          estado: dto.estado?.trim()?.toUpperCase() || null,
          configuracoes: config as unknown as object,
          modulos,
          ativa: true,
          limiteUsuarios: dto.limiteUsuarios ?? null,
        },
      });
      const usuario = await tx.usuario.create({
        data: {
          empresaId: empresa.id,
          nome: dto.proprietario.nome,
          email,
          senhaHash,
          perfil: PerfilUsuario.PROPRIETARIO,
          ativo: true,
          deveTrocarSenha: true,
        },
      });
      await tx.logAuditoria.create({
        data: {
          empresaId: empresa.id,
          tipo: 'EMPRESA_CRIADA_PLATAFORMA',
          entidade: 'empresa',
          entidadeId: empresa.id,
          posterior: {
            operadorEmail,
            nome: empresa.nome,
            segmento: empresa.segmento,
            limiteUsuarios: empresa.limiteUsuarios,
            proprietarioEmail: email,
          },
        },
      });
      return { empresa, usuario };
    });
    if (template.categorias.length) {
      await this.prisma.categoria.createMany({
        data: template.categorias.map((c) => ({
          empresaId: empresa.id,
          nome: c.nome,
          descricao: c.descricao ?? null,
          ordem: c.ordem,
        })),
      });
    }
    await this.prisma.etapaFunil.createMany({
      data: template.etapas.map((e) => ({
        empresaId: empresa.id,
        nome: e.nome,
        ordem: e.ordem,
        tipo: e.tipo,
        chaveSistema: e.chaveSistema,
      })),
    });
    if (template.campos.length) {
      await this.prisma.campoPersonalizado.createMany({
        data: template.campos.map((campo, i) => ({
          empresaId: empresa.id,
          entidade: campo.entidade,
          chave: campo.chave,
          rotulo: campo.rotulo,
          tipo: campo.tipo,
          obrigatorio: campo.obrigatorio ?? false,
          opcoes: campo.opcoes ?? [],
          ordem: campo.ordem ?? i,
        })),
      });
    }
    const detalhe = await this.obter(empresa.id);
    return {
      ...detalhe,
      senhaTemporariaProprietario: senhaTemporaria,
      proprietarioId: usuario.id,
    };
  }
  async atualizar(empresaId: string, dto: AtualizarEmpresaPlataformaInput, operadorEmail: string) {
    await this.platform.$transaction(async (tx) => {
      const empresa = await tx.empresa.findFirst({ where: { id: empresaId } });
      if (!empresa)
        throw Erros.naoEncontrado('EMPRESA_NAO_ENCONTRADA', 'Empresa comercial não encontrada');
      const anterior = {
        ativa: empresa.ativa,
        limiteUsuarios: empresa.limiteUsuarios,
      };
      const data: {
        ativa?: boolean;
        limiteUsuarios?: number | null;
      } = {};
      if (dto.ativa !== undefined) data.ativa = dto.ativa;
      if (dto.limiteUsuarios !== undefined) data.limiteUsuarios = dto.limiteUsuarios;
      if (dto.ativa === false && empresa.ativa) {
        await tx.usuario.updateMany({
          where: { empresaId },
          data: { versaoSessao: { increment: 1 } },
        });
      }
      await tx.empresa.update({ where: { id: empresaId }, data });
      await tx.logAuditoria.create({
        data: {
          empresaId,
          tipo: 'EMPRESA_ATUALIZADA_PLATAFORMA',
          entidade: 'empresa',
          entidadeId: empresaId,
          anterior,
          posterior: {
            ativa: dto.ativa ?? anterior.ativa,
            limiteUsuarios:
              dto.limiteUsuarios !== undefined ? dto.limiteUsuarios : anterior.limiteUsuarios,
            operadorEmail,
          },
        },
      });
    });
    return this.obter(empresaId);
  }
  async definirModulos(empresaId: string, patch: Partial<ModulosEmpresa>, operadorEmail: string) {
    await this.platform.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`modulos:${empresaId}`}))`;
      const empresa = await tx.empresa.findFirst({ where: { id: empresaId } });
      if (!empresa)
        throw Erros.naoEncontrado('EMPRESA_NAO_ENCONTRADA', 'Empresa comercial não encontrada');
      const anterior = normalizarModulosEmpresa(empresa.modulos);
      const modulos = normalizarModulosEmpresa({ ...anterior, ...patch, core: true });
      await tx.empresa.update({ where: { id: empresaId }, data: { modulos } });
      await tx.logAuditoria.create({
        data: {
          empresaId,
          tipo: 'ALTERACAO_MODULOS',
          entidade: 'empresa',
          entidadeId: empresaId,
          anterior: { modulos: anterior },
          posterior: { modulos, operadorEmail },
        },
      });
    });
    return this.obter(empresaId);
  }
  async redefinirSenhaProprietario(empresaId: string, operadorEmail: string) {
    const empresa = await this.platform.empresa.findFirst({
      where: { id: empresaId },
      select: { id: true, nome: true },
    });
    if (!empresa)
      throw Erros.naoEncontrado('EMPRESA_NAO_ENCONTRADA', 'Empresa comercial não encontrada');
    const proprietario = await this.platform.usuario.findFirst({
      where: { empresaId, perfil: PerfilUsuario.PROPRIETARIO, ativo: true },
      orderBy: { criadoEm: 'asc' },
    });
    if (!proprietario) {
      throw Erros.naoEncontrado(
        'PROPRIETARIO_NAO_ENCONTRADO',
        'Nenhum proprietário ativo nesta empresa',
      );
    }
    const senhaTemporaria = `${randomBytes(9).toString('base64url').slice(0, 10)}Aa1!`;
    const senhaHash = await this.senha.hash(senhaTemporaria);
    await this.platform.usuario.update({
      where: { id: proprietario.id },
      data: {
        senhaHash,
        deveTrocarSenha: true,
        versaoSessao: { increment: 1 },
      },
    });
    await this.platform.logAuditoria.create({
      data: {
        empresaId,
        tipo: 'RESET_SENHA_PROPRIETARIO_PLATAFORMA',
        entidade: 'usuario',
        entidadeId: proprietario.id,
        posterior: { operadorEmail, email: proprietario.email },
      },
    });
    return {
      empresaId,
      usuarioId: proprietario.id,
      email: proprietario.email,
      senhaTemporaria,
    };
  }
}
