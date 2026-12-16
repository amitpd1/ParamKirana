package com.paramkirana.owner

import android.content.Intent
import com.paramkirana.owner.alerts.OrderAlarmEventBus
import com.paramkirana.owner.alerts.OrderAlarmMethodChannelHandler
import com.paramkirana.owner.alerts.OrderAlarmService
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine

class MainActivity : FlutterActivity() {
    private var orderAlarmHandler: OrderAlarmMethodChannelHandler? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        orderAlarmHandler = OrderAlarmMethodChannelHandler(
            context = applicationContext,
            messenger = flutterEngine.dartExecutor.binaryMessenger,
        ).also { it.attach() }

        handleAlarmLaunchIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleAlarmLaunchIntent(intent)
    }

    private fun handleAlarmLaunchIntent(intent: Intent?) {
        if (intent?.action == OrderAlarmService.ACTION_OPEN_ALARM_ORDER) {
            val order = OrderAlarmService.extractOrderFromIntent(intent) ?: return
            OrderAlarmEventBus.markAlarmStarted(order)
        }
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        orderAlarmHandler?.detach()
        orderAlarmHandler = null
        super.cleanUpFlutterEngine(flutterEngine)
    }
}
