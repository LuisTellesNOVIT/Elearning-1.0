import { Injectable, type PipeTransform } from '@nestjs/common';
import { noEncontrado } from '../seguridad/alcance.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id de la ruta: un valor que no es UUID no existe, así que responde 404 NO_ENCONTRADO. */
@Injectable()
export class IdPipe implements PipeTransform<string, string> {
  transform(valor: string): string {
    if (!UUID.test(valor)) throw noEncontrado();
    return valor.toLowerCase();
  }
}
