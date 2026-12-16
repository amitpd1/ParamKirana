package com.paramkirana.owner.alerts

import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessaging
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * Exposes `com.paramkirana/order_alarm` MethodChannel between Flutter and native Kotlin alarm services.
 */
class OrderAlarmMethodChannelHandler(
    private val context: Context,
    messenger: BinaryMessenger,
) : MethodChannel.MethodCallHandler, OrderAlarmEventListener {

    private val channel = MethodChannel(messenger, CHANNEL_NAME)
    private val mainHandler = Handler(Looper.getMainLooper())

    fun attach() {
        channel.setMethodCallHandler(this)
        OrderAlarmEventBus.setListener(this)
        OrderAlarmChannelFactory.ensureChannel(context)
    }

    fun detach() {
        OrderAlarmEventBus.setListener(null)
        channel.setMethodCallHandler(null)
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "startAlarm" -> handleStartAlarm(call, result)
            "stopAlarm" -> handleStopAlarm(call, result)
            "isAlarmRinging" -> result.success(OrderAlarmEventBus.isRinging())
            "getActiveAlarmOrder" -> result.success(OrderAlarmEventBus.getActiveOrder()?.toMethodChannelMap())
            "checkBatteryOptimization" -> result.success(buildAlertHealthMap())
            "requestIgnoreBatteryOptimization" ->
                result.success(OemSettingsRouter.openRequestIgnoreBatteryOptimization(context))
            "openOemAutostartSettings" ->
                result.success(OemSettingsRouter.openOemAutostartSettings(context, Build.MANUFACTURER))
            "openNotificationSettings" ->
                result.success(OemSettingsRouter.openNotificationSettings(context))
            "openBatterySettings" ->
                result.success(OemSettingsRouter.openBatteryOptimizationSettings(context))
            "getDevicePushRegistrationInfo" -> handleGetDevicePushRegistrationInfo(result)
            else -> result.notImplemented()
        }
    }

    private fun handleStartAlarm(call: MethodCall, result: MethodChannel.Result) {
        val orderId = call.argument<String>("orderId")?.trim().orEmpty()
        if (orderId.isEmpty()) {
            result.error("INVALID_ARGS", "orderId is required", null)
            return
        }
        val orderNumber = call.argument<String>("orderNumber")?.trim().takeUnless { it.isNullOrEmpty() }
            ?: orderId.takeLast(6)
        val totalPaise = (call.argument<Number>("totalPaise")?.toLong() ?: 0L).coerceAtLeast(0L)
        val storeId = call.argument<String>("storeId")?.trim().takeUnless { it.isNullOrEmpty() }
            ?: "local-test"
        val escalationStep = (call.argument<Number>("escalationStep")?.toInt() ?: 0).coerceAtLeast(0)

        val order = FcmOrderAlarmMessage.NewOrder(
            orderId = orderId,
            orderNumber = orderNumber,
            totalPaise = totalPaise,
            storeId = storeId,
            escalationStep = escalationStep,
        )
        OrderAlarmService.startForOrder(context, order)
        result.success(true)
    }

    private fun handleStopAlarm(call: MethodCall, result: MethodChannel.Result) {
        val orderId = call.argument<String>("orderId")?.trim()?.takeIf { it.isNotEmpty() }
        val reason = call.argument<String>("reason")?.trim()?.takeIf { it.isNotEmpty() }
            ?: "STOPPED_BY_FLUTTER"
        OrderAlarmService.stopIfActive(context, orderId, reason)
        result.success(true)
    }

    private fun handleGetDevicePushRegistrationInfo(result: MethodChannel.Result) {
        val deviceInfo = buildDeviceCapabilityMap()
        val cachedToken = OrderAlarmEventBus.getLatestFcmToken()
        if (!cachedToken.isNullOrBlank()) {
            result.success(deviceInfo + ("fcmToken" to cachedToken))
            return
        }

        val taskStarted = runCatching {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                val token = if (task.isSuccessful) task.result?.trim()?.takeIf { it.isNotEmpty() } else null
                if (token != null) {
                    OrderAlarmEventBus.notifyFcmToken(token)
                }
                mainHandler.post {
                    result.success(deviceInfo + ("fcmToken" to token))
                }
            }
        }.isSuccess

        if (!taskStarted) {
            result.success(deviceInfo + ("fcmToken" to null))
        }
    }

    private fun buildDeviceCapabilityMap(): Map<String, Any?> {
        val ramMb = runCatching {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val memInfo = ActivityManager.MemoryInfo()
            if (am != null) {
                am.getMemoryInfo(memInfo)
                (memInfo.totalMem / (1024L * 1024L)).toInt().takeIf { it > 0 }
            } else {
                null
            }
        }.getOrNull()

        return mapOf(
            "ramMb" to ramMb,
            "androidApiLevel" to Build.VERSION.SDK_INT,
            "abi" to Build.SUPPORTED_ABIS.firstOrNull(),
            "manufacturer" to Build.MANUFACTURER,
        )
    }

    private fun buildAlertHealthMap(): Map<String, Any> {
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val ignoringBatteryOpt = powerManager?.isIgnoringBatteryOptimizations(context.packageName) ?: false
        val notificationsEnabled = NotificationManagerCompat.from(context).areNotificationsEnabled()

        val canUseFullScreenIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.canUseFullScreenIntent() ?: true
        } else {
            true
        }

        val manufacturer = Build.MANUFACTURER ?: "Unknown"
        val brand = OemSettingsRouter.detectBrand(manufacturer)

        return mapOf(
            "manufacturer" to manufacturer,
            "oemKey" to brand.key,
            "isIgnoringBatteryOptimizations" to ignoringBatteryOpt,
            "notificationsEnabled" to notificationsEnabled,
            "canUseFullScreenIntent" to canUseFullScreenIntent,
            "androidApiLevel" to Build.VERSION.SDK_INT,
        )
    }

    override fun onNewOrderAlert(order: FcmOrderAlarmMessage.NewOrder) {
        mainHandler.post {
            channel.invokeMethod("onNewOrderAlert", order.toMethodChannelMap())
        }
    }

    override fun onAlarmCancelled(orderId: String?, reason: String?) {
        mainHandler.post {
            channel.invokeMethod(
                "onAlarmCancelled",
                mapOf("orderId" to orderId, "reason" to reason),
            )
        }
    }

    override fun onFcmTokenRefresh(token: String) {
        mainHandler.post {
            channel.invokeMethod("onFcmTokenRefresh", mapOf("token" to token))
        }
    }

    companion object {
        const val CHANNEL_NAME = "com.paramkirana/order_alarm"
    }
}
