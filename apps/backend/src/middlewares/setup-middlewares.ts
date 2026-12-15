// #==========# IMPORTACIONES #==========#
import type { INestApplication } from '@nestjs/common';
import { setupCors } from './cors.middleware.js';

// #==========# REGISTRO DE MIDDLEWARES #==========#
// Punto de entrada para configurar los middlewares explícitos del servidor.
// El procesamiento JSON permanece a cargo de NestJS y Express.
export function setupMiddlewares(app: INestApplication): void {
  setupCors(app);
}
