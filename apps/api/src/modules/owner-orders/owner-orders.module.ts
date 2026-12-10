import { Module } from '@nestjs/common';
import { DeliveryLinkController } from './delivery-link.controller';
import { OwnerOrdersController } from './owner-orders.controller';
import { OwnerOrdersService } from './owner-orders.service';

@Module({
  controllers: [OwnerOrdersController, DeliveryLinkController],
  providers: [OwnerOrdersService],
  exports: [OwnerOrdersService],
})
export class OwnerOrdersModule {}
