<script setup lang="ts">
import { computed } from 'vue';
import {
  PopoverArrow,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from 'radix-vue';
import { CircleHelp } from 'lucide-vue-next';
import { entradaGlossario, type ChaveGlossario } from '@/composables/glossario';
import { cn } from '@/composables/cn';

const props = defineProps<{
  /** Chave do glossário (preferencial). */
  termo?: ChaveGlossario | string;
  /** Sobrescreve o título do glossário. */
  titulo?: string;
  /** Sobrescreve o texto do glossário. */
  texto?: string;
  class?: string;
}>();

const entrada = computed(() => (props.termo ? entradaGlossario(props.termo) : null));

const tituloExibido = computed(
  () => props.titulo?.trim() || entrada.value?.titulo || 'Ajuda',
);
const textoExibido = computed(
  () => props.texto?.trim() || entrada.value?.texto || '',
);
</script>

<template>
  <span :class="cn('inline-flex items-center gap-1 align-middle', props.class)">
    <slot />
    <PopoverRoot v-if="textoExibido">
      <PopoverTrigger
        type="button"
        class="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-texto-secundario transition-colors hover:bg-marfim hover:text-texto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-carvao/20"
        :aria-label="`O que significa ${tituloExibido}`"
      >
        <CircleHelp class="size-3.5" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          side="top"
          :side-offset="6"
          :collision-padding="8"
          class="z-[70] max-w-xs rounded-md border border-borda bg-branco p-3 shadow-flutuante animate-fade-in outline-none"
        >
          <p class="text-xs font-semibold text-texto">{{ tituloExibido }}</p>
          <p class="mt-1 text-xs leading-relaxed text-texto-secundario">{{ textoExibido }}</p>
          <PopoverArrow class="fill-branco stroke-borda" :width="10" :height="5" />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </span>
</template>
