import {
  ChaveEtapaSistema,
  COLUNAS_POS_VENDA,
  COLUNAS_PRE_VENDA,
  FaseKanbanPedido,
  MOTIVOS_PERDA_PADRAO,
  StatusOrcamento,
  StatusPedido,
  TipoEtapaFunil,
} from '@arcco/contratos';
import { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient | Prisma.DefaultPrismaClient;

const ORCS_ABERTOS: StatusOrcamento[] = [
  StatusOrcamento.RASCUNHO,
  StatusOrcamento.ENVIADO,
  StatusOrcamento.ACEITO,
];

const ETAPAS_PRE: Array<{
  chave: string;
  nome: string;
  ordem: number;
  tipo: TipoEtapaFunil;
}> = [
  {
    chave: ChaveEtapaSistema.NOVO_CONTATO,
    nome: 'Novo contato',
    ordem: 1,
    tipo: TipoEtapaFunil.ABERTA,
  },
  {
    chave: ChaveEtapaSistema.ORCAMENTO_EM_ABERTO,
    nome: 'Orçamento em aberto',
    ordem: 2,
    tipo: TipoEtapaFunil.ABERTA,
  },
  { chave: ChaveEtapaSistema.PERDIDO, nome: 'Perdido', ordem: 3, tipo: TipoEtapaFunil.PERDIDA },
];

/** Garante etapas pré-venda Comercial sem apagar etapas legadas. */
export async function garantirEtapasComercial(tx: Tx, empresaId: string) {
  for (const e of ETAPAS_PRE) {
    const existe = await tx.etapaFunil.findFirst({
      where: { empresaId, chaveSistema: e.chave },
    });
    if (existe) {
      if (!existe.ativo || existe.nome !== e.nome) {
        await tx.etapaFunil.update({
          where: { id: existe.id },
          data: { ativo: true, nome: e.nome, tipo: e.tipo },
        });
      }
      continue;
    }
    await tx.etapaFunil.create({
      data: {
        empresaId,
        nome: e.nome,
        ordem: e.ordem,
        tipo: e.tipo,
        chaveSistema: e.chave,
        ativo: true,
      },
    });
  }
}

export function motivosPerdaPadrao() {
  return MOTIVOS_PERDA_PADRAO.map((m) => ({ ...m }));
}

export function resolverMotivoPerda(
  entrada: {
    codigoMotivoPerda?: string | null;
    motivoPerda?: string | null;
  },
  catalogo: Array<{
    codigo: string;
    rotulo: string;
    exigeDescricao: boolean;
  }> = motivosPerdaPadrao(),
): { motivo: string; codigo: string } | { erro: string } {
  const codigo = entrada.codigoMotivoPerda ?? null;
  if (!codigo) {
    const texto = entrada.motivoPerda?.trim();
    if (!texto) return { erro: 'Informe o motivo da perda' };
    return { motivo: texto, codigo: 'OUTRO' };
  }
  const def = catalogo.find((m) => m.codigo === codigo);
  if (!def) return { erro: 'Motivo de perda invalido' };
  if (def.exigeDescricao) {
    const texto = entrada.motivoPerda?.trim();
    if (!texto) return { erro: 'Descreva o motivo (Outro)' };
    return { motivo: texto, codigo: def.codigo };
  }
  return { motivo: def.rotulo, codigo: def.codigo };
}

export function colunaPedidoDe(pedido: {
  status: string;
  faseKanban: string | null;
}): string | null {
  if (pedido.status === StatusPedido.CANCELADO) return null;
  if (pedido.status === StatusPedido.FINALIZADO) return ChaveEtapaSistema.PEDIDO_FINALIZADO;
  const fase = pedido.faseKanban || FaseKanbanPedido.PEDIDO_CONFIRMADO;
  if ((COLUNAS_POS_VENDA as readonly string[]).includes(fase)) return fase;
  return ChaveEtapaSistema.PEDIDO_CONFIRMADO;
}

export function temOrcamentoAberto(orcs: Array<{ status: string }>): boolean {
  return orcs.some((o) => ORCS_ABERTOS.includes(o.status as StatusOrcamento));
}

/**
 * Coluna pré-venda derivada: Perdido se etapa PERDIDA;
 * Orçamento em aberto se houver ORC aberto;
 * Novo contato se etapa NOVO_CONTATO ou sem ORC aberto e não perdido.
 * Sem ORC aberto e com pedidos → null (só pós-venda).
 */
export function colunaPreVendaDe(entrada: {
  chaveEtapa: string | null;
  tipoEtapa: string;
  orcs: Array<{ status: string }>;
  temPedidoAtivo: boolean;
}): string | null {
  if (
    entrada.tipoEtapa === TipoEtapaFunil.PERDIDA ||
    entrada.chaveEtapa === ChaveEtapaSistema.PERDIDO
  ) {
    return ChaveEtapaSistema.PERDIDO;
  }
  if (temOrcamentoAberto(entrada.orcs)) {
    return ChaveEtapaSistema.ORCAMENTO_EM_ABERTO;
  }
  if (entrada.temPedidoAtivo) return null;
  return ChaveEtapaSistema.NOVO_CONTATO;
}

export function rotuloColuna(chave: string): string {
  const mapa: Record<string, string> = {
    [ChaveEtapaSistema.NOVO_CONTATO]: 'Novo contato',
    [ChaveEtapaSistema.ORCAMENTO_EM_ABERTO]: 'Orçamento em aberto',
    [ChaveEtapaSistema.PERDIDO]: 'Perdido',
    [ChaveEtapaSistema.PEDIDO_CONFIRMADO]: 'Pedido confirmado',
    [ChaveEtapaSistema.EM_SEPARACAO]: 'Em separação / aguardando compra',
    [ChaveEtapaSistema.PRONTO_ENTREGA]: 'Pronto para entrega',
    [ChaveEtapaSistema.ENTREGUE]: 'Entregue',
    [ChaveEtapaSistema.PEDIDO_FINALIZADO]: 'Finalizado',
  };
  return mapa[chave] ?? chave;
}

/** Ordem linear do funil pós-venda (Finalizado = última coluna lógica). */
export const ORDEM_FASE_PEDIDO_MANUAL = [
  FaseKanbanPedido.PEDIDO_CONFIRMADO,
  FaseKanbanPedido.EM_SEPARACAO,
  FaseKanbanPedido.PRONTO_ENTREGA,
  FaseKanbanPedido.ENTREGUE,
  ChaveEtapaSistema.PEDIDO_FINALIZADO,
] as const;

export function indiceFasePedido(fase: string): number {
  return (ORDEM_FASE_PEDIDO_MANUAL as readonly string[]).indexOf(fase);
}

/** Coluna lógica atual do pedido no funil (Finalizado via status). */
export function colunaLogicaPedido(pedido: { status: string; faseKanban: string | null }): string {
  return colunaPedidoDe(pedido) ?? FaseKanbanPedido.PEDIDO_CONFIRMADO;
}

/** true se destino está antes da origem no funil pós-venda. */
export function ehRetrocessoFasePedido(origem: string, destino: string): boolean {
  const a = indiceFasePedido(origem);
  const b = indiceFasePedido(destino);
  if (a < 0 || b < 0) return false;
  return b < a;
}

/** Pré-venda: Perdido pode receber; reabrir Perdido ou voltar etapa é retrocesso. */
export function ehRetrocessoPreVenda(origem: string, destino: string): boolean {
  if (destino === ChaveEtapaSistema.PERDIDO) return false;
  if (origem === ChaveEtapaSistema.PERDIDO) return true;
  const ordem = [ChaveEtapaSistema.NOVO_CONTATO, ChaveEtapaSistema.ORCAMENTO_EM_ABERTO] as const;
  const a = (ordem as readonly string[]).indexOf(origem);
  const b = (ordem as readonly string[]).indexOf(destino);
  if (a < 0 || b < 0) return false;
  return b < a;
}

export function diasDesde(data: Date | string | null | undefined, agora = new Date()): number {
  if (!data) return 0;
  const d = typeof data === 'string' ? new Date(data) : data;
  return Math.max(0, Math.floor((agora.getTime() - d.getTime()) / 86_400_000));
}

export { COLUNAS_PRE_VENDA, COLUNAS_POS_VENDA, ORCS_ABERTOS };
