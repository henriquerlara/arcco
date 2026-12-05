import {
  ModeloPagamentoPedido,
  type PermissaoComercial,
  ModoAtendimento,
  PrioridadeOportunidade,
  StatusConexaoWhatsApp,
  StatusConversa,
  StatusObra,
  TipoAtividade,
  TipoCampoPersonalizado,
  TipoContato,
  TipoEtapaFunil,
  IntencaoChatbot,
  EntidadeCampoPersonalizado,
} from '@arcco/contratos';

export const ROTULO_MODELO_PAGAMENTO: Record<ModeloPagamentoPedido, string> = {
  PIX_AVISTA: 'Pix à vista',
  CARTAO_CREDITO: 'Cartão de crédito',
  CARTAO_DEBITO: 'Cartão de débito',
  SINAL_RESTANTE_ENTREGA: 'Sinal + restante na entrega',
  SINAL_BOLETOS: 'Sinal + boletos',
  PERSONALIZADO: 'Personalizado',
};

export function rotuloStatusOrcamento(status: string): string {
  const rotulos: Record<string, string> = {
    RASCUNHO: 'Rascunho',
    ENVIADO: 'Enviado',
    ACEITO: 'Aceito',
    CANCELADO: 'Cancelado',
    CONVERTIDO: 'Convertido',
    SUBSTITUIDO: 'Substituído',
    RECUSADO: 'Recusado',
  };
  return rotulos[status] ?? 'Situação não identificada';
}

export function rotuloStatusPedido(status: string): string {
  const rotulos: Record<string, string> = {
    CONFIRMADO: 'Confirmado',
    ABERTO: 'Aberto',
    FINALIZADO: 'Finalizado',
    CANCELADO: 'Cancelado',
  };
  return rotulos[status] ?? 'Situação não identificada';
}

export function rotuloTipoParceiro(tipo: unknown): string {
  const rotulos: Record<string, string> = {
    ARQUITETO_DESIGNER: 'Arquiteto/Designer',
    INSTALADOR_ELETRICISTA: 'Instalador/Eletricista',
    CONSTRUTORA: 'Construtora',
  };
  return typeof tipo === 'string' ? (rotulos[tipo] ?? 'Outro parceiro') : '—';
}

export function rotuloMovimentacaoEstoque(tipo: string): string {
  const rotulos: Record<string, string> = {
    ENTRADA: 'Entrada',
    BAIXA: 'Baixa',
    AJUSTE: 'Ajuste',
  };
  return rotulos[tipo] ?? 'Outro movimento';
}

export function rotuloChecklistPedido(item: { tipo: string; rotulo: string }): string {
  return item.tipo === 'PAGAMENTO_RECEBIDO' ? 'Cliente pagou — confirmação manual' : item.rotulo;
}

const ROTULO_PERMISSAO_COMERCIAL: Record<PermissaoComercial, string> = {
  VER_CUSTOS: 'Consultar custos e definir preços',
  VER_FATURAMENTO: 'Consultar valores em pedidos',
  VER_PAGAMENTOS: 'Consultar dados de pagamento',
  VER_COMISSOES: 'Consultar e confirmar comissões',
  AJUSTAR_ESTOQUE: 'Ajustar estoque',
  IMPORTAR_XML: 'Importar XML de notas de entrada',
  EMITIR_NF: 'Emitir NF-e e enviar documentos por e-mail',
  CANCELAR_NF: 'Cancelar NF-e',
  CARTA_CORRECAO: 'Enviar carta de correção',
  CANCELAR_PEDIDO: 'Cancelar pedidos',
  CONVERTER_PEDIDO: 'Converter orçamento em pedido',
  ABA_VISAO_GERAL: 'Acessar Visão geral',
  ABA_NEGOCIOS: 'Acessar Negócios',
  ABA_AGENDA: 'Acessar Agenda',
  ABA_CLIENTES: 'Acessar Clientes',
  ABA_PARCEIROS: 'Acessar Parceiros',
  ABA_ESTOQUE: 'Acessar Produtos, Estoque e Fornecedores',
  ABA_FISCAL: 'Acessar Fiscal',
  ABA_CONFIGURACOES: 'Acessar Configurações',
  ALTERAR_PRECO: 'Alterar preços dentro do limite comercial',
  ESCOPO_AGENDA_TODAS: 'Ver toda a agenda',
  ESCOPO_AGENDA_PROPRIAS: 'Ver a própria agenda',
  ESCOPO_AGENDA_ENTREGAS: 'Ver as próprias entregas',
  VER_NEGOCIOS_TODOS: 'Ver os negócios de toda a equipe',
  EXCLUIR_CLIENTE: 'Excluir clientes',
  EXCLUIR_ORCAMENTO_RASCUNHO: 'Excluir orçamentos em rascunho',
  EXCLUIR_PRODUTO: 'Excluir produtos',
};

