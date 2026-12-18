import { Module } from '@nestjs/common';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { AdSlotsController } from './ad-slots.controller';
import { AdSlotService } from './ad-slots.service';

@Module({
  imports: [FeatureFlagsModule],
  controllers: [AdSlotsController],
  providers: [AdSlotService],
  exports: [AdSlotService],
})
export class AdSlotsModule {}
