import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { Resource } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

let sdk: NodeSDK | null = null;

/**
 * Headers OTLP no formato padrão:
 * `OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20xxxx,X-Scope-OrgID=1`
 * (valores URL-encoded, separados por vírgula).
 */
function headersOtlp(): Record<string, string> | undefined {
  const bruto = process.env.OTEL_EXPORTER_OTLP_HEADERS?.trim();
  if (!bruto) return undefined;
  const headers: Record<string, string> = {};
  for (const parte of bruto.split(',')) {
    const i = parte.indexOf('=');
    if (i <= 0) continue;
    const chave = parte.slice(0, i).trim();
    const valor = decodeURIComponent(parte.slice(i + 1).trim());
    if (chave) headers[chave] = valor;
  }
  return Object.keys(headers).length ? headers : undefined;
}

/** Aceita base `…/otlp` ou URL já com `/v1/traces|metrics`. */
function urlOtlp(endpoint: string, caminho: 'traces' | 'metrics'): string {
  const base = endpoint.replace(/\/$/, '');
  if (base.endsWith(`/v1/${caminho}`)) return base;
  if (base.endsWith('/v1')) return `${base}/${caminho}`;
  return `${base}/v1/${caminho}`;
}

/**
 * Inicializa OpenTelemetry. Chamar ANTES de importar o Nest.
 * Destino padrão: Grafana Cloud (OTLP gateway) — nada é gravado no Postgres.
 */
export function iniciarObservabilidade(): void {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!endpoint) {
    return;
  }

  const nomeServico = process.env.OTEL_SERVICE_NAME || 'arcco-api';
  const headers = headersOtlp();

  sdk = new NodeSDK({
    resource: new Resource({ [ATTR_SERVICE_NAME]: nomeServico }),
    traceExporter: new OTLPTraceExporter({
      url: urlOtlp(endpoint, 'traces'),
      headers,
    }),
    metricReader: new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter({
        url: urlOtlp(endpoint, 'metrics'),
        headers,
      }),
    }),
    instrumentations: [getNodeAutoInstrumentations()],
  });

  try {
    sdk.start();
  } catch (erro) {
    // eslint-disable-next-line no-console
    console.error('Falha ao iniciar OpenTelemetry:', erro);
  }
}
