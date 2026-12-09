import { Global, Module } from '@nestjs/common';
import { JwtAuthGuard } from './auth/auth.guard';
import { JwtTokenService } from './auth/jwt.service';
import { OtpSecurityService } from './auth/otp.service';
import { FeatureFlagResolverService } from './feature-flag-resolver.service';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [
    PrismaService,
    JwtTokenService,
    OtpSecurityService,
    JwtAuthGuard,
    FeatureFlagResolverService,
  ],
  exports: [
    PrismaService,
    JwtTokenService,
    OtpSecurityService,
    JwtAuthGuard,
    FeatureFlagResolverService,
  ],
})
export class CoreModule {}
