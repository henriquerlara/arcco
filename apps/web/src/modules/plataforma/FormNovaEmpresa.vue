<script setup lang="ts">
import { reactive, ref } from 'vue';
import {
  MODULOS_EMPRESA,
  ROTULOS_MODULOS_EMPRESA,
  SEGMENTO_ROTULOS,
  SegmentoEmpresa,
  normalizarModulosEmpresa,
  type ModulosEmpresa,
} from '@arcco/contratos';
import Button from '@/components/ui/Button.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import { servicoPlataforma, type CriarEmpresaPlataformaInput } from '@/services/plataforma';
const emit = defineEmits<{
  criada: [
    payload: {
      senhaTemporariaProprietario: string;
      email: string;
      nome: string;
    },
  ];
  cancelar: [];
}>();
const salvando = ref(false);
const erro = ref('');
const erros = criarErrosFormulario();
const opcionais = MODULOS_EMPRESA.filter((m) => m !== 'core');
const segmentos = Object.values(SegmentoEmpresa);
const form = reactive({
  nome: '',
  nomeFantasia: '',
  segmento: SegmentoEmpresa.ILUMINACAO as string,
  telefone: '',
  cidade: '',
  estado: '',
  limiteUsuarios: '' as string | number,
  ilimitado: true,
  proprietarioNome: '',
  proprietarioEmail: '',
  modulos: normalizarModulosEmpresa() as ModulosEmpresa,
});
function validar(): boolean {
  limparErros(erros);
  if (form.nome.trim().length < 2) erros.nome = 'Informe o nome da empresa (mínimo 2 caracteres)';
  if (!form.ilimitado) {
    const n = Number(form.limiteUsuarios);
    if (form.limiteUsuarios === '' || !Number.isInteger(n) || n < 1 || n > 10000) {
      erros.limiteUsuarios = 'Informe um limite inteiro entre 1 e 10000';
    }
  }
  if (form.proprietarioNome.trim().length < 2) {
    erros.proprietarioNome = 'Informe o nome do proprietário (mínimo 2 caracteres)';
  }
  const email = form.proprietarioEmail.trim();
  if (!email) erros.proprietarioEmail = 'Informe o e-mail do proprietário';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    erros.proprietarioEmail = 'Informe um e-mail válido';
  }
  return !temErros(erros);
}
async function criar() {
  if (salvando.value) return;
  erro.value = '';
  if (!validar()) return;
  salvando.value = true;
  erro.value = '';
  try {
    const corpo: CriarEmpresaPlataformaInput = {
      nome: form.nome.trim(),
      nomeFantasia: form.nomeFantasia.trim() || null,
      segmento: form.segmento,
      telefone: form.telefone.trim() || null,
      cidade: form.cidade.trim() || null,
      estado: form.estado.trim().toUpperCase() || null,
      limiteUsuarios: form.ilimitado ? null : Number(form.limiteUsuarios),
      modulos: form.modulos,
      proprietario: {
        nome: form.proprietarioNome.trim(),
        email: form.proprietarioEmail.trim(),
      },
    };
    const criada = await servicoPlataforma.criar(corpo);
    emit('criada', {
      senhaTemporariaProprietario: criada.senhaTemporariaProprietario,
      email: form.proprietarioEmail.trim().toLowerCase(),
      nome: criada.nomeFantasia || criada.nome,
    });
  } catch (e) {
    erro.value = e instanceof Error ? e.message : 'Não foi possível criar a empresa.';
  } finally {
    salvando.value = false;
  }
}
</script>

