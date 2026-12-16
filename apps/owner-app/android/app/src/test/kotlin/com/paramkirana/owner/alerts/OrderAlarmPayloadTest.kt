package com.paramkirana.owner.alerts

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OrderAlarmPayloadTest {

    @After
    fun tearDown() {
        OrderAlarmEventBus.resetForTest()
    }

    @Test
    fun parsesValidNewOrderPayloadWithEscalationStep() {
        val parsed = OrderAlarmPayloadParser.parse(
            mapOf(
                "type" to "NEW_ORDER",
                "orderId" to "ord-123",
                "orderNumber" to "PK-1042",
                "totalPaise" to "45500",
                "storeId" to "store-ravi",
                "escalationStep" to "1",
            ),
        )

        assertTrue(parsed is FcmOrderAlarmMessage.NewOrder)
        val order = parsed as FcmOrderAlarmMessage.NewOrder
        assertEquals("ord-123", order.orderId)
        assertEquals("PK-1042", order.orderNumber)
        assertEquals(45500L, order.totalPaise)
        assertEquals("store-ravi", order.storeId)
        assertEquals(1, order.escalationStep)
    }

    @Test
    fun defaultsMissingEscalationStepToZero() {
        val parsed = OrderAlarmPayloadParser.parse(
            mapOf(
                "type" to "NEW_ORDER",
                "orderId" to "ord-1",
                "orderNumber" to "PK-0001",
                "totalPaise" to "10000",
                "storeId" to "store-1",
            ),
        )

        val order = parsed as FcmOrderAlarmMessage.NewOrder
        assertEquals(0, order.escalationStep)
    }

    @Test
    fun ignoresMalformedNewOrderPayloads() {
        val missingOrderId = OrderAlarmPayloadParser.parse(
            mapOf(
                "type" to "NEW_ORDER",
                "orderNumber" to "PK-1",
                "totalPaise" to "1000",
                "storeId" to "store-1",
            ),
        )
        assertEquals(FcmOrderAlarmMessage.Ignored, missingOrderId)

        val negativeTotal = OrderAlarmPayloadParser.parse(
            mapOf(
                "type" to "NEW_ORDER",
                "orderId" to "ord-1",
                "orderNumber" to "PK-1",
                "totalPaise" to "-500",
                "storeId" to "store-1",
            ),
        )
        assertEquals(FcmOrderAlarmMessage.Ignored, negativeTotal)

        val unknownType = OrderAlarmPayloadParser.parse(
            mapOf("type" to "PROMO", "orderId" to "ord-1"),
        )
        assertEquals(FcmOrderAlarmMessage.Ignored, unknownType)
    }

    @Test
    fun parsesValidCancelAlarmPayload() {
        val parsed = OrderAlarmPayloadParser.parse(
            mapOf(
                "type" to "CANCEL_ALARM",
                "orderId" to "ord-123",
                "storeId" to "store-ravi",
                "reason" to "DECLINED_TIMEOUT",
            ),
        )

        assertTrue(parsed is FcmOrderAlarmMessage.CancelAlarm)
        val cancel = parsed as FcmOrderAlarmMessage.CancelAlarm
        assertEquals("ord-123", cancel.orderId)
        assertEquals("store-ravi", cancel.storeId)
        assertEquals("DECLINED_TIMEOUT", cancel.reason)
    }

    @Test
    fun formatsIndianRupeesFromPaise() {
        assertEquals("₹0", OrderAlarmPayloadParser.formatInrFromPaise(0L))
        assertEquals("₹28.50", OrderAlarmPayloadParser.formatInrFromPaise(2850L))
        assertEquals("₹1,000", OrderAlarmPayloadParser.formatInrFromPaise(100000L))
        assertEquals("₹1,25,000", OrderAlarmPayloadParser.formatInrFromPaise(12500000L))
        assertEquals("₹1,00,00,000", OrderAlarmPayloadParser.formatInrFromPaise(1000000000L))
    }

    @Test
    fun eventBusIgnoresStaleCancelForDifferentOrderId() {
        val order = FcmOrderAlarmMessage.NewOrder(
            orderId = "ord-active",
            orderNumber = "PK-200",
            totalPaise = 25000L,
            storeId = "store-1",
        )
        OrderAlarmEventBus.markAlarmStarted(order)
        assertTrue(OrderAlarmEventBus.isRinging())

        // Cancel for an older order should NOT silence the newer active order
        OrderAlarmEventBus.markAlarmStopped(orderId = "ord-old", reason = "DECLINED_TIMEOUT")
        assertTrue(OrderAlarmEventBus.isRinging())
        assertEquals("ord-active", OrderAlarmEventBus.getActiveOrder()?.orderId)

        // Matching orderId silences cleanly
        OrderAlarmEventBus.markAlarmStopped(orderId = "ord-active", reason = "ACCEPTED")
        assertFalse(OrderAlarmEventBus.isRinging())
        assertNull(OrderAlarmEventBus.getActiveOrder())
    }

    @Test
    fun eventBusCachesFcmTokenBeforeListenerAttaches() {
        assertNull(OrderAlarmEventBus.getLatestFcmToken())
        OrderAlarmEventBus.notifyFcmToken("   ")
        assertNull(OrderAlarmEventBus.getLatestFcmToken())

        OrderAlarmEventBus.notifyFcmToken("  fcm-early-token-12345  ")
        assertEquals("fcm-early-token-12345", OrderAlarmEventBus.getLatestFcmToken())
    }
}
