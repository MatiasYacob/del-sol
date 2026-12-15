// #==========# IMPORTACIONES #==========#
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// #==========# CONFIGURACIÓN DEL MIDDLEWARE CORS #==========#
// NestJS registra el middleware a través de enableCors.
// El origen debe coincidir con el utilizado por el navegador del frontend.
export function setupCors(app: INestApplication): void {
  const config = app.get(ConfigService);

  app.enableCors({
    origin: config.get<string>('FRONTEND_ORIGIN', 'http://localhost:5173'),
    credentials: true,
  });
}
