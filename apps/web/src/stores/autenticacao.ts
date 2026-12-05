import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { empresaTemModulo, normalizarModulosEmpresa, permissoesDoTeto, type ModuloEmpresa, type PermissaoComercial, type CadastrarInput, type EntrarInput, type PerfilUsuario } from '@arcco/contratos';
import type { Empresa, Sessao, Usuario } from '@/types';
import { servicoAutenticacao } from '@/services';

export const useAutenticacaoStore = defineStore('autenticacao', () => {
  const usuario = ref<Usuario | null>(null);
  const empresa = ref<Empresa | null>(null);
  const permissoesComerciais = ref<string[] | null>(null);
  const carregandoSessao = ref(true);
  const sessaoResolvida = ref(false);

  const autenticado = computed(() => usuario.value !== null);
  const onboardingConcluido = computed(
    () =>
      empresa.value?.onboardingConcluido ??
      empresa.value?.configuracoes?.onboardingConcluido ??
      false,
  );
  const precisaTrocarSenha = computed(
    () => usuario.value?.deveTrocarSenha ?? usuario.value?.precisaTrocarSenha ?? false,
  );

  function definirSessao(sessao: Sessao) {
    usuario.value = sessao.usuario;
    empresa.value = sessao.empresa ? { ...sessao.empresa, modulos: normalizarModulosEmpresa(sessao.empresa.modulos) } : null;
    permissoesComerciais.value =
      sessao.permissoesComerciais === undefined ? null : sessao.permissoesComerciais;
  }

  function limpar() {
    usuario.value = null;
    empresa.value = null;
    permissoesComerciais.value = null;
  }

  function temPerfil(...perfis: PerfilUsuario[]): boolean {
    return usuario.value ? perfis.includes(usuario.value.perfil) : false;
  }

  /** null = modo legado (sem restrição comercial). */
  function temPermissaoComercial(chave: string): boolean {
    if (!permissoesDoTeto(empresa.value?.modulos).has(chave as PermissaoComercial)) return false;
    if (permissoesComerciais.value === null) return true;
    return permissoesComerciais.value.includes(chave);
  }

  function temModulo(modulo: ModuloEmpresa): boolean {
    return empresaTemModulo(empresa.value?.modulos, modulo);
  }

  async function carregarSessao(): Promise<boolean> {
    carregandoSessao.value = true;
    try {
      const sessao = await servicoAutenticacao.sessao();
      definirSessao(sessao);
      return true;
    } catch {
      // Access expirado (~15m) com refresh ainda válido: renovar cookies e buscar /eu de novo.
      // (O interceptor de http também renova em 401; isto cobre o bootstrap/F5.)
      try {
        await servicoAutenticacao.renovar();
        const sessao = await servicoAutenticacao.sessao();
        definirSessao(sessao);
        return true;
      } catch {
        limpar();
        return false;
      }
    } finally {
      carregandoSessao.value = false;
      sessaoResolvida.value = true;
    }
  }

  /** Garante que a sessão tenha empresa; busca via `/autenticacao/eu` quando ausente. */
  async function garantirEmpresa(sessao: Sessao): Promise<Sessao> {
    if (sessao.empresa) return sessao;
    const completa = await servicoAutenticacao.sessao();
    definirSessao(completa);
    return completa;
  }

  async function entrar(dados: EntrarInput): Promise<Sessao> {
    const sessao = await servicoAutenticacao.entrar(dados);
    definirSessao(sessao);
    const completa = await garantirEmpresa(sessao);
    sessaoResolvida.value = true;
    return completa;
  }

  async function cadastrar(dados: CadastrarInput): Promise<Sessao> {
    const sessao = await servicoAutenticacao.cadastrar(dados);
    definirSessao(sessao);
    const completa = await garantirEmpresa(sessao);
    sessaoResolvida.value = true;
    return completa;
  }

  async function sair(): Promise<void> {
    try {
      await servicoAutenticacao.sair();
    } finally {
      limpar();
    }
  }

  function marcarOnboardingConcluido() {
    if (empresa.value) empresa.value = { ...empresa.value, onboardingConcluido: true };
  }

  function marcarSenhaTrocada() {
    if (usuario.value) {
      usuario.value = { ...usuario.value, deveTrocarSenha: false, precisaTrocarSenha: false };
    }
  }

  return {
    usuario,
    empresa,
    permissoesComerciais,
    carregandoSessao,
    sessaoResolvida,
    autenticado,
    onboardingConcluido,
    precisaTrocarSenha,
    definirSessao,
    limpar,
    temPerfil,
    temModulo,
    temPermissaoComercial,
    carregarSessao,
    entrar,
    cadastrar,
    sair,
    marcarOnboardingConcluido,
    marcarSenhaTrocada,
  };
});
