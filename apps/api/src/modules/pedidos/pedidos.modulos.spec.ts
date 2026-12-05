import { describe, expect, it, vi } from 'vitest';
import {
  normalizarModulosEmpresa,
  resolverPermissoes,
  type ModulosEmpresa,
} from '@arcco/contratos';
import { PedidosService } from './pedidos.service';
function montar(
  modulos: Partial<ModulosEmpresa>,
  origem: {
    produtoId?: string;
    parceiroId?: string;
  } = {},
) {
  const checklist: any[] = [];
  const pagamentos: any[] = [];
  let pedido: any;
  const orcamento = {
    id: 'orc',
    empresaId: 'a',
    oportunidadeId: 'neg',
    numero: 'ORC-0001',
    status: 'RASCUNHO',
    total: 100,
    subtotal: 100,
    descontoValor: 0,
    itens: [
      {
        nome: 'Serviço avulso',
        produtoId: origem.produtoId ?? null,
        quantidade: 1,
        precoUnitario: 100,
        totalLinha: 100,
        unidade: 'un',
        ordem: 0,
      },
    ],
  };
  const oportunidade = {
    id: 'neg',
    etapaId: 'aberto',
    etapa: { id: 'aberto', nome: 'Orçamento em aberto' },
    parceiroId: origem.parceiroId ?? null,
    rtNegocio: 10,
  };
  const tx: any = {
    $executeRaw: vi.fn(),
    orcamento: {
      findFirst: vi.fn(async () => orcamento),
      findMany: vi.fn(async () => []),
      update: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(async () => 0),
    },
    oportunidade: { findFirst: vi.fn(async () => oportunidade) },
    pedido: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      create: vi.fn(
        async ({ data }: any) => (pedido = { ...data, id: 'ped', itens: data.itens.create }),
      ),
      findFirstOrThrow: vi.fn(async () => ({ ...pedido, checklist, pagamentos, comissoes: [] })),
    },
    historicoFasePedido: { create: vi.fn() },
    checklistItemPedido: { create: vi.fn(async ({ data }: any) => checklist.push(data)) },
    pagamentoPedido: { create: vi.fn(async ({ data }: any) => pagamentos.push(data)) },
    comissaoPedido: { create: vi.fn() },
  };
  tx.$transaction = vi.fn(async (fn: any) => fn(tx));
  const produtos = {
    baixarPorPedido: vi.fn(async () => ({ separacao: [], compra: [], estornos: [] })),
  };
  const permissoes = {
    resolver: vi.fn(async () =>
      resolverPermissoes({
        perfil: 'PROPRIETARIO',
        concedidas: [],
        modulos: normalizarModulosEmpresa(modulos),
      }),
    ),
  };
  const servico = new PedidosService(
    tx,
    permissoes as never,
    produtos as never,
    { registrar: vi.fn() } as never,
  );
  return { servico, tx, produtos };
}
describe('conversão de pedido respeita os módulos sem bloquear o core avulso', () => {
  const ator = { id: 'dono', perfil: 'PROPRIETARIO' };
  const dto = { orcamentoId: 'orc', modeloPagamento: 'PIX_AVISTA' as const };
  it.each([false, true])(
    'pedido avulso com Fiscal %s só exige NF-e quando o módulo estava ligado',
    async (fiscal) => {
      const { servico } = montar({ fiscal, parceiros: false, estoque: false });
      const pedido = await servico.converter('a', dto, ator);
      expect(pedido.numero).toBe('PED-0001');
      void fiscal;
      expect(pedido.checklist.map((i: { tipo: string }) => i.tipo)).toEqual(['PAGAMENTO_RECEBIDO']);
    },
  );
  it.each([{ produtoId: 'spot' }, { parceiroId: 'arquiteto' }])(
    'não movimenta módulos desligados referenciados por orçamento antigo: %j',
    async (origem) => {
      const { servico, tx, produtos } = montar({ estoque: false, parceiros: false }, origem);
      await expect(servico.converter('a', dto, ator)).rejects.toMatchObject({ status: 403 });
      await expect(servico.previsualizarConversao('a', 'orc', ator)).rejects.toMatchObject({
        status: 403,
      });
      expect(tx.pedido.create).not.toHaveBeenCalled();
      expect(produtos.baixarPorPedido).not.toHaveBeenCalled();
      expect(tx.comissaoPedido.create).not.toHaveBeenCalled();
    },
  );
});
