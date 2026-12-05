<script setup lang="ts">
defineProps<{
  mensagem?: string | null;
}>();
</script>

<template>
  <p v-if="mensagem" class="text-xs text-erro">{{ mensagem }}</p>
</template>
