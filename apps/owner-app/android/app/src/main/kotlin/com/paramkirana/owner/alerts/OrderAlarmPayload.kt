package com.paramkirana.owner.alerts

sealed class FcmOrderAlarmMessage {
    data class NewOrder(
        val orderId: String,
        val orderNumber: String,
        val totalPaise: Long,
        val storeId: String,
        val escalationStep: Int = 0,
    ) : FcmOrderAlarmMessage() {
        fun toMethodChannelMap(): Map<String, Any> = mapOf(
            "orderId" to orderId,
            "orderNumber" to orderNumber,
            "totalPaise" to totalPaise,
            "storeId" to storeId,
            "escalationStep" to escalationStep,
        )
    }

    data class CancelAlarm(
        val orderId: String,
        val storeId: String? = null,
        val reason: String? = null,
    ) : FcmOrderAlarmMessage() {
        fun toMethodChannelMap(): Map<String, Any?> = mapOf(
            "orderId" to orderId,
            "storeId" to storeId,
            "reason" to reason,
        )
    }

    data object Ignored : FcmOrderAlarmMessage()
}

object OrderAlarmPayloadParser {
    const val TYPE_NEW_ORDER = "NEW_ORDER"
    const val TYPE_CANCEL_ALARM = "CANCEL_ALARM"

    fun parse(data: Map<String, String>): FcmOrderAlarmMessage {
        val type = data["type"]?.trim() ?: return FcmOrderAlarmMessage.Ignored
        return when (type) {
            TYPE_NEW_ORDER -> parseNewOrder(data)
            TYPE_CANCEL_ALARM -> parseCancelAlarm(data)
            else -> FcmOrderAlarmMessage.Ignored
        }
    }

    private fun parseNewOrder(data: Map<String, String>): FcmOrderAlarmMessage {
        val orderId = data["orderId"]?.trim().orEmpty()
        val orderNumber = data["orderNumber"]?.trim().orEmpty()
        val storeId = data["storeId"]?.trim().orEmpty()
        val totalPaise = data["totalPaise"]?.trim()?.toLongOrNull() ?: return FcmOrderAlarmMessage.Ignored

        if (orderId.isEmpty() || orderNumber.isEmpty() || storeId.isEmpty() || totalPaise < 0L) {
            return FcmOrderAlarmMessage.Ignored
        }

        val escalationStep = (data["escalationStep"]?.trim()?.toIntOrNull() ?: 0).coerceAtLeast(0)
        return FcmOrderAlarmMessage.NewOrder(
            orderId = orderId,
            orderNumber = orderNumber,
            totalPaise = totalPaise,
            storeId = storeId,
            escalationStep = escalationStep,
        )
    }

    private fun parseCancelAlarm(data: Map<String, String>): FcmOrderAlarmMessage {
        val orderId = data["orderId"]?.trim().orEmpty()
        if (orderId.isEmpty()) {
            return FcmOrderAlarmMessage.Ignored
        }
        val storeId = data["storeId"]?.trim()?.takeIf { it.isNotEmpty() }
        val reason = data["reason"]?.trim()?.takeIf { it.isNotEmpty() }
        return FcmOrderAlarmMessage.CancelAlarm(
            orderId = orderId,
            storeId = storeId,
            reason = reason,
        )
    }

    /**
     * Formats integer paise into Indian Rupee grouping (e.g. 12500000 -> "₹1,25,000", 2850 -> "₹28.50").
     */
    fun formatInrFromPaise(paise: Long): String {
        val negative = paise < 0L
        val absPaise = if (negative) -paise else paise
        val rupees = absPaise / 100L
        val remPaise = absPaise % 100L
        val groupedRupees = groupIndianDigits(rupees.toString())
        val prefix = if (negative) "-₹" else "₹"
        return if (remPaise == 0L) {
            "$prefix$groupedRupees"
        } else {
            "$prefix$groupedRupees.${remPaise.toString().padStart(2, '0')}"
        }
    }

    private fun groupIndianDigits(digits: String): String {
        if (digits.length <= 3) return digits
        val lastThree = digits.takeLast(3)
        val rest = digits.dropLast(3)
        val groupedRest = StringBuilder()
        var idx = rest.length
        while (idx > 0) {
            val start = (idx - 2).coerceAtLeast(0)
            if (groupedRest.isNotEmpty()) {
                groupedRest.insert(0, ',')
            }
            groupedRest.insert(0, rest.substring(start, idx))
            idx = start
        }
        return "$groupedRest,$lastThree"
    }
}
