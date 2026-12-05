import { Body, Controller, Get, Param, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ModulosEmpresa } from '@arcco/contratos';
import { Publico } from '../../common/decorators/publico.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { OperadorAtual, OperadorGuard, OperadorPublico } from './operador.guard';
import { OperadorAuthService, type OperadorAutenticado } from './operador-auth.service';
import {
  alterarModulosSchema,
  atualizarEmpresaPlataformaSchema,
  criarEmpresaPlataformaSchema,
  type AtualizarEmpresaPlataformaInput,
  type CriarEmpresaPlataformaInput,
} from './plataforma.schemas';
import { PlataformaService } from './plataforma.service';

const loginSchema = z.object({ email: z.string().email(), senha: z.string().min(1).max(1024) }).strict();

// Publico ignora APENAS a autenticação comercial. O guard de operador protege este controller.
@Publico()
@UseGuards(OperadorGuard)
@Controller('plataforma')
export class PlataformaController {
  constructor(
    private readonly auth: OperadorAuthService,
    private readonly plataforma: PlataformaService,
  ) {}

  @OperadorPublico()
  @Post('entrar')
  entrar(
    @Body(new ZodValidationPipe(loginSchema)) dto: z.infer<typeof loginSchema>,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) resposta: FastifyReply,
  ) {
    return this.auth.entrar(dto.email, dto.senha, req.ip, resposta);
  }

  @Get('sessao')
  sessao(@OperadorAtual() operador: OperadorAutenticado) {
    return operador;
  }

  @Post('sair')
  sair(@Res({ passthrough: true }) resposta: FastifyReply) {
    return this.auth.sair(resposta);
  }

  @Get('empresas')
  empresas() {
    return this.plataforma.listar();
  }

  @Get('empresas/:id')
  empresa(@Param('id') id: string) {
    return this.plataforma.obter(id);
  }

  @Post('empresas')
  criar(
    @Body(new ZodValidationPipe(criarEmpresaPlataformaSchema)) dto: CriarEmpresaPlataformaInput,
    @OperadorAtual() operador: OperadorAutenticado,
  ) {
    return this.plataforma.criar(dto, operador.email);
  }

  @Patch('empresas/:id')
  atualizar(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(atualizarEmpresaPlataformaSchema)) dto: AtualizarEmpresaPlataformaInput,
    @OperadorAtual() operador: OperadorAutenticado,
  ) {
    return this.plataforma.atualizar(id, dto, operador.email);
  }

  @Patch('empresas/:id/modulos')
  modulos(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(alterarModulosSchema)) dto: { modulos: Partial<ModulosEmpresa> },
    @OperadorAtual() operador: OperadorAutenticado,
  ) {
    return this.plataforma.definirModulos(id, dto.modulos, operador.email);
  }

  @Post('empresas/:id/redefinir-senha-proprietario')
  redefinirSenha(
    @Param('id') id: string,
    @OperadorAtual() operador: OperadorAutenticado,
  ) {
    return this.plataforma.redefinirSenhaProprietario(id, operador.email);
  }
}
