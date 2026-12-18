import { Module } from '@nestjs/common';
import {
  FEATURE_FLAG_CACHE_ADAPTER,
  ValkeyFeatureFlagCacheAdapter,
} from './feature-flag-cache.adapter';
import { FeatureFlagService } from './feature-flag.service';

@Module({
  providers: [
    {
      provide: FEATURE_FLAG_CACHE_ADAPTER,
      useClass: ValkeyFeatureFlagCacheAdapter,
    },
    FeatureFlagService,
  ],
  exports: [FeatureFlagService, FEATURE_FLAG_CACHE_ADAPTER],
})
export class FeatureFlagsModule {}