export function rotuloPermissaoComercial(chave: string): string {
  return ROTULO_PERMISSAO_COMERCIAL[chave as PermissaoComercial] ?? 'Permissão indisponível';
}

export const ROTULO_TIPO_CONTATO: Record<TipoContato, string> = {
  PROPRIETARIO_OBRA: 'Proprietário do projeto',
  ARQUITETO: 'Arquiteto',
  ENGENHEIRO: 'Engenheiro',
  CONSTRUTORA: 'Construtora',
  INSTALADOR: 'Instalador',
  COMPRADOR: 'Comprador',
  EMPRESA: 'Empresa',
  OUTRO: 'Outro',
};

export const ROTULO_STATUS_OBRA: Record<StatusObra, string> = {
  PLANEJAMENTO: 'Planejamento',
  EM_ANDAMENTO: 'Em andamento',
  PAUSADA: 'Pausada',
  CONCLUIDA: 'Concluída',
  CANCELADA: 'Cancelada',
};

export const ROTULO_PRIORIDADE: Record<PrioridadeOportunidade, string> = {
  BAIXA: 'Baixa',
  MEDIA: 'Média',
  ALTA: 'Alta',
  URGENTE: 'Urgente',
};

export const ROTULO_TIPO_ATIVIDADE: Record<TipoAtividade, string> = {
  LIGACAO: 'Ligação',
  MENSAGEM: 'Mensagem',
  REUNIAO: 'Reunião',
  ENVIAR_ORCAMENTO: 'Enviar orçamento',
  REVISAR_ORCAMENTO: 'Revisar orçamento',
  FOLLOW_UP: 'Follow-up',
  TAREFA: 'Tarefa',
  ENTREGA: 'Entrega',
  VISITA: 'Visita',
};

/** Tipos de atividade da Agenda. */
export const ROTULO_TIPO_ATIVIDADE_COMERCIAL: Partial<Record<TipoAtividade, string>> = {
  ENTREGA: 'Entrega',
  VISITA: 'Visita',
  REUNIAO: 'Reunião',
  FOLLOW_UP: 'Follow-up',
  TAREFA: 'Tarefa',
};

export const ROTULO_STATUS_CONVERSA: Record<StatusConversa, string> = {
  BOT_ATENDENDO: 'Bot atendendo',
  AGUARDANDO_HUMANO: 'Aguardando humano',
  EM_ATENDIMENTO: 'Em atendimento',
  AGUARDANDO_CLIENTE: 'Aguardando cliente',
  FINALIZADA: 'Finalizada',
};

export const ROTULO_MODO_ATENDIMENTO: Record<ModoAtendimento, string> = {
  BOT: 'Bot',
  HUMANO: 'Humano',
  PAUSADO: 'Pausado',
};

export const ROTULO_TIPO_ETAPA: Record<TipoEtapaFunil, string> = {
  ABERTA: 'Aberta',
  GANHA: 'Ganha',
  PERDIDA: 'Perdida',
};

export const ROTULO_TIPO_CAMPO: Record<TipoCampoPersonalizado, string> = {
  TEXTO: 'Texto',
  TEXTO_LONGO: 'Texto longo',
  NUMERO: 'Número',
  MOEDA: 'Moeda',
  DATA: 'Data',
  BOOLEANO: 'Sim/Não',
  SELECAO: 'Seleção',
  MULTISSELECAO: 'Multisseleção',
};

export const ROTULO_ENTIDADE_CAMPO: Record<EntidadeCampoPersonalizado, string> = {
  CONTATO: 'Pessoa',
  OBRA: 'Projeto',
  OPORTUNIDADE: 'Negócio',
};

export const ROTULO_STATUS_WHATSAPP: Record<StatusConexaoWhatsApp, string> = {
  DESCONECTADO: 'Desconectado',
  CONECTANDO: 'Conectando',
  QR_CODE: 'Aguardando QR Code',
  CONECTADO: 'Conectado',
  ERRO: 'Erro',
};

export const ROTULO_INTENCAO: Record<IntencaoChatbot, string> = {
  VENDAS: 'Vendas',
  NOVO_ORCAMENTO: 'Novo orçamento',
  NEGOCIAR_ORCAMENTO: 'Negociar orçamento',
  AJUSTAR_ORCAMENTO: 'Ajustar orçamento',
  DUVIDA: 'Dúvida',
  ACOMPANHAR_SOLICITACAO: 'Acompanhar solicitação',
  FINANCEIRO: 'Financeiro',
  ENTREGA: 'Entrega',
  SAC: 'S.A.C',
  POS_VENDA: 'Pós-venda',
  FALAR_COM_PESSOA: 'Falar com pessoa',
  OUTRO: 'Outro',
};

export function opcoesDe<T extends Record<string, string>>(
  mapa: T,
): { valor: string; rotulo: string }[] {
  return Object.entries(mapa).map(([valor, rotulo]) => ({ valor, rotulo }));
}
