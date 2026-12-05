import { empresaTemModulo, moduloDoItemNav } from './modulos-empresa.js';
import { ABA_POR_ITEM_NAV, type PermissaoComercial } from './permissoes-comerciais.js';

export interface ItemNavegacaoComercial {
  id: string;
  rotulo: string;
  rota: string;
}

/** Rotas indisponíveis no shell comercial atual. */
export const ROTAS_OCULTAS_COMERCIAL = [
  'conversas',
  'obras',
  'obra-detalhe',
  'config-whatsapp',
  'config-chatbot',
] as const;

export type RotaOcultaComercial = (typeof ROTAS_OCULTAS_COMERCIAL)[number];

const ROTAS_OCULTAS = new Set<string>(ROTAS_OCULTAS_COMERCIAL);

/** Rotas do produto legado (conversas/obras/WhatsApp) ficam fora do shell comercial. */
export function rotaComercialIndisponivel(nomeRota: string | null | undefined): boolean {
  if (!nomeRota) return false;
  return ROTAS_OCULTAS.has(nomeRota);
}

/**
 * Menu do shell comercial (único). Com `chavesComerciais`, filtra por ABA_* (26b).
 * `null` = sem filtro de aba (sessão aberta / legado de permissões).
 */
export function itensNavegacaoComercial(opcoes: {
  modulos?: unknown;
  podeCatalogo: boolean;
  podeConfigurar: boolean;
  /** null = sem filtro de aba. Array = chaves efetivas da sessão. */
  chavesComerciais?: readonly string[] | null;
}): ItemNavegacaoComercial[] {
  const itens: ItemNavegacaoComercial[] = [
    { id: 'dashboard', rotulo: 'Visão geral', rota: '/app/dashboard' },
    { id: 'pipeline', rotulo: 'Negócios', rota: '/app/pipeline' },
    { id: 'agenda', rotulo: 'Agenda', rota: '/app/agenda' },
    { id: 'clientes', rotulo: 'Clientes', rota: '/app/clientes' },
    { id: 'parceiros', rotulo: 'Parceiros', rota: '/app/parceiros' },
  ];
  if (opcoes.podeCatalogo) {
    itens.push(
      { id: 'produtos', rotulo: 'Produtos', rota: '/app/produtos' },
      { id: 'estoque', rotulo: 'Estoque', rota: '/app/estoque' },
      { id: 'fornecedores', rotulo: 'Fornecedores', rota: '/app/fornecedores' },
      { id: 'fiscal', rotulo: 'Fiscal', rota: '/app/fiscal' },
    );
  }
  if (opcoes.podeConfigurar) {
    itens.push({
      id: 'configuracoes',
      rotulo: 'Configurações',
      rota: '/app/configuracoes/empresa',
    });
  }
  const chaves = opcoes.chavesComerciais;
  const set = chaves == null ? null : new Set(chaves);
  return itens.filter((item) => {
    const modulo = moduloDoItemNav(item.id);
    if (modulo && !empresaTemModulo(opcoes.modulos, modulo)) return false;
    const aba = ABA_POR_ITEM_NAV[item.id] as PermissaoComercial | undefined;
    if (!aba) return true;
    return set == null || set.has(aba);
  });
}
