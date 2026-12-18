import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { type RecordAdEventInput, RecordAdEventSchema } from '@paramkirana/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AdSlotService, type RecordAdEventResult } from './ad-slots.service';

@Controller('api/v1/storefront')
export class AdSlotsController {
  constructor(private readonly adSlotService: AdSlotService) {}

  @Post(':slug/ad-events')
  @HttpCode(HttpStatus.ACCEPTED)
  async recordAdEvent(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(RecordAdEventSchema)) body: RecordAdEventInput,
  ): Promise<RecordAdEventResult> {
    return this.adSlotService.recordAdEvent(slug, body);
  }
}
