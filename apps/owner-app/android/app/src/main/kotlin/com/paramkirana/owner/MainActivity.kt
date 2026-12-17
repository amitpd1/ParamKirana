package com.paramkirana.owner

import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import com.paramkirana.owner.ai.OnDeviceAiMethodChannelHandler
import com.paramkirana.owner.alerts.OrderAlarmEventBus
import com.paramkirana.owner.alerts.OrderAlarmMethodChannelHandler
import com.paramkirana.owner.alerts.OrderAlarmService
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

class MainActivity : FlutterActivity() {
    private var orderAlarmHandler: OrderAlarmMethodChannelHandler? = null
    private var onDeviceAiHandler: OnDeviceAiMethodChannelHandler? = null
    private var shareChannel: MethodChannel? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        orderAlarmHandler = OrderAlarmMethodChannelHandler(
            context = applicationContext,
            messenger = flutterEngine.dartExecutor.binaryMessenger,
        ).also { it.attach() }

        onDeviceAiHandler = OnDeviceAiMethodChannelHandler(
            context = applicationContext,
            messenger = flutterEngine.dartExecutor.binaryMessenger,
        ).also { it.attach() }

        shareChannel = MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            SHARE_CHANNEL_NAME,
        ).also { channel ->
            channel.setMethodCallHandler { call, result ->
                when (call.method) {
                    "shareText" -> {
                        val text = call.argument<String>("text")?.trim().orEmpty()
                        val subject = call.argument<String>("subject")?.trim()
                        result.success(launchTextShare(text, subject, packageNameTarget = null))
                    }
                    "shareWhatsApp" -> {
                        val text = call.argument<String>("text")?.trim().orEmpty()
                        val subject = call.argument<String>("subject")?.trim()
                        val sentDirect = launchTextShare(text, subject, packageNameTarget = "com.whatsapp")
                        if (sentDirect) {
                            result.success(true)
                        } else {
                            result.success(launchTextShare(text, subject, packageNameTarget = null))
                        }
                    }
                    "sharePngPoster" -> {
                        val bytes = call.argument<ByteArray>("bytes")
                        val fileName = call.argument<String>("fileName")?.trim().orEmpty().ifEmpty { "paramkirana-qr-poster.png" }
                        val caption = call.argument<String>("caption")?.trim()
                        result.success(launchPngShare(bytes, fileName, caption))
                    }
                    "dialPhone" -> {
                        val phone = call.argument<String>("phone")?.trim().orEmpty()
                        if (phone.isEmpty()) {
                            result.success(false)
                        } else {
                            val dialIntent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))
                            runCatching {
                                startActivity(dialIntent)
                                true
                            }.onSuccess { result.success(it) }
                                .onFailure { result.success(false) }
                        }
                    }
                    else -> result.notImplemented()
                }
            }
        }

        handleAlarmLaunchIntent(intent)
    }

    private fun launchTextShare(
        text: String,
        subject: String?,
        packageNameTarget: String?,
    ): Boolean {
        if (text.isEmpty()) return false
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
            if (!subject.isNullOrEmpty()) {
                putExtra(Intent.EXTRA_SUBJECT, subject)
            }
            if (!packageNameTarget.isNullOrEmpty()) {
                setPackage(packageNameTarget)
            }
        }
        val targetIntent = if (packageNameTarget != null) {
            sendIntent
        } else {
            Intent.createChooser(sendIntent, subject ?: "Share")
        }
        return runCatching {
            startActivity(targetIntent)
            true
        }.getOrDefault(false)
    }

    private fun launchPngShare(
        bytes: ByteArray?,
        fileName: String,
        caption: String?,
    ): Boolean {
        if (bytes == null || bytes.isEmpty()) return false
        return runCatching {
            val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            val postersDir = File(cacheDir, "posters").apply { mkdirs() }
            val outFile = File(postersDir, safeName)
            outFile.writeBytes(bytes)
            val uri = FileProvider.getUriForFile(
                this,
                "${applicationContext.packageName}.fileprovider",
                outFile,
            )
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, uri)
                if (!caption.isNullOrEmpty()) {
                    putExtra(Intent.EXTRA_TEXT, caption)
                }
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(sendIntent, caption ?: "Share QR Poster"))
            true
        }.getOrDefault(false)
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
        onDeviceAiHandler?.detach()
        onDeviceAiHandler = null
        shareChannel?.setMethodCallHandler(null)
        shareChannel = null
        super.cleanUpFlutterEngine(flutterEngine)
    }

    companion object {
        const val SHARE_CHANNEL_NAME = "com.paramkirana/share"
    }
}
