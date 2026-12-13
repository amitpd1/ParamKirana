import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, JwtAuthGuard, Roles } from '../../common/auth/auth.guard';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import {
  type AgentConfigResponse,
  type AgentExecuteResponse,
  AgentGatewayService,
} from './agent-gateway.service';

@Controller('api/v1/owner/agent')
@UseGuards(JwtAuthGuard)
@Roles('OWNER', 'ADMIN')
export class AgentGatewayController {
  constructor(private readonly agentGatewayService: AgentGatewayService) {}

  @Get('config')
  async getConfig(@CurrentUser() user: AccessTokenPayload): Promise<AgentConfigResponse> {
    return this.agentGatewayService.getAgentConfig(user);
  }

  @Post('execute')
  @HttpCode(HttpStatus.OK)
  async execute(
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: unknown,
  ): Promise<AgentExecuteResponse> {
    return this.agentGatewayService.executeTool(user, body);
  }
}
