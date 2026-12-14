package com.paramkirana.owner.alerts

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ContentResolver
import android.content.Context
import android.media.AudioAttributes
import android.net.Uri

object OrderAlarmChannelFactory {
    const val CHANNEL_ID = "pk_new_orders_alarm"
    const val CHANNEL_NAME = "New Order Alarms"
    const val CHANNEL_DESCRIPTION =
        "High-priority looping shop bell alerts for incoming customer orders"
    const val RAW_SOUND_NAME = "shop_bell"

    val VIBRATION_PATTERN = longArrayOf(0L, 600L, 300L, 600L, 300L, 900L)

    fun buildSoundUri(packageName: String): Uri =
        Uri.parse("${ContentResolver.SCHEME_ANDROID_RESOURCE}://$packageName/raw/$RAW_SOUND_NAME")

    fun buildAlarmAudioAttributes(): AudioAttributes =
        AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

    fun ensureChannel(context: Context): NotificationChannel {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = CHANNEL_DESCRIPTION
            setSound(buildSoundUri(context.packageName), buildAlarmAudioAttributes())
            enableVibration(true)
            vibrationPattern = VIBRATION_PATTERN
            enableLights(true)
            setBypassDnd(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
        return channel
    }
}
