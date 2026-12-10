import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AdaptersModule } from './adapters/adapters.module';
import { AuthController } from './common/auth/auth.controller';
import { CoreModule } from './common/core.module';
import { DevSimulatorController } from './dev-tools/dev-simulator.controller';
import { RealtimeGateway } from './events/realtime.gateway';
import { HealthController } from './health/health.controller';
import { OwnerAuthModule } from './modules/owner-auth/owner-auth.module';
import { OwnerCatalogModule } from './modules/owner-catalog/owner-catalog.module';
import { OwnerOrdersModule } from './modules/owner-orders/owner-orders.module';
import { StoresModule } from './modules/stores/stores.module';

const isProduction = process.env['NODE_ENV'] === 'production';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    CoreModule,
    AdaptersModule,
    OwnerAuthModule,
    StoresModule,
    OwnerCatalogModule,
    OwnerOrdersModule,
  ],
  controllers: [
    HealthController,
    AuthController,
    ...(isProduction ? [] : [DevSimulatorController]),
  ],
  providers: [RealtimeGateway],
})
export class AppModule {}
