import { Module } from '@nestjs/common';
import { AdSlotsModule } from '../ad-slots/ad-slots.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { StorefrontController } from './storefront.controller';
import { StorefrontService } from './storefront.service';

@Module({
  imports: [FeatureFlagsModule, AdSlotsModule],
  controllers: [StorefrontController],
  providers: [StorefrontService],
  exports: [StorefrontService],
})
export class StorefrontModule {}
