import { TipoChecklistPedido } from './enums/index.js';

/** Metadados do único item operacional. Fase, nota e comissão ficam nos próprios registros. */
export const METADADOS_CHECKLIST_PEDIDO = {
  PAGAMENTO_RECEBIDO: { rotulo: 'Pagamento recebido', automatico: false, ordem: 0 },
} as const satisfies Record<
  TipoChecklistPedido,
  { rotulo: string; automatico: boolean; ordem: number }
>;

export function apresentarChecklistPedido<T extends { tipo: TipoChecklistPedido }>(
  itens: readonly T[],
) {
  return itens
    .map((item) => ({ ...item, ...METADADOS_CHECKLIST_PEDIDO[item.tipo] }))
    .sort((a, b) => a.ordem - b.ordem);
}
