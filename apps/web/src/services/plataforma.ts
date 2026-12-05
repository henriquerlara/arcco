import type { ModulosEmpresa, SegmentoEmpresa } from '@arcco/contratos';
import { urlApi, ErroRequisicao } from './http';
export type UsuarioPlataforma = {
  id: string;
  nome: string;
  email: string;
  perfil: string;
  ativo: boolean;
  deveTrocarSenha: boolean;
  ultimoAcessoEm: string | null;
  criadoEm: string;
};
export type EmpresaPlataforma = {
  id: string;
  nome: string;
  nomeFantasia: string | null;
  segmento: SegmentoEmpresa | string;
  telefone: string | null;
  cidade: string | null;
  estado: string | null;
  ativa: boolean;
  limiteUsuarios: number | null;
  usuariosAtivos: number;
  usuariosTotal: number;
  onboardingConcluido: boolean;
  modulos: ModulosEmpresa;
  atualizadoEm: string;
  criadoEm?: string;
  usuarios?: UsuarioPlataforma[];
};
export type CriarEmpresaPlataformaInput = {
  nome: string;
  nomeFantasia?: string | null;
  segmento: SegmentoEmpresa | string;
  telefone?: string | null;
  cidade?: string | null;
  estado?: string | null;
  limiteUsuarios?: number | null;
  modulos?: Partial<ModulosEmpresa>;
  proprietario: {
    nome: string;
    email: string;
    senhaTemporaria?: string;
  };
};
export type AtualizarEmpresaPlataformaInput = {
  ativa?: boolean;
  limiteUsuarios?: number | null;
};
/** Não renova nem usa a sessão comercial. O cookie de operador é enviado apenas para /api/plataforma. */
async function requisitar<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const resposta = await fetch(urlApi(`/plataforma${path}`), {
    method,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new ErroRequisicao(
      resposta.status,
      (
        json as {
          erro?: {
            codigo: string;
            mensagem: string;
          };
        }
      ).erro ?? {
        codigo: 'ERRO_PLATAFORMA',
        mensagem: 'Não foi possível concluir a ação na plataforma.',
      },
    );
  }
  return ((
    json as {
      dados?: T;
    }
  ).dados ?? json) as T;
}
export const servicoPlataforma = {
  sessao: () =>
    requisitar<{
      email: string;
    }>('/sessao'),
  entrar: (email: string, senha: string) =>
    requisitar<{
      email: string;
    }>('/entrar', 'POST', { email, senha }),
  sair: () => requisitar('/sair', 'POST', {}),
  empresas: () => requisitar<EmpresaPlataforma[]>('/empresas'),
  empresa: (id: string) => requisitar<EmpresaPlataforma>(`/empresas/${encodeURIComponent(id)}`),
  criar: (corpo: CriarEmpresaPlataformaInput) =>
    requisitar<
      EmpresaPlataforma & {
        senhaTemporariaProprietario: string;
      }
    >('/empresas', 'POST', corpo),
  atualizar: (id: string, corpo: AtualizarEmpresaPlataformaInput) =>
    requisitar<EmpresaPlataforma>(`/empresas/${encodeURIComponent(id)}`, 'PATCH', corpo),
  salvarModulos: (id: string, modulos: ModulosEmpresa) =>
    requisitar<EmpresaPlataforma>(`/empresas/${encodeURIComponent(id)}/modulos`, 'PATCH', {
      modulos,
    }),
  /** @deprecated use salvarModulos */
  salvar: (id: string, modulos: ModulosEmpresa) =>
    requisitar<EmpresaPlataforma>(`/empresas/${encodeURIComponent(id)}/modulos`, 'PATCH', {
      modulos,
    }),
  redefinirSenhaProprietario: (id: string) =>
    requisitar<{
      empresaId: string;
      usuarioId: string;
      email: string;
      senhaTemporaria: string;
    }>(`/empresas/${encodeURIComponent(id)}/redefinir-senha-proprietario`, 'POST', {}),
};
