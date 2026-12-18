import {
  Body,
  Controller,
  Headers,
  Param,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import { type UpsertCartInput, UpsertCartSchema } from '@paramkirana/shared';
import { JwtTokenService } from '../../common/auth/jwt.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  type CartActorContext,
  CartService,
  type ValidatedCartResponse,
} from './cart.service';

@Controller('api/v1/storefront')
export class CartController {
  constructor(
    private readonly cartService: CartService,
    private readonly jwtService: JwtTokenService,
  ) {}

  @Put(':slug/cart')
  async upsertCart(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(UpsertCartSchema)) body: UpsertCartInput,
    @Headers('authorization') authorizationHeader?: string,
    @Headers('x-cart-session') cartSessionHeader?: string,
  ): Promise<ValidatedCartResponse> {
    const actor: CartActorContext = {};

    if (authorizationHeader) {
      if (!authorizationHeader.startsWith('Bearer ')) {
        throw new UnauthorizedException('Invalid Authorization header');
      }
      const token = authorizationHeader.slice('Bearer '.length).trim();
      const user = await this.jwtService.verifyAccessToken(token);
      actor.userId = user.sub;
    } else if (cartSessionHeader && cartSessionHeader.trim().length >= 8) {
      actor.sessionToken = cartSessionHeader.trim().slice(0, 128);
    }

    return this.cartService.validateAndUpsertCart(slug, body, actor);
  }
}
