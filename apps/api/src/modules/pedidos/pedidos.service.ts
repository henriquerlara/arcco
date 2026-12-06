import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ChaveEtapaSistema,
  apresentarChecklistPedido,
  baseCalculoRtSobreVenda,
  FaseKanbanPedido,
  lerPercentualBaseRtVenda,
  OrigemHistoricoEtapa,
  PERCENTUAL_BASE_RT_VENDA_PADRAO,
  PermissaoComercial,
  StatusComissaoPedido,
  StatusNotaFiscal,
  StatusOrcamento,
  StatusPagamentoPedido,
  StatusPedido,
  TipoAtividade,
  TipoAuditoria,
  TipoChecklistPedido,
  criarRespostaPaginada,
  possuiPermissao,
  normalizarModulosEmpresa,
  type ModulosEmpresa,
  type cancelarPedidoSchema,
  type converterOrcamentoPedidoSchema,
  type marcarChecklistSchema,
  type marcarPagamentoRecebidoSchema,
  type moverPedidoKanbanSchema,
  type paginacaoQuerySchema,
} from '@arcco/contratos';
import type { z } from 'zod';
import { PlatformPrismaService } from '../../database/platform-prisma.service';
import { PrismaService } from '../../database/prisma.service';
import { Erros } from '../../common/erros/erros';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PermissoesService } from '../permissoes/permissoes.service';
import { ProdutosService } from '../produtos/produtos.service';
import {
  arredondarDinheiro,
  montarLinhasPagamento,
  type EntradaConversaoPagamento,
} from './pagamentos-pedido';
import {
  colunaLogicaPedido,
  ehRetrocessoFasePedido,
  rotuloColuna,
} from '../oportunidades/kanban-comercial';
type PaginacaoQuery = z.infer<typeof paginacaoQuerySchema>;
const INCLUDE = {
  itens: { orderBy: { ordem: 'asc' as const } },
} as const;
const INCLUDE_COMPLETO = {
  itens: { orderBy: { ordem: 'asc' as const } },
  pagamentos: { orderBy: { ordem: 'asc' as const } },
  comissoes: { orderBy: { criadoEm: 'asc' as const } },
  checklist: true,
  itensSeparacao: { orderBy: { ordem: 'asc' as const } },
  itensCompra: { orderBy: { ordem: 'asc' as const } },
} as const;
type Tx = Prisma.TransactionClient;
type ConverterInput = z.infer<typeof converterOrcamentoPedidoSchema>;
type CancelarInput = z.infer<typeof cancelarPedidoSchema>;
type MoverKanbanInput = z.infer<typeof moverPedidoKanbanSchema>;
type Ator = {
  id: string;
  perfil: string;
};
const FASES_KANBAN = new Set<string>([
  ...Object.values(FaseKanbanPedido),
  ChaveEtapaSistema.PEDIDO_FINALIZADO,
]);
const FASES_MANUAIS_CAMPO = new Set<string>(Object.values(FaseKanbanPedido));
const STATUS_ELEGIVEIS: StatusOrcamento[] = [
  StatusOrcamento.RASCUNHO,
  StatusOrcamento.ENVIADO,
  StatusOrcamento.ACEITO,
];
const STATUS_SUBSTITUIVEIS: StatusOrcamento[] = STATUS_ELEGIVEIS;
/**
 * estrutura + conversão operacional.
 * Base da RT = % da venda (empresa) × total do pedido.
 */
