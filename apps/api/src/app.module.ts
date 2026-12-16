import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AdaptersModule } from './adapters/adapters.module';
import { AuthController } from './common/auth/auth.controller';
import { MeController } from './common/auth/me.controller';
import { CoreModule } from './common/core.module';
import { isDevToolsEnabled } from './common/env-security';
import { DevSimulatorController } from './dev-tools/dev-simulator.controller';
import { RealtimeGateway } from './events/realtime.gateway';
import { HealthController } from './health/health.controller';
import { AgentGatewayModule } from './modules/agent-gateway/agent-gateway.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { OwnerAuthModule } from './modules/owner-auth/owner-auth.module';
import { OwnerCatalogModule } from './modules/owner-catalog/owner-catalog.module';
import { OwnerOrdersModule } from './modules/owner-orders/owner-orders.module';
import { StoresModule } from './modules/stores/stores.module';

const devToolsEnabled = isDevToolsEnabled();

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    CoreModule,
    AdaptersModule,
    OwnerAuthModule,
    StoresModule,
    OwnerCatalogModule,
    OwnerOrdersModule,
    AlertsModule,
    AgentGatewayModule,
  ],
  controllers: [
    HealthController,
    AuthController,
    MeController,
    ...(devToolsEnabled ? [DevSimulatorController] : []),
  ],
  providers: [RealtimeGateway],
})
export class AppModule {}
