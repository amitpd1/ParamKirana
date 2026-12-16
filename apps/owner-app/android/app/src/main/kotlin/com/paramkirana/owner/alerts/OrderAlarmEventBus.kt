package com.paramkirana.owner.alerts

import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

interface OrderAlarmEventListener {
    fun onNewOrderAlert(order: FcmOrderAlarmMessage.NewOrder)
    fun onAlarmCancelled(orderId: String?, reason: String?)
    fun onFcmTokenRefresh(token: String)
}

object OrderAlarmEventBus {
    private val ringing = AtomicBoolean(false)
    private val activeOrderRef = AtomicReference<FcmOrderAlarmMessage.NewOrder?>(null)
    private val listenerRef = AtomicReference<OrderAlarmEventListener?>(null)
    private val latestFcmTokenRef = AtomicReference<String?>(null)

    fun isRinging(): Boolean = ringing.get()

    fun getActiveOrder(): FcmOrderAlarmMessage.NewOrder? = activeOrderRef.get()

    fun getLatestFcmToken(): String? = latestFcmTokenRef.get()

    fun setListener(listener: OrderAlarmEventListener?) {
        listenerRef.set(listener)
    }

    fun markAlarmStarted(order: FcmOrderAlarmMessage.NewOrder) {
        activeOrderRef.set(order)
        ringing.set(true)
        listenerRef.get()?.onNewOrderAlert(order)
    }

    fun markAlarmStopped(orderId: String?, reason: String?) {
        val current = activeOrderRef.get()
        if (orderId != null && current != null && current.orderId != orderId) {
            return
        }
        ringing.set(false)
        activeOrderRef.set(null)
        listenerRef.get()?.onAlarmCancelled(orderId ?: current?.orderId, reason)
    }

    fun notifyFcmToken(token: String) {
        val cleaned = token.trim()
        if (cleaned.isNotEmpty()) {
            latestFcmTokenRef.set(cleaned)
            listenerRef.get()?.onFcmTokenRefresh(cleaned)
        }
    }

    internal fun resetForTest() {
        ringing.set(false)
        activeOrderRef.set(null)
        listenerRef.set(null)
        latestFcmTokenRef.set(null)
    }
}
