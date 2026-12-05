import { Module } from '@nestjs/common';
import { SenhaService } from '../../common/auth/senha.service';
import { OperadorAuthService } from './operador-auth.service';
import { OperadorGuard } from './operador.guard';
import { PlataformaController } from './plataforma.controller';
import { PlataformaService } from './plataforma.service';

@Module({
  controllers: [PlataformaController],
  providers: [OperadorAuthService, OperadorGuard, PlataformaService, SenhaService],
})
export class PlataformaModule {}
