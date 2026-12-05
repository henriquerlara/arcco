import { reactive } from 'vue';

/** Mapa campo → mensagem. Usar em todo formulário com campos obrigatórios. */
export type ErrosFormulario = Record<string, string>;

export function criarErrosFormulario(): ErrosFormulario {
  return reactive<ErrosFormulario>({});
}

export function limparErros(erros: ErrosFormulario) {
  for (const chave of Object.keys(erros)) delete erros[chave];
}

export function temErros(erros: ErrosFormulario): boolean {
  return Object.keys(erros).length > 0;
}
