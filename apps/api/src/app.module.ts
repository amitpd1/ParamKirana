import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AdaptersModule } from './adapters/adapters.module';
import { AuthController } from './common/auth/auth.controller';
import { JwtAuthGuard } from './common/auth/auth.guard';
import { JwtTokenService } from './common/auth/jwt.service';
import { OtpSecurityService } from './common/auth/otp.service';
import { PrismaService } from './common/prisma.service';
import { DevSimulatorController } from './dev-tools/dev-simulator.controller';
import { RealtimeGateway } from './events/realtime.gateway';
import { HealthController } from './health/health.controller';

const isProduction = process.env['NODE_ENV'] === 'production';

@Module({
  imports: [EventEmitterModule.forRoot(), AdaptersModule],
  controllers: [
    HealthController,
    AuthController,
    ...(isProduction ? [] : [DevSimulatorController]),
  ],
  providers: [
    PrismaService,
    JwtTokenService,
    OtpSecurityService,
    JwtAuthGuard,
    RealtimeGateway,
  ],
  exports: [PrismaService, JwtTokenService, OtpSecurityService, JwtAuthGuard],
})
export class AppModule {}
