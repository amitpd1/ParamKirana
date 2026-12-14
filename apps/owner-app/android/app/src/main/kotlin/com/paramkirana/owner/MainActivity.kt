package com.paramkirana.owner

import android.content.Intent
import com.paramkirana.owner.alerts.OrderAlarmEventBus
import com.paramkirana.owner.alerts.OrderAlarmMethodChannelHandler
import com.paramkirana.owner.alerts.OrderAlarmService
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var orderAlarmHandler: OrderAlarmMethodChannelHandler? = null
    private var shareChannel: MethodChannel? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        orderAlarmHandler = OrderAlarmMethodChannelHandler(
            context = applicationContext,
            messenger = flutterEngine.dartExecutor.binaryMessenger,
        ).also { it.attach() }

        shareChannel = MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            SHARE_CHANNEL_NAME,
        ).also { channel ->
            channel.setMethodCallHandler { call, result ->
                if (call.method == "shareText") {
                    val text = call.argument<String>("text")?.trim().orEmpty()
                    val subject = call.argument<String>("subject")?.trim()
                    if (text.isEmpty()) {
                        result.success(false)
                    } else {
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, text)
                            if (!subject.isNullOrEmpty()) {
                                putExtra(Intent.EXTRA_SUBJECT, subject)
                            }
                        }
                        val chooser = Intent.createChooser(sendIntent, subject ?: "Share")
                        runCatching {
                            startActivity(chooser)
                            true
                        }.onSuccess { result.success(it) }
                            .onFailure { result.success(false) }
                    }
                } else {
                    result.notImplemented()
                }
            }
        }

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
        shareChannel?.setMethodCallHandler(null)
        shareChannel = null
        super.cleanUpFlutterEngine(flutterEngine)
    }

    companion object {
        const val SHARE_CHANNEL_NAME = "com.paramkirana/share"
    }
}
