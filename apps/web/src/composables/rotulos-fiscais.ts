import type { PendenciaFiscalNfe } from '@/services/notas-fiscais';

export function rotuloParametroFiscal(chave: string): string {
  const rotulos: Record<string, string> = {
    regimeTributario: 'Regime tributário',
    cfopPadrao: 'CFOP',
    naturezaOperacao: 'Natureza da operação',
    'csosnPadrao ou cstPadrao': 'CSOSN ou CST',
  };
  return rotulos[chave] ?? 'Outros dados fiscais';
}

export function apresentarPendenciaFiscal(pendencia: PendenciaFiscalNfe) {
  if (pendencia.codigo === 'P3_PARAMETROS') {
    return {
      mensagem:
        'Confirme o regime tributário, CFOP, CSOSN/CST e natureza da operação com o contador.',
      onde: 'Configurações → Parâmetros → Dados fiscais',
    };
  }
  if (pendencia.codigo === 'CERTIFICADO_TOKEN') {
    return {
      mensagem:
        'Integração de emissão não configurada no servidor. Disponível apenas para demonstração.',
      onde: 'Solicite a configuração ao administrador',
    };
  }
  if (pendencia.codigo === 'ITEM_AVULSO_FISCAL') {
    return {
      mensagem: 'Preencha o NCM e a origem fiscal do item avulso antes de emitir.',
      onde: pendencia.onde,
    };
  }
  return { mensagem: pendencia.mensagem, onde: pendencia.onde };
}
