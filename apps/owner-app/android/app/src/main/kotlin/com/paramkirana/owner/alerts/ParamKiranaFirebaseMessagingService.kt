package com.paramkirana.owner.alerts

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Receives high-priority DATA-ONLY FCM messages from the ParamKirana server escalation engine.
 * Never logs phone numbers, addresses, or push tokens.
 */
class ParamKiranaFirebaseMessagingService : FirebaseMessagingService() {

    override fun onMessageReceived(message: RemoteMessage) {
        if (message.data.isEmpty()) {
            return
        }
        when (val parsed = OrderAlarmPayloadParser.parse(message.data)) {
            is FcmOrderAlarmMessage.NewOrder -> {
                OrderAlarmService.startForOrder(applicationContext, parsed)
            }
            is FcmOrderAlarmMessage.CancelAlarm -> {
                OrderAlarmService.stopIfActive(
                    context = applicationContext,
                    orderId = parsed.orderId,
                    reason = parsed.reason,
                )
            }
            FcmOrderAlarmMessage.Ignored -> Unit
        }
    }

    override fun onNewToken(token: String) {
        OrderAlarmEventBus.notifyFcmToken(token)
    }
}
