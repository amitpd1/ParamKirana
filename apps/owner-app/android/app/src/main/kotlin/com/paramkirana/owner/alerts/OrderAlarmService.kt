package com.paramkirana.owner.alerts

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.paramkirana.owner.MainActivity
import com.paramkirana.owner.R

/**
 * Foreground service that loops the kirana shop-bell audio and vibration pattern on Android's
 * USAGE_ALARM stream until acknowledged by the owner or cancelled by a server CANCEL_ALARM push.
 */
class OrderAlarmService : Service() {
    private var mediaPlayer: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var activeOrderId: String? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val autoStopRunnable = Runnable {
        stopAlarmAndSelf(orderId = activeOrderId, reason = "AUTO_STOP_TIMEOUT")
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START_ALARM -> {
                val order = extractOrderFromIntent(intent)
                if (order != null) {
                    startRingingForOrder(order)
                } else {
                    // Always satisfy Android's startForegroundService() contract before stopping.
                    promoteMinimalForegroundBeforeStop()
                    stopAlarmAndSelf(orderId = null, reason = "INVALID_INTENT")
                }
            }
            ACTION_STOP_ALARM -> {
                val targetOrderId = intent.getStringExtra(EXTRA_ORDER_ID)
                val reason = intent.getStringExtra(EXTRA_REASON)
                stopAlarmAndSelf(orderId = targetOrderId, reason = reason)
            }
            else -> {
                if (!OrderAlarmEventBus.isRinging()) {
                    promoteMinimalForegroundBeforeStop()
                    stopAlarmAndSelf(orderId = null, reason = "UNKNOWN_ACTION")
                }
            }
        }
        return START_NOT_STICKY
    }

    private fun startRingingForOrder(order: FcmOrderAlarmMessage.NewOrder) {
        OrderAlarmChannelFactory.ensureChannel(this)
        activeOrderId = order.orderId

        val notification = buildAlarmNotification(this, order)
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, resolveServiceType())

        acquireBoundedWakeLock()
        startLoopingBell()
        startLoopingVibration()
        scheduleAutoStopTimeout()
        OrderAlarmEventBus.markAlarmStarted(order)
    }

    private fun promoteMinimalForegroundBeforeStop() {
        runCatching {
            OrderAlarmChannelFactory.ensureChannel(this)
            val notification = NotificationCompat.Builder(this, OrderAlarmChannelFactory.CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_order_bell)
                .setContentTitle("ParamKirana")
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setSilent(true)
                .build()
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, resolveServiceType())
        }
    }

    private fun resolveServiceType(): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK or
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
        } else {
            0
        }
    }

    private fun scheduleAutoStopTimeout() {
        mainHandler.removeCallbacks(autoStopRunnable)
        mainHandler.postDelayed(autoStopRunnable, MAX_ALARM_DURATION_MS)
    }

    private fun stopAlarmAndSelf(orderId: String?, reason: String?) {
        val current = activeOrderId
        if (orderId != null && current != null && orderId != current) {
            return
        }

        mainHandler.removeCallbacks(autoStopRunnable)
        releaseMediaAndVibration()
        releaseWakeLock()
        activeOrderId = null
        OrderAlarmEventBus.markAlarmStopped(orderId ?: current, reason)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun startLoopingBell() {
        releaseMediaPlayerOnly()
        val soundUri = OrderAlarmChannelFactory.buildSoundUri(packageName)
        runCatching {
            val player = MediaPlayer().apply {
                setAudioAttributes(OrderAlarmChannelFactory.buildAlarmAudioAttributes())
                setDataSource(this@OrderAlarmService, soundUri)
                isLooping = true
                prepare()
                start()
            }
            mediaPlayer = player
        }
    }

    private fun startLoopingVibration() {
        val vib = resolveVibrator() ?: return
        vibrator = vib
        runCatching {
            val effect = VibrationEffect.createWaveform(
                OrderAlarmChannelFactory.VIBRATION_PATTERN,
                0,
            )
            vib.vibrate(effect)
        }
    }

    private fun resolveVibrator(): Vibrator? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val manager = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            manager?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    private fun acquireBoundedWakeLock() {
        releaseWakeLock()
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        val lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "paramkirana:OrderAlarmWakeLock")
        lock.setReferenceCounted(false)
        lock.acquire(MAX_WAKE_LOCK_MS)
        wakeLock = lock
    }

    private fun releaseWakeLock() {
        wakeLock?.let { lock ->
            if (lock.isHeld) {
                runCatching { lock.release() }
            }
        }
        wakeLock = null
    }

    private fun releaseMediaPlayerOnly() {
        mediaPlayer?.let { player ->
            runCatching {
                if (player.isPlaying) {
                    player.stop()
                }
            }
            runCatching { player.release() }
        }
        mediaPlayer = null
    }

    private fun releaseMediaAndVibration() {
        releaseMediaPlayerOnly()
        vibrator?.let { vib ->
            runCatching { vib.cancel() }
        }
        vibrator = null
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(autoStopRunnable)
        releaseMediaAndVibration()
        releaseWakeLock()
        super.onDestroy()
    }

    companion object {
        const val NOTIFICATION_ID = 40701
        const val MAX_WAKE_LOCK_MS = 5L * 60L * 1000L
        const val MAX_ALARM_DURATION_MS = 5L * 60L * 1000L

        const val ACTION_START_ALARM = "com.paramkirana.owner.action.START_ORDER_ALARM"
        const val ACTION_STOP_ALARM = "com.paramkirana.owner.action.STOP_ORDER_ALARM"
        const val ACTION_OPEN_ALARM_ORDER = "com.paramkirana.owner.action.OPEN_ALARM_ORDER"

        const val EXTRA_ORDER_ID = "orderId"
        const val EXTRA_ORDER_NUMBER = "orderNumber"
        const val EXTRA_TOTAL_PAISE = "totalPaise"
        const val EXTRA_STORE_ID = "storeId"
        const val EXTRA_ESCALATION_STEP = "escalationStep"
        const val EXTRA_REASON = "reason"

        fun buildStartIntent(context: Context, order: FcmOrderAlarmMessage.NewOrder): Intent =
            Intent(context, OrderAlarmService::class.java).apply {
                action = ACTION_START_ALARM
                putExtra(EXTRA_ORDER_ID, order.orderId)
                putExtra(EXTRA_ORDER_NUMBER, order.orderNumber)
                putExtra(EXTRA_TOTAL_PAISE, order.totalPaise)
                putExtra(EXTRA_STORE_ID, order.storeId)
                putExtra(EXTRA_ESCALATION_STEP, order.escalationStep)
            }

        fun buildStopIntent(context: Context, orderId: String?, reason: String? = null): Intent =
            Intent(context, OrderAlarmService::class.java).apply {
                action = ACTION_STOP_ALARM
                if (orderId != null) {
                    putExtra(EXTRA_ORDER_ID, orderId)
                }
                if (reason != null) {
                    putExtra(EXTRA_REASON, reason)
                }
            }

        fun buildAlarmNotification(
            context: Context,
            order: FcmOrderAlarmMessage.NewOrder,
        ): Notification {
            val formattedTotal = OrderAlarmPayloadParser.formatInrFromPaise(order.totalPaise)
            val title = "New Order #${order.orderNumber} ($formattedTotal)"
            val body = if (order.escalationStep > 0) {
                "Reminder: Customer is waiting. Tap now to accept or reject."
            } else {
                "Tap to open and accept this order."
            }

            val openAppIntent = Intent(context, MainActivity::class.java).apply {
                action = ACTION_OPEN_ALARM_ORDER
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_ORDER_ID, order.orderId)
                putExtra(EXTRA_ORDER_NUMBER, order.orderNumber)
                putExtra(EXTRA_TOTAL_PAISE, order.totalPaise)
                putExtra(EXTRA_STORE_ID, order.storeId)
                putExtra(EXTRA_ESCALATION_STEP, order.escalationStep)
            }

            val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val openPendingIntent = PendingIntent.getActivity(context, 1001, openAppIntent, pendingFlags)

            val silenceIntent = Intent(context, OrderAlarmActionReceiver::class.java).apply {
                action = OrderAlarmActionReceiver.ACTION_SILENCE_ALARM
                putExtra(EXTRA_ORDER_ID, order.orderId)
            }
            val silencePendingIntent = PendingIntent.getBroadcast(
                context,
                1002,
                silenceIntent,
                pendingFlags,
            )

            return NotificationCompat.Builder(context, OrderAlarmChannelFactory.CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_order_bell)
                .setContentTitle(title)
                .setContentText(body)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(openPendingIntent)
                .setFullScreenIntent(openPendingIntent, true)
                .addAction(0, "Silence Bell", silencePendingIntent)
                .build()
        }

        /**
         * Starts the foreground alarm service for [order]. If Android 12+ rejects background
         * FGS launch (e.g. ForegroundServiceStartNotAllowedException), falls back to posting
         * the high-priority alarm notification directly without crashing the FCM service.
         */
        fun startForOrder(context: Context, order: FcmOrderAlarmMessage.NewOrder) {
            runCatching {
                ContextCompat.startForegroundService(context, buildStartIntent(context, order))
            }.onFailure {
                runCatching {
                    OrderAlarmChannelFactory.ensureChannel(context)
                    NotificationManagerCompat.from(context)
                        .notify(NOTIFICATION_ID, buildAlarmNotification(context, order))
                }
                OrderAlarmEventBus.markAlarmStarted(order)
            }
        }

        /**
         * Safely stops the alarm service only if currently ringing for [orderId] (or any order
         * when [orderId] is null), avoiding Android 12+ BackgroundServiceStartNotAllowedException
         * and ensuring a late CANCEL_ALARM for an older order never silences a newer live alarm.
         */
        fun stopIfActive(context: Context, orderId: String?, reason: String? = null) {
            val active = OrderAlarmEventBus.getActiveOrder()
            if (orderId != null && active != null && active.orderId != orderId) {
                return
            }

            if (!OrderAlarmEventBus.isRinging()) {
                OrderAlarmEventBus.markAlarmStopped(orderId, reason)
                return
            }

            runCatching {
                context.startService(buildStopIntent(context, orderId, reason))
            }.onFailure {
                // Re-verify active order before stopping the service directly on Android 12+ fallback.
                val latest = OrderAlarmEventBus.getActiveOrder()
                if (orderId != null && latest != null && latest.orderId != orderId) {
                    return
                }
                OrderAlarmEventBus.markAlarmStopped(orderId, reason)
                runCatching { NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID) }
                context.stopService(Intent(context, OrderAlarmService::class.java))
            }
        }

        fun extractOrderFromIntent(intent: Intent?): FcmOrderAlarmMessage.NewOrder? {
            if (intent == null) return null
            val orderId = intent.getStringExtra(EXTRA_ORDER_ID)?.trim().orEmpty()
            val orderNumber = intent.getStringExtra(EXTRA_ORDER_NUMBER)?.trim().orEmpty()
            val storeId = intent.getStringExtra(EXTRA_STORE_ID)?.trim().orEmpty()
            val totalPaise = intent.getLongExtra(EXTRA_TOTAL_PAISE, -1L)
            val escalationStep = intent.getIntExtra(EXTRA_ESCALATION_STEP, 0).coerceAtLeast(0)
            if (orderId.isEmpty() || orderNumber.isEmpty() || storeId.isEmpty() || totalPaise < 0L) {
                return null
            }
            return FcmOrderAlarmMessage.NewOrder(
                orderId = orderId,
                orderNumber = orderNumber,
                totalPaise = totalPaise,
                storeId = storeId,
                escalationStep = escalationStep,
            )
        }
    }
}
