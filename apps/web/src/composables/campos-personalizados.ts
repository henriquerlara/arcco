/** Gera um identificador estável na criação; editar o rótulo não muda a chave existente. */
export function gerarChaveCampo(rotulo: string, chavesExistentes: readonly string[]): string {
  const base = rotulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const prefixo = base.length >= 2 ? base : 'campo';
  const existentes = new Set(chavesExistentes);
  let chave = prefixo;
  let sufixo = 2;
  while (existentes.has(chave)) chave = `${prefixo}_${sufixo++}`;
  return chave;
}
