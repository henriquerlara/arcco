import type { ParametrosPaginacao, RespostaPaginada } from '@/types';
import { desembrulhar, http } from './http';

export type PreviewConversao = {
  orcamento: {
    id: string;
    numero: string;
    status: string;
    total: number;
    subtotal: number;
    itens: Array<{
      id: string;
      produtoId: string | null;
      nome: string;
      quantidade: number;
      precoUnitario: number;
      desconto: number;
      totalLinha: number;
      controlaEstoque: boolean;
      saldoAtual: number | null;
      saldoPrevisto: number | null;
      negativoPrevisto: boolean;
    }>;
  };
  outrosOrcamentosAbertos: Array<{
    id: string;
    numero: string;
    status: string;
    total: number;
  }>;
  /** % da venda usada como base do RT (parâmetro da empresa; só leitura). */
  percentualBaseRtVenda?: number;
  comissoes?: Array<{
    parceiroId: string;
    rtPercentual: number;
    baseCalculo: number;
    valorComissao: number;
    baseOrigem: string;
    percentualBaseRtVenda?: number;
  }>;
  /** Compat: primeira comissão. */
  comissao: {
    parceiroId: string;
    rtPercentual: number;
    baseCalculo: number;
    valorComissao: number;
    baseOrigem: string;
    percentualBaseRtVenda?: number;
  } | null;
  avisosEstoqueNegativo: Array<{ produtoId: string; nome: string; saldoPrevisto: number }>;
};

export type ChecklistItemPedido = {
  id: string;
  tipo: string;
  rotulo: string;
  aplicavel: boolean;
  automatico: boolean;
  concluido: boolean;
  concluidoEm?: string | null;
  ordem: number;
};

export type FaseKanbanPedidoManual =
  | 'PEDIDO_CONFIRMADO'
  | 'EM_SEPARACAO'
  | 'PRONTO_ENTREGA'
  | 'ENTREGUE'
  | 'PEDIDO_FINALIZADO';

export type HistoricoFasePedido = {
  id: string;
  faseAnterior: string | null;
  faseNova: string;
  rotuloAnterior: string | null;
  rotuloNova: string;
  origem: string;
  usuarioId: string | null;
  motivo: string | null;
  retrocesso: boolean;
  criadoEm: string;
};

export type Pedido = {
  id: string;
  numero: string;
  status: string;
  total: number;
  faseKanban?: string | null;
  oportunidadeId?: string;
  negocioCodigo?: string | null;
  negocioTitulo?: string | null;
  clienteNome?: string | null;
  valorRecebido?: number;
  valorAReceber?: number;
  clientePagou?: boolean;
  itemPagamentoId?: string | null;
  canceladoEm?: string | null;
  motivoCancelamento?: string | null;
  avisoPagamento?: { soma: number; totalPedido: number; diferenca: number } | null;
  alertaPagamentosRecebidos?: { valorRecebido: number; mensagem: string } | null;
  alertaComissaoPaga?: { mensagem: string } | null;
  pagamentos?: Array<Record<string, unknown>>;
  comissoes?: Array<Record<string, unknown>>;
  comissao?: Record<string, unknown> | null;
  checklist?: ChecklistItemPedido[];
  criadoEm?: string;
};

export type FiltrosPedido = ParametrosPaginacao & {
  responsavelId?: string;
  faseKanban?: string;
  status?: string;
};

export const servicoPedidos = {
  listar(filtros: FiltrosPedido = {}): Promise<RespostaPaginada<Pedido>> {
    return http.get<RespostaPaginada<Pedido>>('/pedidos', { ...filtros });
  },
  async previsualizarConversao(orcamentoId: string): Promise<PreviewConversao> {
    return desembrulhar<PreviewConversao>(
      await http.get(`/pedidos/conversao/previsualizar/${orcamentoId}`),
    );
  },
  async converter(dados: {
    orcamentoId: string;
    modeloPagamento: string;
    parcelas?: number;
    percentualSinal?: number;
    vencimentosBoletos?: string[];
    linhasPersonalizadas?: Array<{
      forma: string;
      valor: number;
      vencimentoEm?: string | null;
      recebido?: boolean;
    }>;
    orcamentosSubstituirIds?: string[];
  }): Promise<Pedido> {
    return desembrulhar<Pedido>(await http.post('/pedidos/converter', dados));
  },
  async listarPorOportunidade(oportunidadeId: string): Promise<Pedido[]> {
    return desembrulhar<Pedido[]>(await http.get(`/pedidos/oportunidade/${oportunidadeId}`));
  },
  async obter(id: string): Promise<Pedido> {
    return desembrulhar<Pedido>(await http.get(`/pedidos/${id}`));
  },
  async cancelar(
    id: string,
    dados: { motivo: string; confirmar: true },
  ): Promise<Pedido> {
    return desembrulhar<Pedido>(await http.post(`/pedidos/${id}/cancelar`, dados));
  },
  async moverKanban(
    id: string,
    faseKanban: FaseKanbanPedidoManual,
    opcoes?: {
      permitirRetrocesso?: boolean;
      marcarPago?: boolean;
      confirmarAvisos?: boolean;
    },
  ): Promise<Pedido> {
    return desembrulhar<Pedido>(
      await http.post(`/pedidos/${id}/mover-kanban`, {
        faseKanban,
        ...(opcoes?.permitirRetrocesso ? { permitirRetrocesso: true } : {}),
        ...(opcoes?.marcarPago ? { marcarPago: true } : {}),
        ...(opcoes?.confirmarAvisos ? { confirmarAvisos: true } : {}),
      }),
    );
  },
  async historicoFases(pedidoId: string): Promise<HistoricoFasePedido[]> {
    return desembrulhar<HistoricoFasePedido[]>(
      await http.get(`/pedidos/${pedidoId}/historico-fases`),
    );
  },
  async marcarChecklist(
    pedidoId: string,
    itemId: string,
    concluido: boolean,
  ): Promise<Pedido> {
    return desembrulhar<Pedido>(
      await http.patch(`/pedidos/${pedidoId}/checklist/${itemId}`, { concluido }),
    );
  },
  async marcarComissaoPaga(
    pedidoId: string,
    opts: { formaPagamento?: string; comissaoId?: string } = {},
  ): Promise<Pedido> {
    return desembrulhar<Pedido>(
      await http.post(`/pedidos/${pedidoId}/comissao/pagar`, opts),
    );
  },
  async marcarPagamentoRecebido(
    pedidoId: string,
    pagamentoId: string,
    recebidoEm?: string,
  ): Promise<unknown> {
    return desembrulhar(
      await http.patch(`/pedidos/${pedidoId}/pagamentos/${pagamentoId}/receber`, {
        ...(recebidoEm ? { recebidoEm } : {}),
      }),
    );
  },
};
