<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  MODULOS_EMPRESA,
  PERFIL_ROTULOS,
  ROTULOS_MODULOS_EMPRESA,
  SEGMENTO_ROTULOS,
  normalizarModulosEmpresa,
  type ModulosEmpresa,
  type SegmentoEmpresa,
} from '@arcco/contratos';
import Button from '@/components/ui/Button.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import { servicoPlataforma, type EmpresaPlataforma } from '@/services/plataforma';
const props = defineProps<{
  empresaId: string;
}>();
const emit = defineEmits<{
  atualizada: [];
  fechar: [];
}>();
const carregando = ref(true);
const salvando = ref(false);
const erro = ref('');
const erros = criarErrosFormulario();
const mensagem = ref('');
const senhaGerada = ref<{
  email: string;
  senha: string;
} | null>(null);
const empresa = ref<EmpresaPlataforma | null>(null);
const modulos = reactive({} as ModulosEmpresa);
const opcionais = MODULOS_EMPRESA.filter((m) => m !== 'core');
const limiteLocal = ref<number | null>(null);
const ilimitado = ref(true);
const rotuloSegmento = computed(() => {
  const s = empresa.value?.segmento as SegmentoEmpresa | undefined;
  return s && SEGMENTO_ROTULOS[s] ? SEGMENTO_ROTULOS[s] : empresa.value?.segmento;
});
async function carregar() {
  carregando.value = true;
  erro.value = '';
  try {
    const e = await servicoPlataforma.empresa(props.empresaId);
    empresa.value = e;
    Object.assign(modulos, normalizarModulosEmpresa(e.modulos));
    ilimitado.value = e.limiteUsuarios == null;
    limiteLocal.value = e.limiteUsuarios;
  } catch (e) {
    erro.value = e instanceof Error ? e.message : 'Não foi possível carregar a empresa.';
  } finally {
    carregando.value = false;
  }
}
watch(() => props.empresaId, carregar, { immediate: true });
async function salvarModulos() {
  if (!empresa.value || salvando.value) return;
  salvando.value = true;
  erro.value = '';
  mensagem.value = '';
  try {
    empresa.value = await servicoPlataforma.salvarModulos(empresa.value.id, {
      ...modulos,
      core: true,
    });
    Object.assign(modulos, normalizarModulosEmpresa(empresa.value.modulos));
    mensagem.value = 'Módulos atualizados.';
    emit('atualizada');
  } catch (e) {
    erro.value = e instanceof Error ? e.message : 'Falha ao salvar módulos.';
  } finally {
    salvando.value = false;
  }
}
async function salvarOperacao() {
  if (!empresa.value || salvando.value) return;
  limparErros(erros);
  if (!ilimitado.value) {
    const n = Number(limiteLocal.value);
    if (
      limiteLocal.value == null ||
      (limiteLocal.value as unknown) === '' ||
      !Number.isInteger(n) ||
      n < 1
    ) {
      erros.limiteUsuarios = 'Informe um limite inteiro de pelo menos 1 usuário';
    }
  }
  if (temErros(erros)) return;
  salvando.value = true;
  erro.value = '';
  mensagem.value = '';
  try {
    empresa.value = await servicoPlataforma.atualizar(empresa.value.id, {
      limiteUsuarios: ilimitado.value ? null : Number(limiteLocal.value),
    });
    ilimitado.value = empresa.value.limiteUsuarios == null;
    limiteLocal.value = empresa.value.limiteUsuarios;
    mensagem.value = 'Operação atualizada.';
    emit('atualizada');
  } catch (e) {
    erro.value = e instanceof Error ? e.message : 'Falha ao salvar operação.';
  } finally {
    salvando.value = false;
  }
}
async function alternarAtiva() {
  if (!empresa.value || salvando.value) return;
  const proxima = !empresa.value.ativa;
  const ok = window.confirm(
    proxima
      ? 'Reativar esta empresa? A equipe poderá entrar novamente.'
      : 'Suspender esta empresa? Todos os logins comerciais serão bloqueados.',
  );
  if (!ok) return;
  salvando.value = true;
  erro.value = '';
  mensagem.value = '';
  try {
    empresa.value = await servicoPlataforma.atualizar(empresa.value.id, { ativa: proxima });
    mensagem.value = proxima ? 'Empresa reativada.' : 'Empresa suspensa.';
    emit('atualizada');
  } catch (e) {
    erro.value = e instanceof Error ? e.message : 'Falha ao alterar status.';
  } finally {
    salvando.value = false;
  }
}
async function resetSenha() {
  if (!empresa.value || salvando.value) return;
  if (!window.confirm('Gerar nova senha temporária para o proprietário ativo?')) return;
  salvando.value = true;
  erro.value = '';
  mensagem.value = '';
  senhaGerada.value = null;
  try {
    const r = await servicoPlataforma.redefinirSenhaProprietario(empresa.value.id);
    senhaGerada.value = { email: r.email, senha: r.senhaTemporaria };
    mensagem.value = 'Senha temporária gerada. Copie agora — ela não será exibida de novo.';
    await carregar();
    emit('atualizada');
  } catch (e) {
    erro.value = e instanceof Error ? e.message : 'Falha ao redefinir senha.';
  } finally {
    salvando.value = false;
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <button
          type="button"
          class="text-sm text-texto-secundario hover:text-texto"
          @click="emit('fechar')"
        >
          ← Voltar
        </button>
        <h2 class="mt-2 text-xl font-semibold">
          {{ empresa?.nomeFantasia || empresa?.nome || 'Empresa' }}
        </h2>
        <p v-if="empresa" class="mt-1 text-sm text-texto-secundario">
          {{ rotuloSegmento }}
          · {{ empresa.usuariosAtivos
          }}{{ empresa.limiteUsuarios != null ? ` / ${empresa.limiteUsuarios}` : '' }} usuários
          ativos · onboarding {{ empresa.onboardingConcluido ? 'concluído' : 'pendente' }}
        </p>
      </div>
      <div v-if="empresa" class="flex flex-wrap gap-2">
        <span
          class="inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium"
          :class="empresa.ativa ? 'bg-sucesso/15 text-sucesso' : 'bg-erro/15 text-erro'"
        >
          {{ empresa.ativa ? 'Ativa' : 'Suspensa' }}
        </span>
      </div>
    </div>

    <p
      v-if="erro"
      role="alert"
      class="rounded-md border border-erro/30 bg-branco p-3 text-sm text-erro"
    >
      {{ erro }}
    </p>
    <p v-if="mensagem" role="status" class="text-sm text-sucesso">{{ mensagem }}</p>
    <p v-if="carregando" class="text-sm text-texto-secundario">Carregando detalhe…</p>
    <template v-else-if="empresa">
      <section class="space-y-4 rounded-lg border border-borda bg-branco p-5">
        <h3 class="font-semibold">Status e limites</h3>
        <div class="flex flex-wrap gap-3">
          <Button variante="secundario" :disabled="salvando" @click="alternarAtiva">
            {{ empresa.ativa ? 'Suspender empresa' : 'Reativar empresa' }}
          </Button>
          <Button variante="secundario" :disabled="salvando" @click="resetSenha">
            Redefinir senha do proprietário
          </Button>
        </div>
        <div v-if="senhaGerada" class="rounded-md border border-borda bg-marfim p-4 text-sm">
          <p class="font-medium">Senha temporária (exibida uma vez)</p>
          <p class="mt-2">
            E-mail: <code>{{ senhaGerada.email }}</code>
          </p>
          <p class="mt-1">
            Senha: <code class="select-all">{{ senhaGerada.senha }}</code>
          </p>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="flex items-center gap-2 text-sm sm:col-span-2">
            <input v-model="ilimitado" type="checkbox" :disabled="salvando" />
            Sem limite de funcionários
          </label>
          <div v-if="!ilimitado" class="space-y-1.5">
            <Label for="detalhe-empresa-limite" obrigatorio>Limite de usuários ativos</Label>
            <Input
              id="detalhe-empresa-limite"
              v-model.number="limiteLocal"
              type="number"
              min="1"
              :disabled="salvando"
              :invalido="!!erros.limiteUsuarios"
            />
            <MensagemErro :mensagem="erros.limiteUsuarios" />
          </div>
        </div>
        <Button :carregando="salvando" @click="salvarOperacao">Salvar operação</Button>
      </section>

      <section class="space-y-4 rounded-lg border border-borda bg-branco p-5">
        <h3 class="font-semibold">Módulos</h3>
        <p class="text-sm text-texto-secundario">Negócios, orçamentos e pedidos: sempre ligados.</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <label v-for="modulo in opcionais" :key="modulo" class="flex items-center gap-3 text-sm">
            <input v-model="modulos[modulo]" type="checkbox" role="switch" :disabled="salvando" />
            {{ ROTULOS_MODULOS_EMPRESA[modulo] }}
          </label>
        </div>
        <Button :carregando="salvando" @click="salvarModulos">Salvar módulos</Button>
      </section>

      <section class="space-y-4 rounded-lg border border-borda bg-branco p-5">
        <h3 class="font-semibold">Equipe</h3>
        <div class="overflow-x-auto">
          <table class="min-w-full text-left text-sm">
            <thead class="border-b border-borda text-texto-secundario">
              <tr>
                <th class="py-2 pr-4 font-medium">Nome</th>
                <th class="py-2 pr-4 font-medium">E-mail</th>
                <th class="py-2 pr-4 font-medium">Perfil</th>
                <th class="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="u in empresa.usuarios || []" :key="u.id" class="border-b border-borda/60">
                <td class="py-2.5 pr-4">{{ u.nome }}</td>
                <td class="py-2.5 pr-4">{{ u.email }}</td>
                <td class="py-2.5 pr-4">
                  {{ PERFIL_ROTULOS[u.perfil as keyof typeof PERFIL_ROTULOS] || u.perfil }}
                </td>
                <td class="py-2.5">
                  {{ u.ativo ? 'Ativo' : 'Inativo'
                  }}{{ u.deveTrocarSenha ? ' · trocar senha' : '' }}
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="!(empresa.usuarios || []).length" class="text-sm text-texto-secundario">
            Nenhum usuário.
          </p>
        </div>
      </section>
    </template>
  </div>
</template>
