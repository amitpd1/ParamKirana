package com.paramkirana.owner.alerts

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class OrderAlarmChannelFactoryTest {

    @Test
    fun createsHighImportanceAlarmChannelWithCustomShopBellSound() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val channel = OrderAlarmChannelFactory.ensureChannel(context)

        assertEquals("pk_new_orders_alarm", channel.id)
        assertEquals(NotificationManager.IMPORTANCE_HIGH, channel.importance)
        assertTrue(channel.shouldVibrate())
        assertArrayEquals(OrderAlarmChannelFactory.VIBRATION_PATTERN, channel.vibrationPattern)
        assertEquals(Notification.VISIBILITY_PUBLIC, channel.lockscreenVisibility)
        assertEquals(
            "android.resource://${context.packageName}/raw/shop_bell",
            channel.sound.toString(),
        )
        assertEquals(AudioAttributes.USAGE_ALARM, channel.audioAttributes.usage)

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val registered = nm.getNotificationChannel(OrderAlarmChannelFactory.CHANNEL_ID)
        assertNotNull(registered)
        assertEquals(NotificationManager.IMPORTANCE_HIGH, registered?.importance)
    }
}
