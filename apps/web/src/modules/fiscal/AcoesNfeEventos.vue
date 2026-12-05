<script setup lang="ts">
/**
 * Carta de correção (CC-e) e envio de DANFE/XML por e-mail para NF-e autorizada.
 * Sem token Focus, o backend registra eventos simulados (mock) — nada vai à Sefaz nem ao e-mail real.
 */
import { computed, ref } from 'vue';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Mail, FilePenLine } from 'lucide-vue-next';
import { PermissaoComercial } from '@arcco/contratos';
import Button from '@/components/ui/Button.vue';
import Label from '@/components/ui/Label.vue';
import Input from '@/components/ui/Input.vue';
import Textarea from '@/components/ui/Textarea.vue';
import Badge from '@/components/ui/Badge.vue';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import { servicoNotasFiscais, type EventoNotaFiscalResumo } from '@/services';
import { useNotificacao } from '@/composables/useNotificacao';
import { formatarData } from '@/composables/formatadores';
import { useAutenticacaoStore } from '@/stores/autenticacao';
const props = defineProps<{
  notaId: string;
  status: string;
  /** E-mail do cliente (pré-preenche o campo). */
  emailPadrao?: string | null;
  eventos?: EventoNotaFiscalResumo[];
  /** Identifica uma nota demonstrativa, independentemente da integração atual. */
  simulado?: boolean;
}>();
const emit = defineEmits<{
  (e: 'atualizado'): void;
}>();
const auth = useAutenticacaoStore();
const queryClient = useQueryClient();
const { notificarErro, sucesso } = useNotificacao();
const autorizada = computed(() => props.status === 'AUTORIZADA');
const podeCce = computed(() => auth.temPermissaoComercial(PermissaoComercial.CARTA_CORRECAO));
const podeEmail = computed(() => auth.temPermissaoComercial(PermissaoComercial.EMITIR_NF));
const {
  data: integracao,
  isFetching,
  isError,
  refetch,
} = useQuery({
  queryKey: ['fiscal', 'status-homologacao'],
  queryFn: () => servicoNotasFiscais.statusHomologacao(),
  enabled: computed(() => autorizada.value && (podeCce.value || podeEmail.value)),
  staleTime: 0,
  retry: false,
});
const modoConfirmado = computed(
  () =>
    !isFetching.value &&
    !isError.value &&
    (integracao.value?.modo === 'mock' || integracao.value?.modo === 'focus'),
);
const simulacaoAcao = computed(() => integracao.value?.modo === 'mock');
const podeExecutarEventos = computed(
  () => modoConfirmado.value && (!props.simulado || simulacaoAcao.value),
);
const painel = ref<'cce' | 'email' | null>(null);
const correcao = ref('');
const confirmaCce = ref(false);
const enviandoCce = ref(false);
const emailsTexto = ref('');
const enviandoEmail = ref(false);
const tamanhoCorrecao = computed(() => correcao.value.trim().length);
const errosCce = criarErrosFormulario();
const errosEmail = criarErrosFormulario();
const listaEmails = computed(() =>
  emailsTexto.value
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean),
);
const emailsValidos = computed(
  () =>
    listaEmails.value.length >= 1 &&
    listaEmails.value.length <= 10 &&
    listaEmails.value.every((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
);
function validarCce(): boolean {
  limparErros(errosCce);
  const n = tamanhoCorrecao.value;
  if (n === 0) errosCce.correcao = 'Informe o texto da correção';
  else if (n < 15) errosCce.correcao = 'O texto da correção deve ter no mínimo 15 caracteres';
  else if (n > 1000) errosCce.correcao = 'O texto da correção deve ter no máximo 1000 caracteres';
  if (!confirmaCce.value) errosCce.confirmacao = 'Confirme para enviar a carta de correção';
  return !temErros(errosCce);
}
function validarEmail(): boolean {
  limparErros(errosEmail);
  if (!listaEmails.value.length) errosEmail.emails = 'Informe ao menos um e-mail';
  else if (!emailsValidos.value) errosEmail.emails = 'Informe de 1 a 10 e-mails válidos';
  return !temErros(errosEmail);
}
function abrir(qual: 'cce' | 'email') {
  painel.value = painel.value === qual ? null : qual;
  limparErros(errosCce);
  limparErros(errosEmail);
  if (qual === 'email' && !emailsTexto.value && props.emailPadrao) {
    emailsTexto.value = props.emailPadrao;
  }
}
function aposAcao() {
  void queryClient.invalidateQueries({ queryKey: ['fiscal'] });
  emit('atualizado');
}
async function enviarCce() {
  if (!podeCce.value || !podeExecutarEventos.value || enviandoCce.value) return;
  if (!validarCce()) return;
  enviandoCce.value = true;
  try {
    const r = await servicoNotasFiscais.cartaCorrecao(props.notaId, {
      correcao: correcao.value.trim(),
    });
    sucesso(
      r.mock
        ? `CC-e demonstrativa — sem efeito na Sefaz · seq. ${r.evento.numeroSequencia ?? '—'}`
        : `CC-e autorizada · seq. ${r.evento.numeroSequencia ?? '—'}`,
    );
    correcao.value = '';
    confirmaCce.value = false;
    painel.value = null;
    aposAcao();
  } catch (e) {
    notificarErro(e);
  } finally {
    enviandoCce.value = false;
  }
}
async function enviarEmail() {
  if (!podeEmail.value || !podeExecutarEventos.value || enviandoEmail.value) return;
  if (!validarEmail()) return;
  enviandoEmail.value = true;
  try {
    const r = await servicoNotasFiscais.enviarEmail(props.notaId, { emails: listaEmails.value });
    sucesso(
      r.envioReal
        ? 'Envio de e-mail agendado na Focus'
        : 'Demonstração de e-mail concluída — nada foi enviado',
    );
    painel.value = null;
    aposAcao();
  } catch (e) {
    notificarErro(e);
  } finally {
    enviandoEmail.value = false;
  }
}
function rotuloEvento(ev: EventoNotaFiscalResumo) {
  if (ev.tipo === 'CCE') return `CC-e${ev.numeroSequencia ? ` #${ev.numeroSequencia}` : ''}`;
  return 'E-mail DANFE/XML';
}
function rotuloStatusEvento(status: string) {
  const rotulos: Record<string, string> = {
    AUTORIZADO: 'Autorizado',
    REJEITADO: 'Rejeitado',
    AGENDADO: 'Agendado',
    ERRO: 'Erro',
  };
  return rotulos[status] ?? 'Em processamento';
}
function varianteEvento(status: string) {
  if (status === 'AUTORIZADO' || status === 'AGENDADO') return 'sucesso';
  if (status === 'REJEITADO' || status === 'ERRO') return 'erro';
  return 'neutro';
}
</script>

<template>
  <div class="space-y-2 border-t border-borda pt-2 text-sm" data-testid="acoes-nfe-eventos">
    <p class="text-xs font-semibold text-texto-secundario">Carta de correção e e-mail</p>

    <p v-if="!autorizada" class="text-xs text-texto-secundario">
      Disponível apenas para NF-e autorizada.
    </p>
    <p v-else-if="!podeCce && !podeEmail" class="text-xs text-texto-secundario">
      Seu acesso não permite enviar cartas de correção ou e-mails fiscais.
    </p>
    <div v-else-if="!modoConfirmado" class="space-y-2 text-xs text-texto-secundario">
      <p>
        {{
          isError
            ? 'Não foi possível confirmar o estado da integração fiscal.'
            : 'Consultando a integração fiscal…'
        }}
      </p>
      <Button v-if="isError" tamanho="sm" variante="contorno" @click="refetch()">
        Consultar integração novamente
      </Button>
    </div>
    <p v-else-if="simulado && !simulacaoAcao" class="text-xs text-alerta">
      Esta nota é demonstrativa. Carta de correção e e-mail estão indisponíveis com a integração
      real ativa.
    </p>
    <template v-else>
      <p v-if="simulacaoAcao" class="text-[11px] text-alerta">
        Demonstração: a carta de correção e o e-mail serão apenas simulados. Nada será enviado à
        Sefaz ou aos destinatários.
      </p>
      <div class="flex flex-wrap gap-2">
        <Button
          v-if="podeCce"
          variante="contorno"
          tamanho="sm"
          data-testid="btn-cce"
          @click="abrir('cce')"
        >
          <FilePenLine class="size-4" />
          {{ simulacaoAcao ? 'Simular carta de correção' : 'Carta de correção' }}
        </Button>
        <Button
          v-if="podeEmail"
          variante="contorno"
          tamanho="sm"
          data-testid="btn-email"
          @click="abrir('email')"
        >
          <Mail class="size-4" /> {{ simulacaoAcao ? 'Simular e-mail' : 'Enviar e-mail' }}
        </Button>
      </div>

      <div v-if="painel === 'cce'" class="space-y-2 rounded border border-borda bg-superficie p-2">
        <Label obrigatorio>Texto da correção (15 a 1000 caracteres)</Label>
        <Textarea v-model="correcao" :rows="4" maxlength="1000" :invalido="!!errosCce.correcao" />
        <MensagemErro :mensagem="errosCce.correcao" />
        <p class="text-[11px] text-texto-secundario">
          {{ tamanhoCorrecao }}/1000 · Não corrige valores, impostos, dados cadastrais do
          emitente/destinatário (CNPJ/IE) nem data de emissão.
        </p>
        <label class="flex items-center gap-2 text-xs">
          <input v-model="confirmaCce" type="checkbox" />
          {{
            simulacaoAcao
              ? 'Confirmo a simulação desta carta de correção'
              : 'Confirmo o envio desta carta de correção'
          }}
        </label>
        <MensagemErro :mensagem="errosCce.confirmacao" />
        <Button tamanho="sm" :carregando="enviandoCce" @click="enviarCce">
          {{ simulacaoAcao ? 'Simular CC-e' : 'Enviar CC-e' }}
        </Button>
      </div>

      <div
        v-if="painel === 'email'"
        class="space-y-2 rounded border border-borda bg-superficie p-2"
      >
        <Label obrigatorio>Destinatários (até 10, separados por vírgula)</Label>
        <Input
          v-model="emailsTexto"
          placeholder="cliente@empresa.com"
          :invalido="!!errosEmail.emails"
        />
        <MensagemErro :mensagem="errosEmail.emails" />
        <Button tamanho="sm" :carregando="enviandoEmail" @click="enviarEmail">
          {{ simulacaoAcao ? 'Simular e-mail de DANFE/XML' : 'Enviar DANFE/XML' }}
        </Button>
      </div>
    </template>

    <ul v-if="eventos?.length" class="space-y-1 text-xs text-texto-secundario">
      <li v-for="ev in eventos" :key="ev.id" class="flex flex-wrap items-center gap-1.5">
        <Badge :variante="varianteEvento(ev.status)">{{ rotuloStatusEvento(ev.status) }}</Badge>
        <span class="text-texto">{{ rotuloEvento(ev) }}</span>
        <span v-if="ev.mock">(simulação)</span>
        <span>· {{ formatarData(ev.criadoEm) }}</span>
        <span v-if="ev.emails?.length">· {{ ev.emails.join(', ') }}</span>
        <span v-if="ev.texto" class="w-full truncate">{{ ev.texto }}</span>
      </li>
    </ul>
  </div>
</template>