@Injectable()
export class PedidosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissoes: PermissoesService,
    private readonly produtos: ProdutosService,
    private readonly auditoria: AuditoriaService,
    @Optional() private readonly platform?: PlatformPrismaService,
  ) {}
  async listarPorOportunidade(empresaId: string, oportunidadeId: string) {
    const opp = await this.prisma.oportunidade.findFirst({
      where: { id: oportunidadeId, empresaId },
      select: { id: true },
    });
    if (!opp) throw Erros.naoEncontrado('OPORTUNIDADE_NAO_ENCONTRADA', 'Negocio nao encontrado');
    const lista = await this.prisma.pedido.findMany({
      where: { empresaId, oportunidadeId },
      include: INCLUDE_COMPLETO,
      orderBy: { criadoEm: 'desc' },
    });
    return lista.map((p) => this.serializarPedido(p));
  }
  /** Lista paginada de pedidos da empresa (tela Negócios · Lista). */
  async listar(
    empresaId: string,
    query: PaginacaoQuery & {
      responsavelId?: string;
      faseKanban?: string;
      status?: string;
    },
  ) {
    const where: Prisma.PedidoWhereInput = { empresaId };
    if (query.status) {
      where.status = query.status as StatusPedido;
    }
    if (query.faseKanban) {
      where.faseKanban = query.faseKanban as FaseKanbanPedido;
    }
    if (query.responsavelId) {
      where.oportunidade = { responsavelId: query.responsavelId };
    }
    const termo = query.busca?.trim();
    if (termo) {
      where.OR = [
        { numero: { contains: termo, mode: 'insensitive' } },
        { oportunidade: { codigo: { contains: termo, mode: 'insensitive' } } },
        { oportunidade: { titulo: { contains: termo, mode: 'insensitive' } } },
        { oportunidade: { contato: { nome: { contains: termo, mode: 'insensitive' } } } },
      ];
    }
    const includeLista = {
      ...INCLUDE_COMPLETO,
      oportunidade: {
        select: {
          id: true,
          codigo: true,
          titulo: true,
          responsavelId: true,
          contato: { select: { id: true, nome: true } },
        },
      },
    } as const;
    const [dados, total] = await this.prisma.$transaction([
      this.prisma.pedido.findMany({
        where,
        include: includeLista,
        orderBy: { criadoEm: 'desc' },
        skip: (query.pagina - 1) * query.porPagina,
        take: query.porPagina,
      }),
      this.prisma.pedido.count({ where }),
    ]);
    return criarRespostaPaginada(
      dados.map((p) => this.serializarPedidoLista(p)),
      total,
      query.pagina,
      query.porPagina,
    );
  }
  async obter(empresaId: string, id: string) {
    const pedido = await this.prisma.pedido.findFirst({
      where: { id, empresaId },
      include: INCLUDE_COMPLETO,
    });
    if (!pedido) throw Erros.naoEncontrado('PEDIDO_NAO_ENCONTRADO', 'Pedido nao encontrado');
    return this.serializarPedido(pedido);
  }
  /**
   * Cria Pedido + ItemPedido a partir do orçamento (snapshot comercial).
   * - Não altera status do orçamento.
   * - Não movimenta estoque, pagamentos, comissão nem checklist.
   * - Aceita `tx` externo para a transação da .
   */
  async criarEstruturaAPartirDeOrcamento(
    empresaId: string,
    orcamentoId: string,
    usuarioId: string | null,
    txExterno?: Tx,
  ) {
    const executar = async (tx: Tx) => {
      const orcamento = await tx.orcamento.findFirst({
        where: { id: orcamentoId, empresaId },
        include: { itens: { orderBy: { ordem: 'asc' } } },
      });
      if (!orcamento) {
        throw Erros.naoEncontrado('ORCAMENTO_NAO_ENCONTRADO', 'Orcamento nao encontrado');
      }
      if (orcamento.itens.length === 0) {
        throw Erros.invalido('ORCAMENTO_SEM_ITENS', 'Inclua itens antes de gerar o pedido');
      }
      if (
        orcamento.status === StatusOrcamento.CANCELADO ||
        orcamento.status === StatusOrcamento.RECUSADO ||
        orcamento.status === StatusOrcamento.SUBSTITUIDO
      ) {
        throw Erros.invalido(
          'ORCAMENTO_NAO_CONVERSIVEL',
          'Orcamento cancelado, recusado ou substituido nao gera pedido',
        );
      }
      const existente = await tx.pedido.findFirst({
        where: { orcamentoId: orcamento.id },
        select: { id: true, numero: true },
      });
      if (existente) {
        throw Erros.conflito(
          'ORCAMENTO_JA_TEM_PEDIDO',
          `Orcamento ja possui o pedido ${existente.numero}`,
        );
      }
      const numero = await this.reservarNumero(tx, empresaId);
      try {
        const pedido = await tx.pedido.create({
          data: {
            empresaId,
            oportunidadeId: orcamento.oportunidadeId,
            orcamentoId: orcamento.id,
            numero,
            status: StatusPedido.CONFIRMADO,
            faseKanban: FaseKanbanPedido.PEDIDO_CONFIRMADO,
            observacoes: orcamento.observacoes,
            descontoValor: orcamento.descontoValor,
            descontoTipo: orcamento.descontoTipo,
            descontoPercentual: orcamento.descontoPercentual,
            subtotal: orcamento.subtotal,
            total: orcamento.total,
            criadoPorId: usuarioId,
            itens: {
              create: orcamento.itens.map((item) => ({
                produtoId: item.produtoId,
                nome: item.nome,
                unidade: item.unidade,
                quantidade: item.quantidade,
                precoUnitario: item.precoUnitario,
                desconto: item.desconto,
                totalLinha: item.totalLinha,
                ordem: item.ordem,
                codigoInterno: item.codigoInterno,
              })),
            },
          },
          include: INCLUDE,
        });
        await tx.historicoFasePedido.create({
          data: {
            empresaId,
            pedidoId: pedido.id,
            faseAnterior: null,
            faseNova: FaseKanbanPedido.PEDIDO_CONFIRMADO,
            origem: 'CONVERSAO',
            usuarioId,
            motivo: 'Conversao de orcamento',
          },
        });
        return pedido;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          throw Erros.conflito(
            'ORCAMENTO_JA_TEM_PEDIDO',
            'Orcamento ja possui pedido (concorrencia)',
          );
        }
        throw e;
      }
    };
    if (txExterno) return executar(txExterno);
    return this.prisma.$transaction((tx) => executar(tx));
  }
  /** Pré-visualização sem gravações. */
  async previsualizarConversao(empresaId: string, orcamentoId: string, ator: Ator) {
    const modulos = await this.afirmarComercialEConverter(empresaId, ator);
    const ctx = await this.carregarContextoConversao(empresaId, orcamentoId);
    this.afirmarModulosDaConversao(modulos, ctx);
    const previsao = await this.preverEstoque(empresaId, ctx.orcamento.itens);
    const outros = ctx.outrosOrcamentos.map((o) => ({
      id: o.id,
      numero: o.numero,
      status: o.status,
      total: o.total,
    }));
    const pctBase = await this.percentualBaseRtVenda(empresaId);
    const comissoes = this.preverComissoes(ctx.oportunidade, ctx.orcamento.total, pctBase);
    return {
      orcamento: {
        id: ctx.orcamento.id,
        numero: ctx.orcamento.numero,
        status: ctx.orcamento.status,
        total: ctx.orcamento.total,
        subtotal: ctx.orcamento.subtotal,
        itens: ctx.orcamento.itens.map((i) => ({
          id: i.id,
          produtoId: i.produtoId,
          nome: i.nome,
          quantidade: i.quantidade,
          precoUnitario: i.precoUnitario,
          desconto: i.desconto,
          totalLinha: i.totalLinha,
          controlaEstoque: i.produtoId
            ? (previsao.porProduto.get(i.produtoId)?.controlaEstoque ?? false)
            : false,
          saldoAtual: i.produtoId
            ? (previsao.porProduto.get(i.produtoId)?.saldoAtual ?? null)
            : null,
          saldoPrevisto: i.produtoId
            ? (previsao.porProduto.get(i.produtoId)?.saldoPrevisto ?? null)
            : null,
          negativoPrevisto: i.produtoId
            ? (previsao.porProduto.get(i.produtoId)?.saldoPrevisto ?? 0) < 0
            : false,
        })),
      },
      outrosOrcamentosAbertos: outros,
      percentualBaseRtVenda: pctBase,
      comissoes,
      /** Compat: primeira comissão (legado UI/testes). */
      comissao: comissoes[0] ?? null,
      avisosEstoqueNegativo: previsao.negativos,
    };
  }
  /** Conversão atômica no banco operacional (auditoria na mesma TX). */
  async converter(empresaId: string, dto: ConverterInput, ator: Ator) {
    const modulos = await this.afirmarComercialEConverter(empresaId, ator);
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(hashtext(${`${empresaId}:conv-orc:${dto.orcamentoId}`}))
        `;
        const ctx = await this.carregarContextoConversao(empresaId, dto.orcamentoId, tx);
        this.afirmarModulosDaConversao(modulos, ctx);
        if (ctx.orcamento.status === StatusOrcamento.CONVERTIDO) {
          throw Erros.conflito('ORCAMENTO_JA_CONVERTIDO', 'Orcamento ja convertido');
        }
        if (!(STATUS_ELEGIVEIS as string[]).includes(ctx.orcamento.status)) {
          throw Erros.invalido(
            'ORCAMENTO_NAO_CONVERSIVEL',
            'Orcamento nao elegivel para conversao',
          );
        }
        const pedido = await this.criarEstruturaAPartirDeOrcamento(
          empresaId,
          dto.orcamentoId,
          ator.id,
          tx,
        );
        await tx.orcamento.update({
          where: { id: ctx.orcamento.id },
          data: { status: StatusOrcamento.CONVERTIDO, vigente: true },
        });
        const substituir = [...new Set(dto.orcamentosSubstituirIds ?? [])].filter(
          (id) => id !== ctx.orcamento.id,
        );
        const substituidos: string[] = [];
        for (const id of substituir) {
          const outro = ctx.outrosOrcamentos.find((o) => o.id === id);
          if (!outro || !(STATUS_SUBSTITUIVEIS as string[]).includes(outro.status)) continue;
          await tx.orcamento.update({
            where: { id },
            data: { status: StatusOrcamento.SUBSTITUIDO, vigente: false },
          });
          substituidos.push(id);
        }
        await tx.orcamento.updateMany({
          where: {
            empresaId,
            oportunidadeId: ctx.orcamento.oportunidadeId,
            id: { not: ctx.orcamento.id },
            status: StatusOrcamento.CONVERTIDO,
          },
          data: { vigente: false },
        });
        const baixa = await this.produtos.baixarPorPedido(
          tx,
          empresaId,
          {
            id: pedido.id,
            numero: pedido.numero,
            oportunidadeId: pedido.oportunidadeId,
            orcamentoId: pedido.orcamentoId,
            itens: pedido.itens,
          },
          ator.id,
        );
        if (baixa.separacao.length) {
          await tx.itemSeparacaoPedido.createMany({
            data: baixa.separacao.map((s) => ({
              pedidoId: pedido.id,
              produtoId: s.produtoId,
              nome: s.nome,
              quantidade: s.quantidade,
              ordem: s.ordem,
            })),
          });
        }
        if (baixa.compra.length) {
          await tx.itemCompraPedido.createMany({
            data: baixa.compra.map((c) => ({
              pedidoId: pedido.id,
              produtoId: c.produtoId,
              nome: c.nome,
              quantidadeFalta: c.quantidadeFalta,
              ordem: c.ordem,
            })),
          });
        }
        const pag = montarLinhasPagamento(pedido.total, dto as EntradaConversaoPagamento);
        for (const linha of pag.linhas) {
          await tx.pagamentoPedido.create({
            data: {
              empresaId,
              pedidoId: pedido.id,
              modelo: linha.modelo,
              forma: linha.forma,
              valor: linha.valor,
              vencimentoEm: linha.vencimentoEm,
              status: linha.status,
              recebidoEm: linha.recebidoEm,
              ordem: linha.ordem,
            },
          });
        }
        let comissaoId: string | null = null;
        const pctBase = await this.percentualBaseRtVenda(empresaId);
        const prevComissoes = this.preverComissoes(ctx.oportunidade, pedido.total, pctBase);
        for (const prev of prevComissoes) {
          const criada = await tx.comissaoPedido.create({
            data: {
              empresaId,
              pedidoId: pedido.id,
              parceiroId: prev.parceiroId,
              rtPercentual: new Prisma.Decimal(prev.rtPercentual.toFixed(4)),
              baseCalculo: new Prisma.Decimal(prev.baseCalculo.toFixed(4)),
              valorComissao: new Prisma.Decimal(prev.valorComissao.toFixed(4)),
              status: StatusComissaoPedido.A_PAGAR,
            },
          });
          if (!comissaoId) comissaoId = criada.id;
        }
        await this.criarChecklist(tx, empresaId, pedido.id);
        await this.sincronizarEtapaAposConversao(tx, empresaId, ctx.oportunidade, ator.id);
        await this.auditoria.registrar(tx, {
          empresaId,
          usuarioId: ator.id,
          tipo: TipoAuditoria.CONVERSAO_PEDIDO,
          entidade: 'pedido',
          entidadeId: pedido.id,
          anterior: {
            orcamentoId: ctx.orcamento.id,
            orcamentoStatus: ctx.orcamento.status,
          },
          posterior: {
            pedidoId: pedido.id,
            numero: pedido.numero,
            orcamentoId: ctx.orcamento.id,
            modeloPagamento: dto.modeloPagamento,
            orcamentosSubstituidos: substituidos,
            comissaoId,
            somaPagamentos: pag.soma,
            diferencaPagamentos: pag.diferenca,
            itensSeparacao: baixa.separacao.length,
            itensCompra: baixa.compra.length,
          },
        });
        const completo = await tx.pedido.findFirstOrThrow({
          where: { id: pedido.id },
          include: INCLUDE_COMPLETO,
        });
        return {
          ...this.serializarPedido(completo),
          avisoPagamento:
            pag.diferenca !== 0
              ? {
                  soma: pag.soma,
                  totalPedido: arredondarDinheiro(pedido.total),
                  diferenca: pag.diferenca,
                }
              : null,
        };
      },
      { timeout: 30000 },
    );
  }
  async marcarPagamentoRecebido(
    empresaId: string,
    pedidoId: string,
    pagamentoId: string,
    dto: z.infer<typeof marcarPagamentoRecebidoSchema>,
    ator: Ator,
  ) {
    const ctx = await this.permissoes.resolver({ ...ator, empresaId });
    if (!possuiPermissao(ctx, PermissaoComercial.VER_PAGAMENTOS)) {
      throw Erros.semPermissao();
    }
    return this.prisma.$transaction(async (tx) => {
      const pedido = await tx.pedido.findFirst({
        where: { id: pedidoId, empresaId },
        select: { id: true },
      });
      if (!pedido) throw Erros.naoEncontrado('PEDIDO_NAO_ENCONTRADO', 'Pedido nao encontrado');
      const pag = await tx.pagamentoPedido.findFirst({
        where: { id: pagamentoId, pedidoId, empresaId },
      });
      if (!pag) throw Erros.naoEncontrado('PAGAMENTO_NAO_ENCONTRADO', 'Pagamento nao encontrado');
      const recebidoEm = dto.recebidoEm ?? new Date();
      return tx.pagamentoPedido.update({
        where: { id: pag.id },
        data: { status: StatusPagamentoPedido.RECEBIDO, recebidoEm },
      });
    });
  }
  /** Marca/desmarca apenas o item manual “cliente pagou”. Não finaliza o pedido. */
  async marcarChecklist(
    empresaId: string,
    pedidoId: string,
    itemId: string,
    dto: z.infer<typeof marcarChecklistSchema>,
    ator: Ator,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const pedido = await tx.pedido.findFirst({
        where: { id: pedidoId, empresaId },
        include: { checklist: true },
      });
      if (!pedido) throw Erros.naoEncontrado('PEDIDO_NAO_ENCONTRADO', 'Pedido nao encontrado');
      if (pedido.status === StatusPedido.CANCELADO) {
        throw Erros.invalido('PEDIDO_CANCELADO', 'Pedido cancelado');
      }
      const item = pedido.checklist.find((c) => c.id === itemId);
      if (!item) throw Erros.naoEncontrado('CHECKLIST_NAO_ENCONTRADO', 'Item nao encontrado');
      if (item.tipo !== TipoChecklistPedido.PAGAMENTO_RECEBIDO) {
        throw Erros.invalido(
          'CHECKLIST_NAO_MANUAL',
          'Somente a confirmação de pagamento pode ser alterada manualmente',
        );
      }
      if (!item.aplicavel) {
        throw Erros.invalido('CHECKLIST_NAO_APLICAVEL', 'Item nao aplicavel');
      }
      await tx.checklistItemPedido.update({
        where: { id: item.id },
        data: {
          concluido: dto.concluido,
          concluidoEm: dto.concluido ? new Date() : null,
          usuarioId: ator.id,
        },
      });
      const atualizado = await tx.pedido.findFirstOrThrow({
        where: { id: pedidoId, empresaId },
        include: INCLUDE_COMPLETO,
      });
      return this.serializarPedido(atualizado);
    });
  }
  async historicoFases(empresaId: string, pedidoId: string) {
    const pedido = await this.prisma.pedido.findFirst({
      where: { id: pedidoId, empresaId },
      select: { id: true },
    });
    if (!pedido) throw Erros.naoEncontrado('PEDIDO_NAO_ENCONTRADO', 'Pedido nao encontrado');
    const linhas = await this.prisma.historicoFasePedido.findMany({
      where: { empresaId, pedidoId },
      orderBy: { criadoEm: 'desc' },
    });
    return linhas.map((h) => ({
      id: h.id,
      faseAnterior: h.faseAnterior,
      faseNova: h.faseNova,
      rotuloAnterior: h.faseAnterior ? rotuloColuna(h.faseAnterior) : null,
      rotuloNova: rotuloColuna(h.faseNova),
      origem: h.origem,
      usuarioId: h.usuarioId,
      motivo: h.motivo,
      retrocesso: h.faseAnterior != null && ehRetrocessoFasePedido(h.faseAnterior, h.faseNova),
      criadoEm: h.criadoEm,
    }));
  }
  /**
   * Avisos ao avançar no kanban pulando automação (extensível).
   * Só aplica em avanço; retrocesso usa `permitirRetrocesso`.
   */
  private async coletarAvisosAutomacaoKanban(
    tx: Prisma.TransactionClient,
    empresaId: string,
    pedidoId: string,
    destino: string,
  ): Promise<
    Array<{
      codigo: string;
      mensagem: string;
      entregaAtividadeId?: string;
    }>
  > {
    const avisos: Array<{
      codigo: string;
      mensagem: string;
      entregaAtividadeId?: string;
    }> = [];
    const destinoExigeEntrega =
      destino === FaseKanbanPedido.ENTREGUE || destino === ChaveEtapaSistema.PEDIDO_FINALIZADO;
    if (!destinoExigeEntrega) return avisos;
    const histEntrega = await tx.historicoFasePedido.findFirst({
      where: {
        empresaId,
        pedidoId,
        origem: 'ENTREGA',
        faseNova: FaseKanbanPedido.ENTREGUE,
      },
      select: { id: true },
    });
    const entregaJaConcluida = Boolean(histEntrega);
    const entregaAberta = await tx.atividade.findFirst({
      where: {
        empresaId,
        pedidoId,
        tipo: TipoAtividade.ENTREGA,
        concluida: false,
      },
      orderBy: { vencimento: 'asc' },
      select: { id: true },
    });
    if (entregaAberta) {
      avisos.push({
        codigo: 'ENTREGA_EM_ABERTO',
        mensagem:
          'Há uma entrega agendada em aberto. Você pode concluí-la na Agenda ou mover o card mesmo assim.',
        entregaAtividadeId: entregaAberta.id,
      });
    }
    if (!entregaJaConcluida) {
      avisos.push({
        codigo: 'ENTREGA_NAO_CONCLUIDA',
        mensagem:
          'A entrega ainda não foi marcada como feita. Tem certeza que quer avançar no kanban por cima disso?',
      });
    }
    return avisos;
  }
  /**
   * Move o pedido no funil pós-venda (inclui Finalizado).
   * Kanban é a fonte da verdade; pagamento é independente.
   */
  async moverKanban(empresaId: string, pedidoId: string, dto: MoverKanbanInput, ator: Ator) {
    if (!FASES_KANBAN.has(dto.faseKanban)) {
      throw Erros.invalido('TRANSICAO_INVALIDA', 'Fase Kanban invalida');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${`${empresaId}:ped-kanban:${pedidoId}`}))
      `;
      const pedido = await tx.pedido.findFirst({
        where: { id: pedidoId, empresaId },
        include: { checklist: true },
      });
      if (!pedido) throw Erros.naoEncontrado('PEDIDO_NAO_ENCONTRADO', 'Pedido nao encontrado');
      if (pedido.status === StatusPedido.CANCELADO) {
        throw Erros.invalido('PEDIDO_CANCELADO', 'Pedido cancelado fora do funil ativo');
      }
      const faseAtual = colunaLogicaPedido(pedido);
      if (faseAtual === dto.faseKanban) {
        const atual = await tx.pedido.findFirstOrThrow({
          where: { id: pedidoId, empresaId },
          include: INCLUDE_COMPLETO,
        });
        return this.serializarPedido(atual);
      }
      const retrocesso = ehRetrocessoFasePedido(faseAtual, dto.faseKanban);
      if (retrocesso && !dto.permitirRetrocesso) {
        throw Erros.invalido(
          'RETROCESSO_KANBAN',
          'Confirme o retrocesso para voltar a fase no kanban',
        );
      }
      let avisosConfirmados: Array<{
        codigo: string;
        mensagem: string;
      }> = [];
      if (!retrocesso) {
        const avisos = await this.coletarAvisosAutomacaoKanban(
          tx,
          empresaId,
          pedidoId,
          dto.faseKanban,
        );
        if (avisos.length && !dto.confirmarAvisos) {
          throw Erros.conflito(
            'AVISOS_KANBAN',
            'Este movimento pula uma etapa que costuma ser automática. Confirme para continuar.',
            { avisos },
          );
        }
        avisosConfirmados = avisos;
      }
      if (dto.marcarPago) {
        const pago = pedido.checklist.find(
          (c) => c.tipo === TipoChecklistPedido.PAGAMENTO_RECEBIDO && c.aplicavel,
        );
        if (pago && !pago.concluido) {
          await tx.checklistItemPedido.update({
            where: { id: pago.id },
            data: {
              concluido: true,
              concluidoEm: new Date(),
              usuarioId: ator.id,
            },
          });
        }
      }
      let motivo = retrocesso
        ? `Retrocesso no kanban: ${rotuloColuna(faseAtual)} → ${rotuloColuna(dto.faseKanban)}`
        : `Movimento no kanban: ${rotuloColuna(faseAtual)} → ${rotuloColuna(dto.faseKanban)}`;
      if (avisosConfirmados.length) {
        motivo += ` (avisos confirmados: ${avisosConfirmados.map((a) => a.codigo).join(', ')})`;
      }
      if (dto.faseKanban === ChaveEtapaSistema.PEDIDO_FINALIZADO) {
        await tx.pedido.update({
          where: { id: pedidoId },
          data: {
            status: StatusPedido.FINALIZADO,
            finalizadoEm: new Date(),
            // Mantém a última fase operacional válida no campo enum.
            faseKanban: FASES_MANUAIS_CAMPO.has(pedido.faseKanban ?? '')
              ? (pedido.faseKanban as never)
              : FaseKanbanPedido.ENTREGUE,
          },
        });
      } else {
        await tx.pedido.update({
          where: { id: pedidoId },
          data: {
            faseKanban: dto.faseKanban as never,
            status: StatusPedido.CONFIRMADO,
            finalizadoEm: null,
          },
        });
      }
      await tx.historicoFasePedido.create({
        data: {
          empresaId,
          pedidoId,
          faseAnterior: faseAtual,
          faseNova: dto.faseKanban,
          origem: 'MANUAL',
          usuarioId: ator.id,
          motivo,
        },
      });
      const atualizado = await tx.pedido.findFirstOrThrow({
        where: { id: pedidoId, empresaId },
        include: INCLUDE_COMPLETO,
      });
      return this.serializarPedido(atualizado);
    });
  }
  /**
   * cancelamento com estorno das baixas reais, comissão CANCELADA,
   * orçamento RECUSADO. Bloqueia se houver NF-e AUTORIZADA no orçamento de origem.
   */
  async cancelar(empresaId: string, pedidoId: string, dto: CancelarInput, ator: Ator) {
    const ctxPerm = await this.permissoes.resolver({ ...ator, empresaId });
    if (!possuiPermissao(ctxPerm, PermissaoComercial.CANCELAR_PEDIDO)) {
      throw Erros.semPermissao();
    }
    if (dto.confirmar !== true) {
      throw Erros.invalido('CONFIRMACAO_OBRIGATORIA', 'Confirme o cancelamento');
    }
    const motivo = dto.motivo.trim();
    if (motivo.length < 3) {
      throw Erros.invalido('MOTIVO_OBRIGATORIO', 'Informe o motivo do cancelamento');
    }
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(hashtext(${`${empresaId}:canc-ped:${pedidoId}`}))
        `;
        const pedido = await tx.pedido.findFirst({
          where: { id: pedidoId, empresaId },
          include: INCLUDE_COMPLETO,
        });
        if (!pedido) throw Erros.naoEncontrado('PEDIDO_NAO_ENCONTRADO', 'Pedido nao encontrado');
        if (pedido.status === StatusPedido.CANCELADO) {
          throw Erros.conflito('PEDIDO_JA_CANCELADO', 'Pedido ja cancelado');
        }
        // + qualquer NF AUTORIZADA do pedido (parcial) ou do orçamento legado.
        const nfAutorizada = await tx.notaFiscal.findFirst({
          where: {
            empresaId,
            status: StatusNotaFiscal.AUTORIZADA,
            OR: [{ pedidoId: pedido.id }, { orcamentoId: pedido.orcamentoId }],
          },
          select: { id: true, numero: true, serie: true, chaveAcesso: true, pedidoId: true },
        });
        if (nfAutorizada) {
          throw Erros.conflito(
            'NF_AUTORIZADA_BLOQUEIA_CANCELAMENTO',
            'Cancele a NF-e autorizada antes de cancelar o pedido',
            {
              notaFiscalId: nfAutorizada.id,
              numero: nfAutorizada.numero,
              serie: nfAutorizada.serie,
              pedidoId: nfAutorizada.pedidoId ?? pedido.id,
              orcamentoId: pedido.orcamentoId,
              atalhoFiscal: '#painel-nota-fiscal',
            },
          );
        }
        const estorno = await this.produtos.estornarPorPedido(
          tx,
          empresaId,
          {
            id: pedido.id,
            numero: pedido.numero,
            oportunidadeId: pedido.oportunidadeId,
            orcamentoId: pedido.orcamentoId,
          },
          ator.id,
        );
        let comissaoAntes: string | null = null;
        let comissaoJaPaga = false;
        const comissoesPed = pedido.comissoes ?? [];
        for (const comissao of comissoesPed) {
          if (!comissaoAntes) comissaoAntes = comissao.status;
          if (comissao.status === StatusComissaoPedido.PAGA) comissaoJaPaga = true;
          await tx.comissaoPedido.update({
            where: { id: comissao.id },
            data: { status: StatusComissaoPedido.CANCELADA },
          });
          await this.auditoria.registrar(tx, {
            empresaId,
            usuarioId: ator.id,
            tipo: TipoAuditoria.ALTERACAO_COMISSAO,
            entidade: 'comissao_pedido',
            entidadeId: comissao.id,
            anterior: {
              status: comissao.status,
              pagoEm: comissao.pagoEm,
              formaPagamento: comissao.formaPagamento,
            },
            posterior: {
              status: StatusComissaoPedido.CANCELADA,
              pagoEm: comissao.pagoEm,
              formaPagamento: comissao.formaPagamento,
              tratamentoFinanceiroManual: comissao.status === StatusComissaoPedido.PAGA,
            },
          });
        }
        await tx.orcamento.update({
          where: { id: pedido.orcamentoId },
          data: { status: StatusOrcamento.RECUSADO, vigente: false },
        });
        const agora = new Date();
        const faseAntes =
          pedido.status === StatusPedido.FINALIZADO
            ? ChaveEtapaSistema.PEDIDO_FINALIZADO
            : pedido.faseKanban;
        await tx.pedido.update({
          where: { id: pedido.id },
          data: {
            status: StatusPedido.CANCELADO,
            canceladoEm: agora,
            canceladoPorId: ator.id,
            motivoCancelamento: motivo,
            finalizadoEm: null,
          },
        });
        await tx.historicoFasePedido.create({
          data: {
            empresaId,
            pedidoId: pedido.id,
            faseAnterior: faseAntes,
            faseNova: 'CANCELADO',
            origem: 'CANCELAMENTO',
            usuarioId: ator.id,
            motivo,
          },
        });
        const valorRecebido = arredondarDinheiro(
          (pedido.pagamentos ?? [])
            .filter((p) => p.status === StatusPagamentoPedido.RECEBIDO)
            .reduce((a, p) => a + Number(p.valor), 0),
        );
        await this.auditoria.registrar(tx, {
          empresaId,
          usuarioId: ator.id,
          tipo: TipoAuditoria.CANCELAMENTO_PEDIDO,
          entidade: 'pedido',
          entidadeId: pedido.id,
          anterior: {
            status: pedido.status,
            orcamentoStatus: StatusOrcamento.CONVERTIDO,
            comissaoStatus: comissaoAntes,
          },
          posterior: {
            status: StatusPedido.CANCELADO,
            motivo,
            canceladoEm: agora.toISOString(),
            orcamentoStatus: StatusOrcamento.RECUSADO,
            estornos: estorno.estornos,
            comissaoStatus: comissoesPed.length ? StatusComissaoPedido.CANCELADA : null,
            comissaoJaPaga,
            valorRecebidoPreservado: valorRecebido,
            funil: 'pedido_cancelado_fora_do_ativo',
          },
        });
        const completo = await tx.pedido.findFirstOrThrow({
          where: { id: pedido.id },
          include: INCLUDE_COMPLETO,
        });
        return {
          ...this.serializarPedido(completo),
          alertaPagamentosRecebidos:
            valorRecebido > 0
              ? {
                  valorRecebido,
                  mensagem:
                    'Ha pagamentos recebidos. Conciliacao ou devolucao deve ser feita manualmente.',
                }
              : null,
          alertaComissaoPaga: comissaoJaPaga
            ? {
                mensagem:
                  'Comissao estava paga; evidencias preservadas. Tratamento financeiro manual necessario.',
              }
            : null,
        };
      },
      { timeout: 30000 },
    );
  }
  /**
   * Marca comissão paga e checklist, sem criar lançamento de extrato.
   * Com comissaoId, paga só aquela linha; sem id, paga todas as A_PAGAR do pedido.
   */
  async marcarComissaoPaga(
    empresaId: string,
    pedidoId: string,
    ator: Ator,
    formaPagamento?: string | null,
    comissaoId?: string | null,
  ) {
    const ctx = await this.permissoes.resolver({ ...ator, empresaId });
    if (!possuiPermissao(ctx, PermissaoComercial.VER_COMISSOES)) {
      throw Erros.semPermissao();
    }
    return this.prisma.$transaction(async (tx) => {
      const comissoes = await tx.comissaoPedido.findMany({
        where: { pedidoId, empresaId },
        orderBy: { criadoEm: 'asc' },
      });
      if (!comissoes.length) {
        throw Erros.naoEncontrado('COMISSAO_NAO_ENCONTRADA', 'Comissao nao encontrada');
      }
      let aPagar = comissoes.filter((c) => c.status === StatusComissaoPedido.A_PAGAR);
      if (comissaoId) {
        const alvo = comissoes.find((c) => c.id === comissaoId);
        if (!alvo) {
          throw Erros.naoEncontrado('COMISSAO_NAO_ENCONTRADA', 'Comissao nao encontrada');
        }
        if (alvo.status === StatusComissaoPedido.CANCELADA) {
          throw Erros.invalido('COMISSAO_CANCELADA', 'Comissao cancelada');
        }
        aPagar = alvo.status === StatusComissaoPedido.A_PAGAR ? [alvo] : [];
      }
      const canceladas = comissoes.filter((c) => c.status === StatusComissaoPedido.CANCELADA);
      if (!aPagar.length) {
        if (!comissaoId && canceladas.length === comissoes.length) {
          throw Erros.invalido('COMISSAO_CANCELADA', 'Comissao cancelada');
        }
        // Idempotente: já pagas (ou a linha pedida já estava paga).
        const atual = await tx.pedido.findFirstOrThrow({
          where: { id: pedidoId, empresaId },
          include: INCLUDE_COMPLETO,
        });
        return this.serializarPedido(atual);
      }
      const pagoEm = new Date();
      const forma = formaPagamento ?? null;
      for (const comissao of aPagar) {
        await tx.comissaoPedido.update({
          where: { id: comissao.id },
          data: {
            status: StatusComissaoPedido.PAGA,
            pagoEm,
            formaPagamento: forma,
          },
        });
        await this.auditoria.registrar(tx, {
          empresaId,
          usuarioId: ator.id,
          tipo: TipoAuditoria.ALTERACAO_COMISSAO,
          entidade: 'comissao_pedido',
          entidadeId: comissao.id,
          anterior: {
            status: comissao.status,
            pagoEm: comissao.pagoEm,
            formaPagamento: comissao.formaPagamento,
            valorComissao: Number(comissao.valorComissao),
          },
          posterior: {
            status: StatusComissaoPedido.PAGA,
            pagoEm: pagoEm.toISOString(),
            formaPagamento: forma,
            valorComissao: Number(comissao.valorComissao),
            pedidoId,
          },
        });
      }
      const atualizado = await tx.pedido.findFirstOrThrow({
        where: { id: pedidoId, empresaId },
        include: INCLUDE_COMPLETO,
      });
      return this.serializarPedido(atualizado);
    });
  }
  private async afirmarComercialEConverter(empresaId: string, ator: Ator) {
    const ctx = await this.permissoes.resolver({ ...ator, empresaId });
    if (!possuiPermissao(ctx, PermissaoComercial.CONVERTER_PEDIDO)) {
      throw Erros.semPermissao();
    }
    return normalizarModulosEmpresa(ctx.modo === 'comercial' ? ctx.modulos : undefined);
  }
  private afirmarModulosDaConversao(
    modulos: ModulosEmpresa,
    ctx: {
      orcamento: {
        itens: Array<{
          produtoId: string | null;
        }>;
      };
      oportunidade: {
        parceiroId?: string | null;
        parceiro2Id?: string | null;
      };
    },
  ) {
    if (!modulos.estoque && ctx.orcamento.itens.some((i) => i.produtoId)) {
      throw Erros.semPermissao(
        'Este orçamento usa produtos do estoque, módulo indisponível para esta empresa',
      );
    }
    if (!modulos.parceiros && (ctx.oportunidade.parceiroId || ctx.oportunidade.parceiro2Id)) {
      throw Erros.semPermissao('Este negócio usa parceiros, módulo indisponível para esta empresa');
    }
  }
  private async carregarContextoConversao(empresaId: string, orcamentoId: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    const orcamento = await db.orcamento.findFirst({
      where: { id: orcamentoId, empresaId },
      include: { itens: { orderBy: { ordem: 'asc' } } },
    });
    if (!orcamento) {
      throw Erros.naoEncontrado('ORCAMENTO_NAO_ENCONTRADO', 'Orcamento nao encontrado');
    }
    if (orcamento.itens.length === 0) {
      throw Erros.invalido('ORCAMENTO_SEM_ITENS', 'Inclua itens antes de gerar o pedido');
    }
    if (
      orcamento.status === StatusOrcamento.CANCELADO ||
      orcamento.status === StatusOrcamento.RECUSADO ||
      orcamento.status === StatusOrcamento.SUBSTITUIDO ||
      orcamento.status === StatusOrcamento.CONVERTIDO
    ) {
      throw Erros.invalido('ORCAMENTO_NAO_CONVERSIVEL', 'Orcamento nao elegivel para conversao');
    }
    const existente = await db.pedido.findFirst({
      where: { orcamentoId: orcamento.id },
      select: { id: true, numero: true },
    });
    if (existente) {
      throw Erros.conflito(
        'ORCAMENTO_JA_TEM_PEDIDO',
        `Orcamento ja possui o pedido ${existente.numero}`,
      );
    }
    const oportunidade = await db.oportunidade.findFirst({
      where: { id: orcamento.oportunidadeId, empresaId },
      select: {
        id: true,
        etapaId: true,
        parceiroId: true,
        rtNegocio: true,
        parceiro2Id: true,
        rtNegocio2: true,
        etapa: { select: { id: true, nome: true } },
      },
    });
    if (!oportunidade) {
      throw Erros.naoEncontrado('OPORTUNIDADE_NAO_ENCONTRADA', 'Negocio nao encontrado');
    }
    const outrosOrcamentos = await db.orcamento.findMany({
      where: {
        empresaId,
        oportunidadeId: orcamento.oportunidadeId,
        id: { not: orcamento.id },
        status: { in: STATUS_SUBSTITUIVEIS },
      },
      select: { id: true, numero: true, status: true, total: true },
      orderBy: { criadoEm: 'asc' },
    });
    return { orcamento, oportunidade, outrosOrcamentos };
  }
  private async preverEstoque(
    empresaId: string,
    itens: Array<{
      produtoId: string | null;
      quantidade: number;
    }>,
  ) {
    const qtdPorProduto = new Map<string, number>();
    for (const item of itens) {
      if (!item.produtoId) continue;
      qtdPorProduto.set(item.produtoId, (qtdPorProduto.get(item.produtoId) ?? 0) + item.quantidade);
    }
    const ids = [...qtdPorProduto.keys()];
    const produtos = ids.length
      ? await this.prisma.produto.findMany({
          where: { empresaId, id: { in: ids } },
          select: { id: true, estoqueAtual: true, controlaEstoque: true, nome: true },
        })
      : [];
    const porProduto = new Map<
      string,
      {
        saldoAtual: number;
        saldoPrevisto: number;
        controlaEstoque: boolean;
        nome: string;
      }
    >();
    const negativos: Array<{
      produtoId: string;
      nome: string;
      saldoPrevisto: number;
    }> = [];
    for (const p of produtos) {
      const qtd = qtdPorProduto.get(p.id) ?? 0;
      const saldoPrevisto = p.estoqueAtual - qtd;
      porProduto.set(p.id, {
        saldoAtual: p.estoqueAtual,
        saldoPrevisto,
        controlaEstoque: true,
        nome: p.nome,
      });
      if (saldoPrevisto < 0) {
        negativos.push({ produtoId: p.id, nome: p.nome, saldoPrevisto });
      }
    }
    return { porProduto, negativos };
  }
  private async percentualBaseRtVenda(empresaId: string): Promise<number> {
    const emp = this.platform?.empresa
      ? await this.platform.empresa.findUnique({
          where: { id: empresaId },
          select: { configuracoes: true },
        })
      : null;
    return lerPercentualBaseRtVenda(emp?.configuracoes);
  }
  /**
   * Base = % da venda (empresa) sobre o total do pedido.
   * RT% = rtNegocio snapshot, não rtPadrao atual. Até 2 linhas (parceiro + parceiro2).
   */
  private preverComissoes(
    oportunidade: {
      parceiroId: string | null;
      rtNegocio: Prisma.Decimal | number | null;
      parceiro2Id?: string | null;
      rtNegocio2?: Prisma.Decimal | number | null;
    },
    totalPedido: number,
    percentualBaseRtVenda: number = PERCENTUAL_BASE_RT_VENDA_PADRAO,
  ) {
    const base = arredondarDinheiro(
      baseCalculoRtSobreVenda(totalPedido, percentualBaseRtVenda),
    );
    const linhas: Array<{
      parceiroId: string;
      rtPercentual: number;
      baseCalculo: number;
      valorComissao: number;
      status: typeof StatusComissaoPedido.A_PAGAR;
      baseOrigem: 'TOTAL_PEDIDO';
      percentualBaseRtVenda: number;
    }> = [];
    const slots: Array<{
      id: string | null | undefined;
      rt: Prisma.Decimal | number | null | undefined;
    }> = [
      { id: oportunidade.parceiroId, rt: oportunidade.rtNegocio },
      { id: oportunidade.parceiro2Id, rt: oportunidade.rtNegocio2 },
    ];
    for (const slot of slots) {
      if (!slot.id) continue;
      const rt = Number(slot.rt ?? 0);
      if (!(rt > 0)) continue;
      linhas.push({
        parceiroId: slot.id,
        rtPercentual: rt,
        baseCalculo: base,
        valorComissao: arredondarDinheiro((base * rt) / 100),
        status: StatusComissaoPedido.A_PAGAR,
        baseOrigem: 'TOTAL_PEDIDO',
        percentualBaseRtVenda,
      });
    }
    return linhas;
  }
  private async criarChecklist(tx: Tx, empresaId: string, pedidoId: string) {
    await tx.checklistItemPedido.create({
      data: {
        empresaId,
        pedidoId,
        tipo: TipoChecklistPedido.PAGAMENTO_RECEBIDO,
        aplicavel: true,
        concluido: false,
      },
    });
  }
  /**
   * pré-venda é derivada dos ORCs abertos. Com pedido e sem ORC aberto,
   * o negócio some da pré-venda; não usamos etapa PEDIDO_CONFIRMADO no funil do negócio
   * (essa coluna é do card de pedido). Se ainda houver ORC aberto, garante Orçamento em aberto.
   */
  private async sincronizarEtapaAposConversao(
    tx: Tx,
    empresaId: string,
    oportunidade: {
      id: string;
      etapaId: string;
      etapa: {
        id: string;
        nome: string;
      };
    },
    usuarioId: string,
  ) {
    const abertos = await tx.orcamento.count({
      where: {
        empresaId,
        oportunidadeId: oportunidade.id,
        status: {
          in: [StatusOrcamento.RASCUNHO, StatusOrcamento.ENVIADO, StatusOrcamento.ACEITO],
        },
      },
    });
    if (abertos === 0) return;
    const etapa = await tx.etapaFunil.findFirst({
      where: {
        empresaId,
        chaveSistema: ChaveEtapaSistema.ORCAMENTO_EM_ABERTO,
        ativo: true,
      },
    });
    if (!etapa || etapa.id === oportunidade.etapaId) return;
    await tx.oportunidade.update({
      where: { id: oportunidade.id },
      data: { etapaId: etapa.id },
    });
    await tx.historicoEtapaOportunidade.create({
      data: {
        empresaId,
        oportunidadeId: oportunidade.id,
        etapaId: etapa.id,
        etapaNome: etapa.nome,
        etapaAnteriorId: oportunidade.etapaId,
        etapaAnteriorNome: oportunidade.etapa.nome,
        origem: OrigemHistoricoEtapa.MANUAL,
        usuarioId,
      },
    });
  }
  private serializarPedido(
    pedido: Prisma.PedidoGetPayload<{
      include: typeof INCLUDE_COMPLETO;
    }>,
  ) {
    const pagamentos = pedido.pagamentos ?? [];
    const valorRecebido = arredondarDinheiro(
      pagamentos
        .filter((p) => p.status === StatusPagamentoPedido.RECEBIDO)
        .reduce((a, p) => a + Number(p.valor), 0),
    );
    const total = arredondarDinheiro(pedido.total);
    const itemPago = (pedido.checklist ?? []).find(
      (c) => c.tipo === TipoChecklistPedido.PAGAMENTO_RECEBIDO && c.aplicavel,
    );
    return {
      ...pedido,
      checklist: apresentarChecklistPedido(pedido.checklist ?? []),
      valorRecebido,
      valorAReceber: arredondarDinheiro(total - valorRecebido),
      clientePagou: itemPago ? itemPago.concluido : true,
      itemPagamentoId: itemPago?.id ?? null,
      pagamentos: pagamentos.map((p) => ({
        ...p,
        valor: Number(p.valor),
      })),
      comissoes: (pedido.comissoes ?? []).map((c) => ({
        ...c,
        rtPercentual: Number(c.rtPercentual),
        baseCalculo: Number(c.baseCalculo),
        valorComissao: Number(c.valorComissao),
      })),
      /** Compat: primeira comissão (legado UI/testes). */
      comissao: pedido.comissoes?.[0]
        ? {
            ...pedido.comissoes[0],
            rtPercentual: Number(pedido.comissoes[0].rtPercentual),
            baseCalculo: Number(pedido.comissoes[0].baseCalculo),
            valorComissao: Number(pedido.comissoes[0].valorComissao),
          }
        : null,
    };
  }
  private serializarPedidoLista(
    pedido: Prisma.PedidoGetPayload<{
      include: typeof INCLUDE_COMPLETO;
    }> & {
      oportunidade?: {
        id: string;
        codigo: string;
        titulo: string;
        responsavelId: string | null;
        contato: {
          id: string;
          nome: string;
        } | null;
      } | null;
    },
  ) {
    const base = this.serializarPedido(pedido);
    const opp = pedido.oportunidade;
    return {
      ...base,
      oportunidadeId: opp?.id ?? pedido.oportunidadeId,
      negocioCodigo: opp?.codigo ?? null,
      negocioTitulo: opp?.titulo ?? null,
      clienteNome: opp?.contato?.nome ?? null,
    };
  }
  private async reservarNumero(tx: Tx, empresaId: string): Promise<string> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtext(${`${empresaId}:pedido-numero`}))
    `;
    const lista = await tx.pedido.findMany({
      where: { empresaId, numero: { startsWith: 'PED-' } },
      select: { numero: true },
    });
    let max = 0;
    for (const p of lista) {
      const m = /^PED-(\d+)$/.exec(p.numero);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `PED-${String(max + 1).padStart(4, '0')}`;
  }
}
/** Reexport para testes unitários de modelos. */
export { montarLinhasPagamento, arredondarDinheiro };
