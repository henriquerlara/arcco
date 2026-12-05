<script setup lang="ts">
import { computed, ref } from 'vue';
import { SEGMENTO_ROTULOS, type SegmentoEmpresa } from '@arcco/contratos';
import type { EmpresaPlataforma } from '@/services/plataforma';
import Button from '@/components/ui/Button.vue';
const props = defineProps<{
  empresas: EmpresaPlataforma[];
}>();
const emit = defineEmits<{
  selecionar: [id: string];
  nova: [];
}>();
const busca = ref('');
const filtradas = computed(() => {
  const q = busca.value.trim().toLowerCase();
  if (!q) return props.empresas;
  return props.empresas.filter((e) => {
    const nome = `${e.nome} ${e.nomeFantasia || ''}`.toLowerCase();
    return nome.includes(q) || String(e.segmento).toLowerCase().includes(q);
  });
});
function rotuloSegmento(seg: string) {
  return SEGMENTO_ROTULOS[seg as SegmentoEmpresa] ?? seg;
}
function usoEquipe(e: EmpresaPlataforma) {
  if (e.limiteUsuarios == null) return `${e.usuariosAtivos} ativos`;
  return `${e.usuariosAtivos} / ${e.limiteUsuarios}`;
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <label class="block min-w-[220px] flex-1 space-y-1.5 text-sm"
        >Buscar empresa
        <input
          v-model="busca"
          type="search"
          placeholder="Nome ou segmento"
          class="h-10 w-full rounded-md border border-borda px-3"
        />
      </label>
      <Button @click="emit('nova')">Nova empresa</Button>
    </div>

    <p v-if="!filtradas.length" class="text-sm text-texto-secundario">
      Nenhuma empresa encontrada.
    </p>

    <div class="overflow-hidden rounded-lg border border-borda bg-branco">
      <table class="min-w-full text-left text-sm">
        <thead class="border-b border-borda bg-marfim/60 text-texto-secundario">
          <tr>
            <th class="px-4 py-3 font-medium">Empresa</th>
            <th class="px-4 py-3 font-medium">Segmento</th>
            <th class="px-4 py-3 font-medium">Equipe</th>
            <th class="px-4 py-3 font-medium">Status</th>
            <th class="px-4 py-3 font-medium">Onboarding</th>
            <th class="px-4 py-3 font-medium"></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="empresa in filtradas"
            :key="empresa.id"
            class="border-b border-borda/70 last:border-0 hover:bg-marfim/40"
          >
            <td class="px-4 py-3">
              <div class="font-medium">{{ empresa.nomeFantasia || empresa.nome }}</div>
              <div v-if="empresa.nomeFantasia" class="text-xs text-texto-secundario">
                {{ empresa.nome }}
              </div>
            </td>
            <td class="px-4 py-3 text-texto-secundario">
              {{ rotuloSegmento(String(empresa.segmento)) }}
            </td>
            <td class="px-4 py-3">{{ usoEquipe(empresa) }}</td>
            <td class="px-4 py-3">
              <span
                class="inline-flex rounded-md px-2 py-0.5 text-xs font-medium"
                :class="empresa.ativa ? 'bg-sucesso/15 text-sucesso' : 'bg-erro/15 text-erro'"
              >
                {{ empresa.ativa ? 'Ativa' : 'Suspensa' }}
              </span>
            </td>
            <td class="px-4 py-3">
              <span
                class="rounded px-1.5 py-0.5 text-[11px]"
                :class="
                  empresa.onboardingConcluido
                    ? 'bg-sucesso/10 text-sucesso'
                    : 'bg-alerta/15 text-alerta'
                "
              >
                {{ empresa.onboardingConcluido ? 'Concluído' : 'Pendente' }}
              </span>
            </td>
            <td class="px-4 py-3 text-right">
              <Button tamanho="sm" variante="secundario" @click="emit('selecionar', empresa.id)"
                >Abrir</Button
              >
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
