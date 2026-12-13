import { Module } from '@nestjs/common';
import { OwnerCatalogModule } from '../owner-catalog/owner-catalog.module';
import { StoresModule } from '../stores/stores.module';
import { AgentGatewayController } from './agent-gateway.controller';
import { AgentGatewayService } from './agent-gateway.service';
import { AGENT_RATE_LIMITER, ValkeyAgentRateLimiter } from './agent-rate-limiter';

@Module({
  imports: [OwnerCatalogModule, StoresModule],
  controllers: [AgentGatewayController],
  providers: [
    {
      provide: AGENT_RATE_LIMITER,
      useClass: ValkeyAgentRateLimiter,
    },
    AgentGatewayService,
  ],
  exports: [AgentGatewayService],
})
export class AgentGatewayModule {}
