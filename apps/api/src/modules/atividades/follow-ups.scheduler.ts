import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { FollowUpsService } from './follow-ups.service';
/** Intervalo do job real (não depende de abrir o dashboard). */
const INTERVALO_MS = 5 * 60000;
@Injectable()
export class FollowUpsScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('FollowUpsScheduler');
  private timer: NodeJS.Timeout | null = null;
  private rodando = false;
  constructor(private readonly followUps: FollowUpsService) {}
  onModuleInit() {
    if (process.env.FOLLOWUP_SCHEDULER === '0') {
      this.logger.log('Scheduler de follow-up desligado (FOLLOWUP_SCHEDULER=0)');
      return;
    }
    // Primeira passagem após subida (atraso curto para o Prisma conectar).
    setTimeout(() => void this.tick(), 15000);
    this.timer = setInterval(() => void this.tick(), INTERVALO_MS);
    this.logger.log(`Scheduler de follow-up ativo a cada ${INTERVALO_MS / 60000} min`);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  private async tick() {
    if (this.rodando) return;
    this.rodando = true;
    try {
      const r = await this.followUps.processarTodas();
      if (r.criados > 0) {
        this.logger.log(`Follow-ups criados: ${r.criados} (empresas=${r.empresas})`);
      }
    } catch (erro) {
      this.logger.warn(`Tick follow-up falhou: ${(erro as Error).message}`);
    } finally {
      this.rodando = false;
    }
  }
}
