import { Injectable, type ArgumentMetadata, type PipeTransform } from '@nestjs/common';
import { Erros } from '../erros/erros';

/** Os IDs públicos continuam strings; sua representação no banco agora é UUID. */
@Injectable()
export class UuidParamPipe implements PipeTransform {
  transform(valor: unknown, metadata: ArgumentMetadata) {
    if (metadata.type !== 'param' || !metadata.data) return valor;
    const identificador = metadata.data === 'id' || metadata.data.endsWith('Id');
    if (
      identificador &&
      (typeof valor !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(valor))
    ) {
      throw Erros.invalido('IDENTIFICADOR_INVALIDO', 'O identificador informado é inválido');
    }
    return valor;
  }
}
