package com.paramkirana.owner.ai

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.Process
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Exposes `com.paramkirana/on_device_ai` MethodChannel between Flutter (main process)
 * and the isolated [OnDeviceAiService] (`android:process=":ai_engine"`).
 *
 * Guarantees (Spec 04 Section 1 & AGENTS.md Section 14):
 * - All model file I/O & SHA-256 hashing run on a background [ExecutorService] so the main
 *   order-receiving UI thread can NEVER suffer ANRs.
 * - Binder `ServiceConnection` lifecycle tracks in-flight binds and cleans up cleanly on
 *   `onBindingDied` / `detach()`.
 * - Never logs raw user utterances or customer data; never uploads voice audio to servers.
 */
class OnDeviceAiMethodChannelHandler(
    private val context: Context,
    messenger: BinaryMessenger,
) : MethodChannel.MethodCallHandler {

    private val channel = MethodChannel(messenger, CHANNEL_NAME)
    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor: ExecutorService = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "ParamKiranaAiModelIo").apply { isDaemon = true }
    }

    private var serviceMessenger: Messenger? = null
    private var bindingRequested = false
    private val pendingConnections = mutableListOf<PendingBindRequest>()
    private val activeTimeouts = mutableSetOf<Runnable>()

    private data class PendingBindRequest(
        val cancelled: AtomicBoolean,
        val callback: (Messenger?) -> Unit,
    )

    private val serviceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            val remote = if (service != null) Messenger(service) else null
            serviceMessenger = remote
            drainPendingConnections(remote)
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            // If `:ai_engine` ever OOMs or crashes, Android notifies here without harming the main app.
            serviceMessenger = null
            drainPendingConnections(null)
        }

        override fun onBindingDied(name: ComponentName?) {
            // Android requires explicit unbind before a future bindService after binding death.
            unbindServiceSafely()
        }

        override fun onNullBinding(name: ComponentName?) {
            unbindServiceSafely()
        }
    }

    fun attach() {
        channel.setMethodCallHandler(this)
    }

    fun detach() {
        channel.setMethodCallHandler(null)
        for (timeout in activeTimeouts.toList()) {
            mainHandler.removeCallbacks(timeout)
        }
        activeTimeouts.clear()
        unbindServiceSafely()
        ioExecutor.shutdownNow()
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "getDeviceCapabilityProfile" -> {
                result.success(DeviceCapabilityProfiler.profile(context).toMethodChannelMap())
            }
            "pingAiEngine" -> handlePingAiEngine(result)
            "verifyModelSha256" -> handleVerifyModelSha256(call, result)
            "listInstalledModels" -> handleListInstalledModels(result)
            "deleteModel" -> handleDeleteModel(call, result)
            "unloadAiEngine" -> handleUnloadAiEngine(result)
            else -> result.notImplemented()
        }
    }

    private fun handlePingAiEngine(result: MethodChannel.Result) {
        val mainPid = Process.myPid()
        sendToEngine(
            what = OnDeviceAiService.MSG_PING,
            args = null,
            onReply = { reply ->
                if (reply == null) {
                    result.success(
                        mapOf(
                            "alive" to false,
                            "mainProcessPid" to mainPid,
                            "engineProcessPid" to null,
                            "isIsolatedProcess" to false,
                            "runtimeMode" to OnDeviceAiService.RUNTIME_MODE_STUB,
                            "loadedModelId" to null,
                        ),
                    )
                    return@sendToEngine
                }
                val data = reply.data
                val ok = data.getBoolean(OnDeviceAiService.KEY_OK, false)
                val enginePid = data.getInt(OnDeviceAiService.KEY_ENGINE_PID, -1)
                    .takeIf { it > 0 }
                val runtimeMode = data.getString(OnDeviceAiService.KEY_RUNTIME_MODE)
                    ?: OnDeviceAiService.RUNTIME_MODE_STUB
                val loadedModelId = data.getString(OnDeviceAiService.KEY_LOADED_MODEL_ID)
                result.success(
                    mapOf(
                        "alive" to ok,
                        "mainProcessPid" to mainPid,
                        "engineProcessPid" to enginePid,
                        "isIsolatedProcess" to (enginePid != null && enginePid != mainPid),
                        "runtimeMode" to runtimeMode,
                        "loadedModelId" to loadedModelId,
                    ),
                )
            },
        )
    }

    private fun handleVerifyModelSha256(call: MethodCall, result: MethodChannel.Result) {
        val fileName = call.argument<String>("fileName")?.trim().orEmpty()
        val expectedSha256 = call.argument<String>("expectedSha256Hex")?.trim().orEmpty()
        val file = ModelHashVerifier.resolveSafeModelFile(context.filesDir, fileName)
        if (file == null || !ModelHashVerifier.isValidSha256Hex(expectedSha256)) {
            result.success(false)
            return
        }
        runBackgroundIo(
            work = { ModelHashVerifier.verifyFile(file, expectedSha256) },
            onComplete = { verified -> result.success(verified) },
            fallback = false,
        )
    }

    private fun handleListInstalledModels(result: MethodChannel.Result) {
        runBackgroundIo(
            work = {
                val modelsDir = File(context.filesDir, ModelHashVerifier.MODELS_DIR_NAME)
                modelsDir.listFiles()
                    ?.filter { it.isFile }
                    ?.map { it.name }
                    ?.sorted()
                    ?: emptyList()
            },
            onComplete = { names -> result.success(names) },
            fallback = emptyList(),
        )
    }

    private fun handleDeleteModel(call: MethodCall, result: MethodChannel.Result) {
        val fileName = call.argument<String>("fileName")?.trim().orEmpty()
        val file = ModelHashVerifier.resolveSafeModelFile(context.filesDir, fileName)
        if (file == null) {
            result.success(false)
            return
        }
        runBackgroundIo(
            work = { file.exists() && runCatching { file.delete() }.getOrDefault(false) },
            onComplete = { deleted -> result.success(deleted) },
            fallback = false,
        )
    }

    private fun handleUnloadAiEngine(result: MethodChannel.Result) {
        if (!bindingRequested && serviceMessenger == null) {
            result.success(true)
            return
        }
        if (serviceMessenger == null) {
            // Bind is still in-flight: unbind immediately without waiting for connection.
            unbindServiceSafely()
            result.success(true)
            return
        }
        sendToEngine(
            what = OnDeviceAiService.MSG_UNLOAD_MODEL,
            args = null,
            onReply = {
                unbindServiceSafely()
                result.success(true)
            },
        )
    }

    private fun <T> runBackgroundIo(
        work: () -> T,
        onComplete: (T) -> Unit,
        fallback: T,
    ) {
        val submitted = runCatching {
            ioExecutor.execute {
                val value = runCatching { work() }.getOrDefault(fallback)
                mainHandler.post { onComplete(value) }
            }
            true
        }.getOrDefault(false)
        if (!submitted) {
            mainHandler.post { onComplete(fallback) }
        }
    }

    private fun sendToEngine(
        what: Int,
        args: Bundle?,
        onReply: (Message?) -> Unit,
    ) {
        val completed = AtomicBoolean(false)
        lateinit var timeoutRunnable: Runnable

        fun finishOnce(reply: Message?) {
            if (completed.compareAndSet(false, true)) {
                mainHandler.removeCallbacks(timeoutRunnable)
                activeTimeouts.remove(timeoutRunnable)
                mainHandler.post { onReply(reply) }
            }
        }

        timeoutRunnable = Runnable { finishOnce(null) }
        activeTimeouts.add(timeoutRunnable)
        mainHandler.postDelayed(timeoutRunnable, ENGINE_IPC_TIMEOUT_MS)

        ensureBound(completed) { remote ->
            if (completed.get()) {
                return@ensureBound
            }
            if (remote == null) {
                finishOnce(null)
                return@ensureBound
            }
            val replyMessenger = Messenger(
                object : Handler(Looper.getMainLooper()) {
                    override fun handleMessage(msg: Message) {
                        finishOnce(Message.obtain(msg))
                    }
                },
            )
            val outbound = Message.obtain(null, what).apply {
                if (args != null) {
                    data = args
                }
                replyTo = replyMessenger
            }
            val sent = runCatching {
                remote.send(outbound)
                true
            }.getOrDefault(false)
            if (!sent) {
                unbindServiceSafely()
                finishOnce(null)
            }
        }
    }

    private fun ensureBound(
        cancelled: AtomicBoolean,
        callback: (Messenger?) -> Unit,
    ) {
        val existing = serviceMessenger
        if (existing != null) {
            callback(existing)
            return
        }
        pendingConnections.add(PendingBindRequest(cancelled, callback))
        if (bindingRequested) {
            return
        }
        bindingRequested = true
        val intent = Intent(context, OnDeviceAiService::class.java)
        val started = runCatching {
            context.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE)
        }.getOrDefault(false)
        if (!started) {
            bindingRequested = false
            drainPendingConnections(null)
        }
    }

    private fun drainPendingConnections(remote: Messenger?) {
        val requests = pendingConnections.toList()
        pendingConnections.clear()
        for (req in requests) {
            if (!req.cancelled.get()) {
                req.callback(remote)
            }
        }
    }

    private fun unbindServiceSafely() {
        if (bindingRequested) {
            runCatching { context.unbindService(serviceConnection) }
        }
        bindingRequested = false
        serviceMessenger = null
        drainPendingConnections(null)
    }

    companion object {
        const val CHANNEL_NAME = "com.paramkirana/on_device_ai"
        private const val ENGINE_IPC_TIMEOUT_MS = 2500L
    }
}
