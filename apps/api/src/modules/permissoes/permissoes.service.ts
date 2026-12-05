import { Injectable } from '@nestjs/common';
import {
  camposFinanceirosProibidos,
  GRUPOS_PERMISSAO_UI,
  permissoesDoTeto,
  chavesVisiveis,
  escopoAgendaEfetivo,
  normalizarChavesPermissao,
  PerfilUsuario,
  permissaoConhecida,
  publicarResposta,
  resolverPermissoes,
  TipoAuditoria,
  veTodosNegocios,
  type ContextoPermissao,
  type EscopoAgendaEfetivo,
  type PermissaoComercial,
} from '@arcco/contratos';
import { PlatformPrismaService } from '../../database/platform-prisma.service';
import { Erros } from '../../common/erros/erros';
import { AuditoriaService } from '../auditoria/auditoria.service';
export interface AtorPermissao {
  id: string;
  empresaId: string;
  perfil: string;
}
@Injectable()
export class PermissoesService {
  constructor(
    private readonly platform: PlatformPrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}
  async resolver(ator: AtorPermissao): Promise<ContextoPermissao> {
    const empresa = await this.platform.empresa.findUnique({
      where: { id: ator.empresaId },
      select: { configuracoes: true, modulos: true },
    });
    const concessoes = await this.platform.concessaoPermissao.findMany({
      where: { empresaId: ator.empresaId, usuarioId: ator.id },
      select: { chave: true },
    });
    return resolverPermissoes({
      modulos: empresa?.modulos,
      perfil: ator.perfil,
      concedidas: concessoes.map((item) => item.chave),
    });
  }
  /** A sessão recebe as chaves efetivas, já limitadas pelos módulos. */
  async chavesDaSessao(ator: AtorPermissao): Promise<string[] | null> {
    return chavesVisiveis(await this.resolver(ator));
  }
  async filtrar<T>(ator: AtorPermissao, dados: T | Promise<T>): Promise<T> {
    const valor = await dados;
    return publicarResposta(await this.resolver(ator), valor);
  }
  async afirmarEntrada(ator: AtorPermissao, corpo: unknown, consulta: unknown): Promise<void> {
    const ctx = await this.resolver(ator);
    const proibidos = [
      ...camposFinanceirosProibidos(ctx, corpo),
      ...camposFinanceirosProibidos(ctx, consulta),
    ];
    if (proibidos.length > 0) throw Erros.semPermissao();
  }
  async afirmar(ator: AtorPermissao, chave: PermissaoComercial): Promise<void> {
    const ctx = await this.resolver(ator);
    if (ctx.modo !== 'legado' && !ctx.chaves.has(chave)) throw Erros.semPermissao();
  }
  async escopoAgenda(ator: AtorPermissao): Promise<EscopoAgendaEfetivo> {
    return escopoAgendaEfetivo(await this.resolver(ator));
  }
  async veTodosNegocios(ator: AtorPermissao): Promise<boolean> {
    return veTodosNegocios(await this.resolver(ator));
  }
  /** Proprietário e gestor distribuem permissões dentro do teto da empresa. */
  async assertAdministraPermissoes(ator: AtorPermissao): Promise<void> {
    if (ator.perfil !== PerfilUsuario.PROPRIETARIO && ator.perfil !== PerfilUsuario.GESTOR) {
      throw Erros.semPermissao('Apenas o proprietário ou gestor define permissões');
    }
  }
  async tetoDaEmpresa(empresaId: string) {
    const empresa = await this.platform.empresa.findUnique({
      where: { id: empresaId },
      select: { modulos: true },
    });
    if (!empresa) throw Erros.naoEncontrado('EMPRESA_NAO_ENCONTRADA', 'Empresa não encontrada');
    return permissoesDoTeto(empresa.modulos);
  }
  async catalogo(empresaId: string) {
    const teto = await this.tetoDaEmpresa(empresaId);
    return {
      chaves: [...teto],
      grupos: GRUPOS_PERMISSAO_UI.map((g) => ({
        ...g,
        chaves: g.chaves.filter((c) => teto.has(c)),
      })).filter((g) => g.chaves.length > 0),
    };
  }
  private async afirmarTeto(empresaId: string, chaves: readonly string[]) {
    const teto = await this.tetoDaEmpresa(empresaId);
    if (chaves.some((c) => !permissaoConhecida(c) || !teto.has(c))) {
      throw Erros.semPermissao('Estas permissões não estão disponíveis nos módulos da empresa');
    }
  }
  async listarDoUsuario(empresaId: string, usuarioId: string) {
    const usuario = await this.platform.usuario.findFirst({
      where: { id: usuarioId, empresaId },
      select: { id: true, perfil: true, nome: true, email: true, ativo: true },
    });
    if (!usuario) throw Erros.naoEncontrado('USUARIO_NAO_ENCONTRADO', 'Usuario nao encontrado');
    const empresa = await this.platform.empresa.findUnique({
      where: { id: empresaId },
      select: { configuracoes: true, modulos: true },
    });
    const concessoes = await this.platform.concessaoPermissao.findMany({
      where: { empresaId, usuarioId },
      select: { chave: true, conjuntoId: true },
      orderBy: { chave: 'asc' },
    });
    const ctx = resolverPermissoes({
      modulos: empresa?.modulos,
      perfil: usuario.perfil,
      concedidas: concessoes.map((c) => c.chave),
    });
    return {
      usuario,
      concedidas: concessoes
        .map((c) => c.chave)
        .filter((c) => ctx.modo === 'legado' || ctx.chaves.has(c)),
      efetivas: chavesVisiveis(ctx),
      administrador: usuario.perfil === PerfilUsuario.PROPRIETARIO,
      escopoAgenda: escopoAgendaEfetivo(ctx),
      veTodosNegocios: veTodosNegocios(ctx),
      ultimoConjuntoId: concessoes.find((c) => c.conjuntoId)?.conjuntoId ?? null,
    };
  }
  /**
   * Substitui o conjunto de chaves do usuário (exceto administrador, que ignora concessões).
   * Não altera silenciosamente outros usuários ligados ao mesmo template.
   */
  async definir(
    empresaId: string,
    usuarioId: string,
    chaves: readonly string[],
    ator: AtorPermissao,
    opcoes: {
      conjuntoId?: string | null;
    } = {},
  ) {
    await this.assertAdministraPermissoes(ator);
    if (usuarioId === ator.id && ator.perfil !== PerfilUsuario.PROPRIETARIO) {
      throw Erros.invalido('AUTOELEVACAO', 'Nao e permitido alterar as proprias permissoes');
    }
    const usuario = await this.platform.usuario.findFirst({
      where: { id: usuarioId, empresaId },
      select: { id: true, perfil: true },
    });
    if (!usuario) {
      throw Erros.naoEncontrado('USUARIO_NAO_ENCONTRADO', 'Usuario nao encontrado');
    }
    if (usuario.perfil === PerfilUsuario.PROPRIETARIO) {
      throw Erros.invalido(
        'ADMIN_IMUTAVEL',
        'Administrador tem acesso total; permissoes individuais nao se aplicam',
      );
    }
    await this.afirmarTeto(empresaId, chaves);
    if (opcoes.conjuntoId) {
      const conjunto = await this.platform.conjuntoPermissao.findFirst({
        where: { id: opcoes.conjuntoId, empresaId },
      });
      if (!conjunto)
        throw Erros.naoEncontrado(
          'CONJUNTO_NAO_ENCONTRADO',
          'Conjunto de permissões não encontrado',
        );
    }
    const normalizadas = normalizarChavesPermissao(chaves);
    for (const chave of chaves) {
      if (!permissaoConhecida(chave)) {
        throw Erros.invalido('PERMISSAO_DESCONHECIDA', `Permissao desconhecida: ${chave}`);
      }
    }
    await this.platform.$transaction(async (tx) => {
      const atuais = await tx.concessaoPermissao.findMany({
        where: { empresaId, usuarioId },
        select: { chave: true },
      });
      const antes = atuais.map((a) => a.chave).sort();
      const depois = [...normalizadas].sort();
      await tx.concessaoPermissao.deleteMany({ where: { empresaId, usuarioId } });
      for (const chave of normalizadas) {
        await tx.concessaoPermissao.create({
          data: {
            empresaId,
            usuarioId,
            chave,
            conjuntoId: opcoes.conjuntoId ?? null,
          },
        });
      }
      if (antes.join() !== depois.join()) {
        await this.auditoria.registrarPermissao(tx, {
          empresaId,
          usuarioId: ator.id,
          tipo: TipoAuditoria.ALTERACAO_PERMISSAO,
          entidade: 'usuario',
          entidadeId: usuarioId,
          anterior: { chaves: antes },
          posterior: { chaves: depois, conjuntoId: opcoes.conjuntoId ?? null },
        });
      }
    });
    return this.listarDoUsuario(empresaId, usuarioId);
  }
  /** Acrescenta chaves (compat 26a / testes). Preferir `definir` na UI. */
  async conceder(
    empresaId: string,
    usuarioId: string,
    chaves: readonly PermissaoComercial[],
    atorId?: string | null,
  ): Promise<void> {
    const usuario = await this.platform.usuario.findFirst({
      where: { id: usuarioId, empresaId },
      select: { id: true },
    });
    if (!usuario) {
      throw Erros.naoEncontrado('USUARIO_NAO_ENCONTRADO', 'Usuario nao encontrado');
    }
    await this.afirmarTeto(empresaId, chaves);
    for (const chave of chaves) {
      if (!permissaoConhecida(chave))
        throw Erros.invalido('PERMISSAO_DESCONHECIDA', 'Permissao desconhecida');
    }
    await this.platform.$transaction(async (tx) => {
      const atuais = await tx.concessaoPermissao.findMany({
        where: { empresaId, usuarioId },
        select: { chave: true },
      });
      const presentes = new Set(atuais.map((item) => item.chave));
      const incluir = chaves.filter((chave) => !presentes.has(chave));
      if (incluir.length === 0) return;
      for (const chave of incluir) {
        await tx.concessaoPermissao.create({
          data: { empresaId, usuarioId, chave },
        });
      }
      await this.auditoria.registrarPermissao(tx, {
        empresaId,
        usuarioId: atorId || usuarioId,
        tipo: TipoAuditoria.ALTERACAO_PERMISSAO,
        entidade: 'usuario',
        entidadeId: usuarioId,
        anterior: { chaves: [...presentes] },
        posterior: { chaves: [...presentes, ...incluir] },
      });
    });
  }
  // —— Conjuntos (templates) ——
  async listarConjuntos(empresaId: string) {
    const teto = await this.tetoDaEmpresa(empresaId);
    const conjuntos = await this.platform.conjuntoPermissao.findMany({
      where: { empresaId },
      orderBy: { nome: 'asc' },
    });
    return conjuntos.map((c) => ({
      ...c,
      chaves: c.chaves.filter((k) => teto.has(k as PermissaoComercial)),
    }));
  }
  async criarConjunto(
    empresaId: string,
    entrada: {
      nome: string;
      chaves: readonly string[];
    },
    ator: AtorPermissao,
  ) {
    await this.assertAdministraPermissoes(ator);
    const nome = entrada.nome.trim();
    if (nome.length < 2) throw Erros.invalido('NOME_INVALIDO', 'Informe o nome do perfil');
    await this.afirmarTeto(empresaId, entrada.chaves);
    const chaves = normalizarChavesPermissao(entrada.chaves);
    for (const c of entrada.chaves) {
      if (!permissaoConhecida(c))
        throw Erros.invalido('PERMISSAO_DESCONHECIDA', `Permissao desconhecida: ${c}`);
    }
    try {
      return await this.platform.conjuntoPermissao.create({
        data: { empresaId, nome, chaves },
      });
    } catch {
      throw Erros.conflito('CONJUNTO_DUPLICADO', 'Ja existe um perfil com este nome');
    }
  }
  async atualizarConjunto(
    empresaId: string,
    id: string,
    entrada: {
      nome?: string;
      chaves?: readonly string[];
    },
    ator: AtorPermissao,
  ) {
    await this.assertAdministraPermissoes(ator);
    const atual = await this.platform.conjuntoPermissao.findFirst({
      where: { id, empresaId },
    });
    if (!atual) throw Erros.naoEncontrado('CONJUNTO_NAO_ENCONTRADO', 'Perfil nao encontrado');
    await this.afirmarTeto(empresaId, entrada.chaves ?? atual.chaves);
    const data: {
      nome?: string;
      chaves?: string[];
    } = {};
    if (entrada.nome !== undefined) {
      const nome = entrada.nome.trim();
      if (nome.length < 2) throw Erros.invalido('NOME_INVALIDO', 'Informe o nome do perfil');
      data.nome = nome;
    }
    if (entrada.chaves !== undefined) {
      for (const c of entrada.chaves) {
        if (!permissaoConhecida(c)) {
          throw Erros.invalido('PERMISSAO_DESCONHECIDA', `Permissao desconhecida: ${c}`);
        }
      }
      data.chaves = normalizarChavesPermissao(entrada.chaves);
    }
    // Atualizar o template NÃO altera usuários já cadastrados.
    return this.platform.conjuntoPermissao.update({ where: { id }, data });
  }
  async excluirConjunto(empresaId: string, id: string, ator: AtorPermissao) {
    await this.assertAdministraPermissoes(ator);
    const atual = await this.platform.conjuntoPermissao.findFirst({
      where: { id, empresaId },
    });
    if (!atual) throw Erros.naoEncontrado('CONJUNTO_NAO_ENCONTRADO', 'Perfil nao encontrado');
    await this.platform.conjuntoPermissao.delete({ where: { id } });
    return { ok: true };
  }
  /** Copia chaves do template para o usuário (snapshot). */
  async aplicarConjunto(
    empresaId: string,
    conjuntoId: string,
    usuarioId: string,
    ator: AtorPermissao,
  ) {
    await this.assertAdministraPermissoes(ator);
    const conjunto = await this.platform.conjuntoPermissao.findFirst({
      where: { id: conjuntoId, empresaId },
    });
    if (!conjunto) throw Erros.naoEncontrado('CONJUNTO_NAO_ENCONTRADO', 'Perfil nao encontrado');
    // Recusar um template desatualizado evita transformar um conjunto só de
    // permissões órfãs em zero concessões (o legado libera todo o teto nesse caso).
    await this.afirmarTeto(empresaId, conjunto.chaves);
    return this.definir(empresaId, usuarioId, conjunto.chaves, ator, { conjuntoId: conjunto.id });
  }
}
