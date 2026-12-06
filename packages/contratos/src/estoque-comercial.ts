/** Status da seção 7.11 (COMERCIAL). Precedência: a comprar → baixo → ok. */
export const StatusEstoqueComercial = {
  A_COMPRAR: 'A_COMPRAR',
  BAIXO: 'BAIXO',
  OK: 'OK',
} as const;

export type StatusEstoqueComercial =
  (typeof StatusEstoqueComercial)[keyof typeof StatusEstoqueComercial];

export const STATUS_ESTOQUE_COMERCIAL_ROTULOS: Record<StatusEstoqueComercial, string> = {
  A_COMPRAR: 'A comprar',
  BAIXO: 'Baixo',
  OK: 'OK',
};

export function statusEstoqueComercial(produto: {
  estoqueAtual: number;
  estoqueMinimo: number;
  /** @deprecated Ignorado — todo produto controla estoque. */
  controlaEstoque?: boolean;
}): StatusEstoqueComercial {
  if (produto.estoqueAtual < 0) return StatusEstoqueComercial.A_COMPRAR;
  if (produto.estoqueAtual <= produto.estoqueMinimo) return StatusEstoqueComercial.BAIXO;
  return StatusEstoqueComercial.OK;
}

/**
 * Valor total do estoque em custo: saldo positivo × custo médio ponderado.
 * Sem média conhecida → null. Saldo ≤ 0 → 0 (nada em estoque para valorizar).
 */
export function valorEstoqueTotal(
  estoqueAtual: number,
  custoMedio: number | null | undefined,
): number | null {
  if (custoMedio == null || !Number.isFinite(custoMedio)) return null;
  if (!Number.isFinite(estoqueAtual)) return null;
  if (estoqueAtual <= 0) return 0;
  return Math.round(estoqueAtual * custoMedio * 100) / 100;
}

/** Impacto em R$ de uma movimentação pelo custo unitário (média na saída). */
export function valorMovimentacaoCusto(
  quantidade: number,
  precoUnitarioCusto: number | null | undefined,
): number | null {
  if (precoUnitarioCusto == null || !Number.isFinite(precoUnitarioCusto)) return null;
  if (!Number.isFinite(quantidade)) return null;
  return Math.round(Math.abs(quantidade) * precoUnitarioCusto * 100) / 100;
}

/**
 * Preço sugerido (exibição): último preço × (1+IPI%) × (1+ST%) × margem.
 * Não inventa último preço nem margem. IPI/ST ausentes contam como zero.
 * Arredonda a 2 casas. Não persiste.
 */
export function calcularPrecoSugerido(entrada: {
  ultimoPreco: number | null | undefined;
  ipiPercentual?: number | null;
  aliquotaStPercentual?: number | null;
  margem?: number | null;
}): number | null {
  if (entrada.ultimoPreco == null || !Number.isFinite(entrada.ultimoPreco)) return null;
  if (entrada.margem == null || !Number.isFinite(entrada.margem) || entrada.margem <= 0) {
    return null;
  }
  const ipi =
    entrada.ipiPercentual != null && Number.isFinite(entrada.ipiPercentual)
      ? entrada.ipiPercentual
      : 0;
  const st =
    entrada.aliquotaStPercentual != null && Number.isFinite(entrada.aliquotaStPercentual)
      ? entrada.aliquotaStPercentual
      : 0;
  const bruto = entrada.ultimoPreco * (1 + ipi / 100) * (1 + st / 100) * entrada.margem;
  return Math.round(bruto * 100) / 100;
}
