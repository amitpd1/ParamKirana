import { Module } from '@nestjs/common';
import { AgentGatewayController } from './agent-gateway.controller';
import { AgentGatewayService } from './agent-gateway.service';
import { AGENT_RATE_LIMITER, ValkeyAgentRateLimiter } from './agent-rate-limiter';

@Module({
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