<template>
  <form class="space-y-5" novalidate @submit.prevent="criar">
    <div>
      <h2 class="text-lg font-semibold">Nova empresa</h2>
      <p class="mt-1 text-sm text-texto-secundario">
        Provisiona o tenant comercial e o proprietário com senha temporária.
      </p>
    </div>
    <p
      v-if="erro"
      role="alert"
      class="rounded-md border border-erro/30 bg-branco p-3 text-sm text-erro"
    >
      {{ erro }}
    </p>

    <fieldset class="grid gap-3 sm:grid-cols-2">
      <div class="space-y-1.5 sm:col-span-2">
        <Label for="nova-empresa-nome" obrigatorio>Nome da empresa</Label>
        <Input id="nova-empresa-nome" v-model="form.nome" :invalido="!!erros.nome" />
        <MensagemErro :mensagem="erros.nome" />
      </div>
      <label class="block space-y-1.5 text-sm"
        >Nome fantasia
        <input
          v-model="form.nomeFantasia"
          class="h-10 w-full rounded-md border border-borda px-3"
        />
      </label>
      <label class="block space-y-1.5 text-sm"
        >Segmento
        <select v-model="form.segmento" class="h-10 w-full rounded-md border border-borda px-3">
          <option v-for="s in segmentos" :key="s" :value="s">{{ SEGMENTO_ROTULOS[s] }}</option>
        </select>
      </label>
      <label class="block space-y-1.5 text-sm"
        >Telefone
        <input v-model="form.telefone" class="h-10 w-full rounded-md border border-borda px-3" />
      </label>
      <label class="block space-y-1.5 text-sm"
        >Cidade
        <input v-model="form.cidade" class="h-10 w-full rounded-md border border-borda px-3" />
      </label>
      <label class="block space-y-1.5 text-sm"
        >UF
        <input
          v-model="form.estado"
          maxlength="2"
          class="h-10 w-full rounded-md border border-borda px-3 uppercase"
        />
      </label>
    </fieldset>

    <fieldset class="space-y-3 rounded-md border border-borda p-4">
      <legend class="px-1 text-sm font-medium">Limite de funcionários</legend>
      <label class="flex items-center gap-2 text-sm">
        <input v-model="form.ilimitado" type="checkbox" />
        Sem limite
      </label>
      <div v-if="!form.ilimitado" class="space-y-1.5">
        <Label for="nova-empresa-limite" obrigatorio>Máximo de usuários ativos</Label>
        <Input
          id="nova-empresa-limite"
          v-model.number="form.limiteUsuarios"
          type="number"
          min="1"
          max="10000"
          class="max-w-xs"
          :invalido="!!erros.limiteUsuarios"
        />
        <MensagemErro :mensagem="erros.limiteUsuarios" />
      </div>
    </fieldset>

    <fieldset class="grid gap-3 sm:grid-cols-2">
      <legend class="sm:col-span-2 text-sm font-medium">Proprietário</legend>
      <div class="space-y-1.5">
        <Label for="nova-empresa-prop-nome" obrigatorio>Nome</Label>
        <Input
          id="nova-empresa-prop-nome"
          v-model="form.proprietarioNome"
          :invalido="!!erros.proprietarioNome"
        />
        <MensagemErro :mensagem="erros.proprietarioNome" />
      </div>
      <div class="space-y-1.5">
        <Label for="nova-empresa-prop-email" obrigatorio>E-mail</Label>
        <Input
          id="nova-empresa-prop-email"
          v-model="form.proprietarioEmail"
          type="email"
          :invalido="!!erros.proprietarioEmail"
        />
        <MensagemErro :mensagem="erros.proprietarioEmail" />
      </div>
    </fieldset>

    <fieldset class="space-y-3 rounded-md border border-borda p-4">
      <legend class="px-1 text-sm font-medium">Módulos iniciais</legend>
      <p class="text-xs text-texto-secundario">
        Negócios, orçamentos e pedidos ficam sempre ligados.
      </p>
      <div class="grid gap-2 sm:grid-cols-2">
        <label v-for="modulo in opcionais" :key="modulo" class="flex items-center gap-2 text-sm">
          <input v-model="form.modulos[modulo]" type="checkbox" />
          {{ ROTULOS_MODULOS_EMPRESA[modulo] }}
        </label>
      </div>
    </fieldset>

    <div class="flex flex-wrap gap-3">
      <Button type="submit" :carregando="salvando">Criar empresa</Button>
      <Button type="button" variante="secundario" :disabled="salvando" @click="emit('cancelar')"
        >Cancelar</Button
      >
    </div>
  </form>
</template>
