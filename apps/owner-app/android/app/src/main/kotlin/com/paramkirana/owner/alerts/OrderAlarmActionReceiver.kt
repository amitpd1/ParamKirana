package com.paramkirana.owner.alerts

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class OrderAlarmActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action == ACTION_SILENCE_ALARM) {
            val orderId = intent.getStringExtra(OrderAlarmService.EXTRA_ORDER_ID)
            OrderAlarmService.stopIfActive(
                context = context,
                orderId = orderId,
                reason = "SILENCED_BY_OWNER",
            )
        }
    }

    companion object {
        const val ACTION_SILENCE_ALARM = "com.paramkirana.owner.action.SILENCE_ORDER_ALARM"
    }
}
