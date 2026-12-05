import type { PermissaoComercial } from './permissoes-comerciais.js';

export const ModuloEmpresa = {
  CORE: 'core', AGENDA: 'agenda', CLIENTES: 'clientes', PARCEIROS: 'parceiros',
  ESTOQUE: 'estoque', FISCAL: 'fiscal', WHATSAPP: 'whatsapp', CONFIG_AVANCADA: 'config_avancada',
} as const;
export type ModuloEmpresa = (typeof ModuloEmpresa)[keyof typeof ModuloEmpresa];
export type ModulosEmpresa = Record<ModuloEmpresa, boolean>;
export const MODULOS_EMPRESA = Object.values(ModuloEmpresa);
export const ROTULOS_MODULOS_EMPRESA: Record<ModuloEmpresa, string> = {
  core: 'Negócios, orçamentos e pedidos', agenda: 'Agenda', clientes: 'Clientes',
  parceiros: 'Parceiros e comissões', estoque: 'Produtos, estoque e fornecedores', fiscal: 'Fiscal / NF-e',
  whatsapp: 'WhatsApp', config_avancada: 'Configurações avançadas',
};
const PADRAO: ModulosEmpresa = {
  core: true, agenda: true, clientes: true, parceiros: true, estoque: true,
  fiscal: false, whatsapp: false, config_avancada: true,
};
/** Somente booleanos e chaves conhecidas. Core nunca pode ser desativado. */
export function normalizarModulosEmpresa(valor?: unknown): ModulosEmpresa {
  const origem = valor && typeof valor === 'object' && !Array.isArray(valor)
    ? valor as Record<string, unknown> : {};
  return Object.fromEntries(MODULOS_EMPRESA.map((m) => [m,
    m === 'core' ? true : typeof origem[m] === 'boolean' ? origem[m] : PADRAO[m],
  ])) as ModulosEmpresa;
}
export function empresaTemModulo(modulos: unknown, modulo: ModuloEmpresa): boolean {
  return normalizarModulosEmpresa(modulos)[modulo];
}
export const MODULO_PARA_PERMISSOES: Record<ModuloEmpresa, readonly PermissaoComercial[]> = {
  // Preço e condição comercial pertencem também ao orçamento, mesmo sem catálogo de estoque.
  core: ['ABA_VISAO_GERAL', 'ABA_NEGOCIOS', 'ABA_CONFIGURACOES', 'CONVERTER_PEDIDO',
    'CANCELAR_PEDIDO', 'EXCLUIR_ORCAMENTO_RASCUNHO', 'VER_NEGOCIOS_TODOS', 'VER_FATURAMENTO',
    'VER_CUSTOS', 'ALTERAR_PRECO'],
  agenda: ['ABA_AGENDA', 'ESCOPO_AGENDA_TODAS', 'ESCOPO_AGENDA_PROPRIAS', 'ESCOPO_AGENDA_ENTREGAS'],
  clientes: ['ABA_CLIENTES', 'EXCLUIR_CLIENTE'],
  parceiros: ['ABA_PARCEIROS', 'VER_COMISSOES', 'VER_PAGAMENTOS'],
  estoque: ['ABA_ESTOQUE', 'AJUSTAR_ESTOQUE', 'IMPORTAR_XML', 'EXCLUIR_PRODUTO', 'VER_CUSTOS', 'ALTERAR_PRECO'],
  fiscal: ['ABA_FISCAL', 'EMITIR_NF', 'CANCELAR_NF', 'CARTA_CORRECAO'],
  whatsapp: [], config_avancada: [],
};
export function permissoesDoTeto(modulos?: unknown): ReadonlySet<PermissaoComercial> {
  const ativos = normalizarModulosEmpresa(modulos);
  return new Set(MODULOS_EMPRESA.flatMap((m) => ativos[m] ? [...MODULO_PARA_PERMISSOES[m]] : []));
}
export const MODULO_PARA_ITENS_NAV: Record<ModuloEmpresa, readonly string[]> = {
  core: ['dashboard', 'pipeline', 'configuracoes'], agenda: ['agenda'], clientes: ['clientes', 'contatos'],
  parceiros: ['parceiros'], estoque: ['produtos', 'estoque', 'fornecedores'], fiscal: ['fiscal'],
  whatsapp: ['conversas'], config_avancada: [],
};
export const MODULO_PARA_ROTAS: Record<ModuloEmpresa, readonly string[]> = {
  core: ['dashboard', 'pipeline', 'oportunidade-detalhe', 'config-empresa', 'config-equipe', 'config-parametros', 'config-auditoria'],
  agenda: ['agenda'], clientes: ['clientes', 'cliente-detalhe', 'contatos', 'contato-detalhe'],
  parceiros: ['parceiros', 'parceiro-detalhe'], estoque: ['produtos', 'produto-detalhe', 'estoque', 'estoque-detalhe', 'fornecedores'],
  fiscal: ['fiscal', 'fiscal-notas-entrada', 'config-fiscal'], whatsapp: ['conversas', 'config-whatsapp', 'config-chatbot'],
  config_avancada: ['config-funil', 'config-campos', 'config-categorias'],
};
export function moduloDaRota(nome?: string | null): ModuloEmpresa | undefined {
  return MODULOS_EMPRESA.find((m) => nome && MODULO_PARA_ROTAS[m].includes(nome));
}
export function moduloDoItemNav(id: string): ModuloEmpresa | undefined {
  return MODULOS_EMPRESA.find((m) => MODULO_PARA_ITENS_NAV[m].includes(id));
}
/** Links contextuais/dashboard usam o mesmo catálogo, sem depender do router Vue. */
export function moduloDoCaminhoWeb(caminho: string): ModuloEmpresa | undefined {
  const path = caminho.split('?')[0] ?? '';
  if (/^\/app\/configuracoes\/(funil|campos|categorias)(\/|$)/.test(path)) return 'config_avancada';
  if (/^\/app\/configuracoes\/fiscal(\/|$)/.test(path)) return 'fiscal';
  if (/^\/app\/(conversas|configuracoes\/(whatsapp|chatbot))(\/|$)/.test(path)) return 'whatsapp';
  const segmento = path.split('/')[2];
  return segmento ? moduloDoItemNav(segmento) : undefined;
}
