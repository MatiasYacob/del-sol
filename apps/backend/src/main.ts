// #==========# IMPORTACIONES #==========#
// Habilita los metadatos que NestJS utiliza para resolver dependencias.
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { setupSwagger } from './config/swagger.config.js';
import { setupMiddlewares } from './middlewares/setup-middlewares.js';

// #==========# CONFIGURACIÓN DEL SERVIDOR #==========#
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  app.enableShutdownHooks();

  // #==========# MIDDLEWARES DEL SERVIDOR #==========#
  setupMiddlewares(app);

  // Todas las rutas de los controladores comienzan con /api.
  app.setGlobalPrefix('api');

  // #==========# DOCUMENTACIÓN SWAGGER #==========#
  setupSwagger(app);

  // #==========# ESCUCHA LOCAL #==========#
  // El servidor de desarrollo acepta conexiones únicamente desde este equipo.
  await app.listen(Number(config.get('PORT', 3000)), '127.0.0.1');
}

// #==========# INICIO DE LA APLICACIÓN #==========#
void bootstrap();
