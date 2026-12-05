<script setup lang="ts">
import { computed } from 'vue';
import { useQuery } from '@tanstack/vue-query';
import type { EntidadeCampoPersonalizado } from '@arcco/contratos';
import { TipoCampoPersonalizado } from '@arcco/contratos';
import { servicoCamposPersonalizados } from '@/services';
import CampoPersonalizado from './CampoPersonalizado.vue';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import type { ErrosFormulario } from '@/composables/useErrosFormulario';

const auth = useAutenticacaoStore();
const habilitado = computed(() => auth.temModulo('config_avancada'));

const props = defineProps<{
  entidade: EntidadeCampoPersonalizado;
  modelValue: Record<string, unknown>;
  erros?: ErrosFormulario;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', valor: Record<string, unknown>): void;
}>();

const { data, isLoading } = useQuery({
  queryKey: computed(() => ['campos-personalizados', props.entidade]),
  queryFn: () => servicoCamposPersonalizados.listar(props.entidade),
  staleTime: 60_000,
  enabled: habilitado,
});

const campos = computed(() => (data.value ?? []).filter((c) => c.ativo));

function atualizar(chave: string, valor: unknown) {
  emit('update:modelValue', { ...props.modelValue, [chave]: valor });
}

function campoVazio(tipo: string, valor: unknown): boolean {
  if (valor == null) return true;
  if (tipo === TipoCampoPersonalizado.BOOLEANO) return false;
  if (tipo === TipoCampoPersonalizado.MULTISSELECAO) {
    return !Array.isArray(valor) || valor.length === 0;
  }
  if (typeof valor === 'string') return valor.trim() === '';
  if (typeof valor === 'number') return Number.isNaN(valor);
  return false;
}

/** Preenche `destino` com erros de campos obrigatórios. Retorna se há erro. */
function validar(destino: ErrosFormulario): boolean {
  if (!habilitado.value) return false;
  let tem = false;
  for (const campo of campos.value) {
    if (!campo.obrigatorio) continue;
    const chaveErro = `personalizado.${campo.chave}`;
    if (campoVazio(campo.tipo, props.modelValue[campo.chave])) {
      destino[chaveErro] = `Informe ${campo.rotulo.toLocaleLowerCase('pt-BR')}`;
      tem = true;
    }
  }
  return tem;
}

defineExpose({ validar, campos });
</script>

<template>
  <template v-if="habilitado">
    <div v-if="isLoading" class="text-sm text-texto-secundario">Carregando campos…</div>
    <div v-else-if="campos.length" class="grid gap-4 sm:grid-cols-2">
      <CampoPersonalizado
        v-for="campo in campos"
        :key="campo.id"
        :campo="campo"
        :class="campo.tipo === 'TEXTO_LONGO' ? 'sm:col-span-2' : ''"
        :model-value="modelValue[campo.chave]"
        :erro="erros?.[`personalizado.${campo.chave}`]"
        @update:model-value="(v) => atualizar(campo.chave, v)"
      />
    </div>
    <p v-else class="text-sm text-texto-secundario">
      Nenhum campo personalizado configurado para esta entidade.
    </p>
  </template>
</template>
