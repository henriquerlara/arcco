import { Injectable, Logger } from '@nestjs/common';
import {
  lerDiasOrcamentoSemMovimentacao,
  referenciaSemMovimentacaoOrc,
  StatusOrcamento,
  TipoAtividade,
  TipoEtapaFunil,
  tituloFollowUpOrc,
} from '@arcco/contratos';
import { PlatformPrismaService } from '../../database/platform-prisma.service';
import { PrismaService } from '../../database/prisma.service';
import { EventosService } from '../eventos/eventos.service';
@Injectable()
export class FollowUpsService {
  private readonly logger = new Logger('FollowUps');
  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformPrismaService,
    private readonly eventos: EventosService,
  ) {}
  /** Rotina única de acompanhamento de orçamentos do dashboard e scheduler. */
  async garantirParaEmpresa(empresaId: string, agora = new Date()) {
    return this.garantirFollowUpsOrcamentoComercial(empresaId, agora);
  }
  /**
   * ORC ENVIADO sem movimentação há X dias.
   * Relógio: enviadoEm (fallback atualizadoEm). Dedup por NEG.
   * Não regenera na mesma “onda” após conclusão (concluidaEm >= ref. do ORC).
   */
  async garantirFollowUpsOrcamentoComercial(empresaId: string, agora = new Date()) {
    const empresa = await this.platform.empresa.findUnique({
      where: { id: empresaId },
      select: { configuracoes: true },
    });
    const dias = lerDiasOrcamentoSemMovimentacao(empresa?.configuracoes);
    const limite = new Date(agora.getTime() - dias * 86400000);
    const sincronizar: string[] = [];
    const resultado = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${`${empresaId}:follow-up-orc`}))
      `;
      const orcs = await tx.orcamento.findMany({
        where: {
          empresaId,
          status: StatusOrcamento.ENVIADO,
          OR: [{ enviadoEm: { lte: limite } }, { enviadoEm: null, atualizadoEm: { lte: limite } }],
        },
        select: {
          id: true,
          numero: true,
          enviadoEm: true,
          atualizadoEm: true,
          oportunidadeId: true,
          oportunidade: {
            select: {
              id: true,
              codigo: true,
              contatoId: true,
              responsavelId: true,
              fechadaEm: true,
              etapa: { select: { tipo: true } },
            },
          },
        },
        take: 200,
      });
      const porNegocio = new Map<string, (typeof orcs)[number]>();
      for (const orc of orcs) {
        const opp = orc.oportunidade;
        if (!opp || opp.fechadaEm || opp.etapa.tipo === TipoEtapaFunil.PERDIDA) continue;
        const ref = referenciaSemMovimentacaoOrc(orc);
        if (!ref || ref > limite) continue;
        const atual = porNegocio.get(opp.id);
        if (!atual) {
          porNegocio.set(opp.id, orc);
          continue;
        }
        const refAtual = referenciaSemMovimentacaoOrc(atual)!;
        if (ref < refAtual) porNegocio.set(opp.id, orc);
      }
      if (porNegocio.size === 0) return { criados: 0, dias };
      const fallback =
        (
          await this.platform.usuario.findFirst({
            where: { empresaId, ativo: true },
            orderBy: { criadoEm: 'asc' },
            select: { id: true },
          })
        )?.id ?? null;
      let criados = 0;
      const vencimento = new Date(agora);
      vencimento.setHours(9, 0, 0, 0);
      for (const [oportunidadeId, orc] of porNegocio) {
        const opp = orc.oportunidade!;
        const pendente = await tx.atividade.findFirst({
          where: {
            empresaId,
            oportunidadeId,
            concluida: false,
            tipo: TipoAtividade.FOLLOW_UP,
          },
          select: { id: true },
        });
        if (pendente) continue;
        const ref = referenciaSemMovimentacaoOrc(orc)!;
        const jaTratado = await tx.atividade.findFirst({
          where: {
            empresaId,
            oportunidadeId,
            tipo: TipoAtividade.FOLLOW_UP,
            concluida: true,
            concluidaEm: { gte: ref },
            titulo: { startsWith: 'Follow-up ORC' },
          },
          select: { id: true },
        });
        if (jaTratado) continue;
        const responsavelId = opp.responsavelId ?? fallback;
        if (!responsavelId) continue;
        await tx.atividade.create({
          data: {
            empresaId,
            tipo: TipoAtividade.FOLLOW_UP,
            titulo: tituloFollowUpOrc(opp.codigo, orc.numero),
            descricao: `Orçamento ${orc.numero} enviado sem movimentação há mais de ${dias} dia(s). Retome o contato.`,
            vencimento,
            responsavelId,
            oportunidadeId,
            contatoId: opp.contatoId,
          },
        });
        sincronizar.push(oportunidadeId);
        criados += 1;
      }
      return { criados, dias };
    });
    for (const id of sincronizar) {
      await this.eventos.sincronizarProximaAcao(empresaId, id);
    }
    return resultado;
  }
  /** Scheduler: percorre empresas comerciais ativas. */
  async processarTodas(agora = new Date()) {
    const empresas = await this.platform.empresa.findMany({
      where: { ativa: true },
      select: { id: true },
      take: 500,
    });
    let criados = 0;
    for (const emp of empresas) {
      try {
        const r = await this.garantirParaEmpresa(emp.id, agora);
        criados += r.criados ?? 0;
      } catch (erro) {
        this.logger.warn(`Follow-up empresa ${emp.id}: ${(erro as Error).message}`);
      }
    }
    return { criados, empresas: empresas.length };
  }
}
