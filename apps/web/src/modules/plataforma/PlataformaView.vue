<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { servicoPlataforma, type EmpresaPlataforma } from '@/services/plataforma';
import { ErroRequisicao } from '@/services/http';
import Button from '@/components/ui/Button.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import ListaEmpresas from './ListaEmpresas.vue';
import DetalheEmpresa from './DetalheEmpresa.vue';
import FormNovaEmpresa from './FormNovaEmpresa.vue';
type Painel = 'lista' | 'nova' | 'detalhe';
const email = ref('');
const senha = ref('');
const operador = ref<string | null>(null);
const carregando = ref(true);
const entrando = ref(false);
const empresas = ref<EmpresaPlataforma[]>([]);
const erro = ref('');
const errosLogin = criarErrosFormulario();
const mensagem = ref('');
const painel = ref<Painel>('lista');
const empresaId = ref<string | null>(null);
const senhaCriacao = ref<{
  email: string;
  senha: string;
  nome: string;
} | null>(null);
function apresentarErro(e: unknown) {
  erro.value = e instanceof Error ? e.message : 'Não foi possível acessar a plataforma.';
  if (e instanceof ErroRequisicao && e.status === 401) {
    operador.value = null;
    empresas.value = [];
    painel.value = 'lista';
    empresaId.value = null;
  }
}
async function listar() {
  empresas.value = await servicoPlataforma.empresas();
}
async function carregar() {
  carregando.value = true;
  erro.value = '';
  try {
    operador.value = (await servicoPlataforma.sessao()).email;
    await listar();
  } catch (e) {
    if (!(e instanceof ErroRequisicao && e.status === 401)) apresentarErro(e);
  } finally {
    carregando.value = false;
  }
}
async function entrar() {
  if (entrando.value) return;
  erro.value = '';
  limparErros(errosLogin);
  const emailLimpo = email.value.trim();
  if (!emailLimpo) errosLogin.email = 'Informe o e-mail do operador';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo)) {
    errosLogin.email = 'Informe um e-mail válido';
  }
  if (!senha.value) errosLogin.senha = 'Informe a senha do operador';
  if (temErros(errosLogin)) return;
  entrando.value = true;
  try {
    operador.value = (await servicoPlataforma.entrar(emailLimpo, senha.value)).email;
    senha.value = '';
    await listar();
    painel.value = 'lista';
  } catch (e) {
    apresentarErro(e);
  } finally {
    entrando.value = false;
  }
}
async function sair() {
  try {
    await servicoPlataforma.sair();
    operador.value = null;
    empresas.value = [];
    mensagem.value = '';
    senhaCriacao.value = null;
    painel.value = 'lista';
    empresaId.value = null;
  } catch (e) {
    apresentarErro(e);
  }
}
function abrirDetalhe(id: string) {
  empresaId.value = id;
  painel.value = 'detalhe';
  mensagem.value = '';
  erro.value = '';
}
function aoCriar(payload: { senhaTemporariaProprietario: string; email: string; nome: string }) {
  senhaCriacao.value = {
    email: payload.email,
    senha: payload.senhaTemporariaProprietario,
    nome: payload.nome,
  };
  mensagem.value = `Empresa “${payload.nome}” criada.`;
  painel.value = 'lista';
  void listar();
}
onMounted(carregar);
</script>

<template>
  <main class="min-h-screen bg-superficie px-5 py-10 text-texto">
    <div class="mx-auto max-w-6xl space-y-6">
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p class="text-sm font-medium text-texto-secundario">ARCCO · Console da plataforma</p>
          <h1 class="mt-2 text-2xl font-semibold">Operação de empresas</h1>
          <p class="mt-2 max-w-2xl text-sm text-texto-secundario">
            Crie tenants, defina módulos, limite a equipe e suspenda contas sem apagar dados.
          </p>
        </div>
        <div v-if="operador" class="flex items-center gap-3 text-sm">
          <span class="rounded-md bg-branco px-3 py-1.5 border border-borda">{{ operador }}</span>
          <Button variante="secundario" @click="sair">Sair</Button>
        </div>
      </header>

      <p
        v-if="erro"
        role="alert"
        class="rounded-md border border-erro/30 bg-branco p-3 text-sm text-erro"
      >
        {{ erro }}
      </p>
      <p v-if="mensagem" role="status" class="text-sm text-sucesso">{{ mensagem }}</p>

      <div
        v-if="senhaCriacao"
        class="rounded-lg border border-borda bg-branco p-4 text-sm"
        role="status"
      >
        <p class="font-medium">Senha temporária do proprietário (exibida uma vez)</p>
        <p class="mt-2">Empresa: {{ senhaCriacao.nome }}</p>
        <p class="mt-1">
          E-mail: <code>{{ senhaCriacao.email }}</code>
        </p>
        <p class="mt-1">
          Senha: <code class="select-all">{{ senhaCriacao.senha }}</code>
        </p>
        <Button class="mt-3" tamanho="sm" variante="secundario" @click="senhaCriacao = null"
          >Dispensar</Button
        >
      </div>

      <p v-if="carregando" class="text-sm text-texto-secundario">Carregando plataforma…</p>
      <form
        v-else-if="!operador"
        class="max-w-md space-y-4 rounded-lg border border-borda bg-branco p-6 shadow-sm"
        novalidate
        @submit.prevent="entrar"
      >
        <div>
          <h2 class="font-semibold">Acesso do operador ARCCO</h2>
          <p class="mt-1 text-sm text-texto-secundario">
            Credenciais do console — não usam o login comercial das empresas.
          </p>
        </div>
        <div class="space-y-1.5">
          <Label for="operador-email" obrigatorio>E-mail do operador</Label>
          <Input
            id="operador-email"
            v-model="email"
            type="email"
            autocomplete="username"
            :invalido="!!errosLogin.email"
          />
          <MensagemErro :mensagem="errosLogin.email" />
        </div>
        <div class="space-y-1.5">
          <Label for="operador-senha" obrigatorio>Senha do operador</Label>
          <Input
            id="operador-senha"
            v-model="senha"
            type="password"
            autocomplete="current-password"
            :invalido="!!errosLogin.senha"
          />
          <MensagemErro :mensagem="errosLogin.senha" />
        </div>
        <Button type="submit" class="w-full" :carregando="entrando">Acessar plataforma</Button>
      </form>
      <template v-else>
        <ListaEmpresas
          v-if="painel === 'lista'"
          :empresas="empresas"
          @selecionar="abrirDetalhe"
          @nova="painel = 'nova'"
        />
        <div v-else-if="painel === 'nova'" class="rounded-lg border border-borda bg-branco p-6">
          <FormNovaEmpresa @criada="aoCriar" @cancelar="painel = 'lista'" />
        </div>
        <div
          v-else-if="painel === 'detalhe' && empresaId"
          class="rounded-lg border border-borda bg-branco p-6"
        >
          <DetalheEmpresa
            :empresa-id="empresaId"
            @fechar="
              painel = 'lista';
              empresaId = null;
            "
            @atualizada="listar"
          />
        </div>
      </template>
    </div>
  </main>
</template>
