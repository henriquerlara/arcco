import { ref, watch, type WatchSource } from 'vue';

export type EnderecoViaCep = {
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
};

export async function consultarCep(cep: string): Promise<EnderecoViaCep | null> {
  const digitos = cep.replace(/\D/g, '');
  if (digitos.length !== 8) return null;
  try {
    const resp = await fetch(`https://viacep.com.br/ws/${digitos}/json/`);
    if (!resp.ok) return null;
    const dados = (await resp.json()) as {
      erro?: boolean;
      logradouro?: string;
      bairro?: string;
      localidade?: string;
      uf?: string;
    };
    if (dados.erro) return null;
    return {
      logradouro: dados.logradouro?.trim() ?? '',
      bairro: dados.bairro?.trim() ?? '',
      cidade: dados.localidade?.trim() ?? '',
      uf: (dados.uf ?? '').trim().toUpperCase(),
    };
  } catch {
    return null;
  }
}

/**
 * Quando o CEP chega a 8 dígitos, busca ViaCEP e aplica o endereço.
 * `reiniciar(cep)` ao abrir o formulário evita sobrescrever dados já carregados.
 */
export function useAutofillCep(
  cepFonte: WatchSource<string>,
  aplicar: (dados: EnderecoViaCep) => void,
) {
  const buscando = ref(false);
  const ultimoConsultado = ref('');

  function reiniciar(cepAtual?: string | null) {
    ultimoConsultado.value = (cepAtual ?? '').replace(/\D/g, '');
  }

  watch(
    cepFonte,
    async (valor) => {
      const digitos = String(valor ?? '').replace(/\D/g, '');
      if (digitos.length !== 8) return;
      if (digitos === ultimoConsultado.value) return;
      buscando.value = true;
      try {
        const dados = await consultarCep(digitos);
        if (!dados) return;
        ultimoConsultado.value = digitos;
        aplicar(dados);
      } finally {
        buscando.value = false;
      }
    },
  );

  return { buscando, reiniciar };
}
