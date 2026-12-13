import { Module } from '@nestjs/common';
import { ALERT_QUEUE_ADAPTER, BullMqAlertQueueAdapter } from './alerts-queue.adapter';
import { AlertsService } from './alerts.service';

@Module({
  providers: [
    {
      provide: ALERT_QUEUE_ADAPTER,
      useClass: BullMqAlertQueueAdapter,
    },
    AlertsService,
  ],
  exports: [AlertsService],
})
export class AlertsModule {}
