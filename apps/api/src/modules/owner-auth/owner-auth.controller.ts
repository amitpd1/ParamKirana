import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { RegisterDeviceTokenSchema } from '@paramkirana/shared';
import { CurrentUser, JwtAuthGuard } from '../../common/auth/auth.guard';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { type RegisterDeviceTokenInput, OwnerAuthService } from './owner-auth.service';

@Controller('api/v1/owner')
export class OwnerAuthController {
  constructor(private readonly ownerAuthService: OwnerAuthService) {}

  @Post('device-token')
  @UseGuards(JwtAuthGuard)
  async registerDeviceToken(
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(RegisterDeviceTokenSchema)) body: RegisterDeviceTokenInput,
  ) {
    return this.ownerAuthService.registerDeviceToken(user, body);
  }
}
