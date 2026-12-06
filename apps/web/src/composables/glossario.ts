/**
 * Glossário comercial — textos curtos para AjudaTermo.
 * Chaves estáveis; use em labels/siglas que o usuário pode não conhecer.
 */
export type EntradaGlossario = {
  titulo: string;
  texto: string;
};

export const GLOSSARIO = {
  ipi: {
    titulo: 'IPI',
    texto:
      'Imposto sobre Produtos Industrializados. Percentual aplicado sobre o custo antes do multiplicador de preço: custo × (1 + IPI%).',
  },
  st: {
    titulo: 'ST (Substituição Tributária)',
    texto:
      'ICMS-ST do fornecedor. Percentual sobre o valor já com IPI: custo × (1+IPI%) × (1+ST%) × multiplicador de preço. Sem fornecedor, ST fica 0%.',
  },
  margem: {
    titulo: 'Multiplicador de preço',
    texto:
      'Multiplicador sobre o custo com impostos para chegar ao preço de venda. Ex.: 1,6× = 60% acima do custo tributado. Não é um percentual de margem sobre a venda.',
  },
  custo_base: {
    titulo: 'Custo base',
    texto:
      'Valor de custo usado na fórmula do orçamento. Pode vir do último preço de compra, do custo médio do estoque ou ser informado na hora.',
  },
  ultimo_preco: {
    titulo: 'Último preço',
    texto: 'Último preço unitário de compra/entrada registrado para o produto.',
  },
  custo_medio: {
    titulo: 'Custo médio',
    texto: 'Média ponderada do custo das entradas de estoque ainda refletidas no saldo.',
  },
  rt: {
    titulo: 'RT (Repasse / comissão)',
    texto:
      'Percentual de comissão do parceiro. Incide sobre a fatia da venda definida na empresa (% da venda na base do RT), não necessariamente sobre 100% do pedido. No negócio pode diferir do RT padrão do parceiro.',
  },
  base_rt_venda: {
    titulo: '% da venda na base do RT',
    texto:
      'Fatia do total do pedido usada como base do RT de todos os parceiros. Ex.: 92% — comissão = total × 0,92 × RT%.',
  },
  nfe: {
    titulo: 'NF-e',
    texto: 'Nota Fiscal eletrônica de saída, emitida a partir do pedido para o cliente.',
  },
  ncm: {
    titulo: 'NCM',
    texto:
      'Nomenclatura Comum do Mercosul — código fiscal do produto exigido na NF-e (8 dígitos).',
  },
  sku: {
    titulo: 'SKU',
    texto:
      'Código interno do produto (Stock Keeping Unit) usado no estoque e nas buscas.',
  },
  cest: {
    titulo: 'CEST',
    texto: 'Código Especificador da Substituição Tributária, usado quando o item tem ST.',
  },
  cfop: {
    titulo: 'CFOP',
    texto:
      'Código Fiscal de Operações e Prestações — identifica o tipo de operação na NF-e (ex.: venda).',
  },
  csosn: {
    titulo: 'CSOSN',
    texto:
      'Código de Situação da Operação no Simples Nacional — usado por empresas do Simples na NF-e.',
  },
  cst: {
    titulo: 'CST',
    texto:
      'Código de Situação Tributária — usado fora do Simples Nacional para classificar o ICMS na NF-e.',
  },
  ie: {
    titulo: 'IE (Inscrição Estadual)',
    texto: 'Cadastro da empresa na Secretaria da Fazenda do estado, necessário para operações com ICMS.',
  },
  focus_nfe: {
    titulo: 'Focus NFe',
    texto:
      'Provedor que emite a NF-e junto à SEFAZ. O certificado digital é gerenciado na Focus; a integração do ARCCO é configurada pelo administrador no servidor.',
  },
  neg: {
    titulo: 'NEG',
    texto: 'Código do negócio (oportunidade), gerado automaticamente (ex.: NEG-0001).',
  },
  orc: {
    titulo: 'ORC',
    texto: 'Código do orçamento ligado ao negócio (ex.: ORC-0001).',
  },
  ped: {
    titulo: 'PED',
    texto: 'Número do pedido gerado ao converter um orçamento (ex.: PED-0001).',
  },
  pf: {
    titulo: 'PF',
    texto: 'Pessoa física — cliente ou contato identificado por CPF.',
  },
  pj: {
    titulo: 'PJ',
    texto: 'Pessoa jurídica — empresa identificada por CNPJ.',
  },
  st_fornecedor: {
    titulo: 'ST % do fornecedor',
    texto:
      'Percentual de substituição tributária típico daquele fornecedor. Ao escolher o fornecedor no orçamento, o ST% do item é preenchido com este valor.',
  },
  pre_venda: {
    titulo: 'Pré-venda',
    texto: 'Etapas do negócio antes do pedido: novo contato, orçamento aberto e perdido.',
  },
  pos_venda: {
    titulo: 'Pós-venda',
    texto:
      'Etapas operacionais do pedido: confirmado, separação, pronto para entrega, entregue e finalizado.',
  },
  regime_tributario: {
    titulo: 'Regime tributário',
    texto:
      'Enquadramento fiscal da empresa (ex.: Simples Nacional, Lucro Presumido). Define regras e códigos usados na NF-e.',
  },
} as const satisfies Record<string, EntradaGlossario>;

export type ChaveGlossario = keyof typeof GLOSSARIO;

export function entradaGlossario(chave: string): EntradaGlossario | null {
  if (chave in GLOSSARIO) return GLOSSARIO[chave as ChaveGlossario];
  return null;
}
