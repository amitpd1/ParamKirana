package com.paramkirana.owner.ai

import android.app.Service
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.Process
import java.util.concurrent.atomic.AtomicReference

/**
 * Isolated Android process (`android:process=":ai_engine"`) service stub for on-device AI.
 *
 * Why process isolation is non-negotiable (Spec 04 Section 3 & AGENTS.md Section 14):
 * - Future native LLM inference (LiteRT-LM / llama.cpp via JNI) allocates hundreds of MB of RAM.
 * - Running inside `:ai_engine` guarantees that an OOM kill or native segfault can NEVER crash
 *   the main Flutter app or `OrderAlarmService`.
 * - Commands execute on a dedicated background [HandlerThread] so SHA-256 verification and
 *   future native inference never block the service's main looper.
 */
class OnDeviceAiService : Service() {

    private val loadedModelIdRef = AtomicReference<String?>(null)
    private lateinit var workerThread: HandlerThread
    private lateinit var incomingMessenger: Messenger

    override fun onCreate() {
        super.onCreate()
        workerThread = HandlerThread("ParamKiranaAiEngineWorker").apply { start() }
        incomingMessenger = Messenger(IncomingCommandHandler(workerThread.looper, this))
    }

    override fun onBind(intent: Intent?): IBinder {
        return incomingMessenger.binder
    }

    override fun onUnbind(intent: Intent?): Boolean {
        // Release any loaded model state when no clients remain bound.
        loadedModelIdRef.set(null)
        return false
    }

    override fun onDestroy() {
        loadedModelIdRef.set(null)
        if (::workerThread.isInitialized) {
            workerThread.quitSafely()
        }
        super.onDestroy()
    }

    internal fun handleCommand(msg: Message) {
        val replyTo = msg.replyTo ?: return
        val reply = when (msg.what) {
            MSG_PING -> buildPongMessage()
            MSG_LOAD_MODEL -> handleLoadModel(msg.data)
            MSG_UNLOAD_MODEL -> {
                loadedModelIdRef.set(null)
                Message.obtain(null, MSG_UNLOAD_RESULT).apply {
                    data = Bundle().apply {
                        putBoolean(KEY_OK, true)
                    }
                }
            }
            MSG_RUN_INFERENCE -> handleRunInferenceStub()
            else -> Message.obtain(null, MSG_ERROR).apply {
                data = Bundle().apply {
                    putBoolean(KEY_OK, false)
                    putString(KEY_ERROR_CODE, "UNKNOWN_COMMAND")
                }
            }
        }
        runCatching { replyTo.send(reply) }
    }

    private fun buildPongMessage(): Message {
        return Message.obtain(null, MSG_PONG).apply {
            data = Bundle().apply {
                putBoolean(KEY_OK, true)
                putInt(KEY_ENGINE_PID, Process.myPid())
                putString(KEY_RUNTIME_MODE, RUNTIME_MODE_STUB)
                putString(KEY_LOADED_MODEL_ID, loadedModelIdRef.get())
            }
        }
    }

    private fun handleLoadModel(args: Bundle?): Message {
        val modelId = args?.getString(KEY_MODEL_ID)?.trim().orEmpty()
        val fileName = args?.getString(KEY_FILE_NAME)?.trim().orEmpty()
        val expectedSha256 = args?.getString(KEY_EXPECTED_SHA256)?.trim().orEmpty()

        val modelFile = ModelHashVerifier.resolveSafeModelFile(filesDir, fileName)
        val verified = modelId.isNotEmpty() &&
            modelFile != null &&
            ModelHashVerifier.verifyFile(modelFile, expectedSha256)

        if (verified) {
            loadedModelIdRef.set(modelId)
        }

        return Message.obtain(null, MSG_LOAD_RESULT).apply {
            data = Bundle().apply {
                putBoolean(KEY_OK, verified)
                putString(KEY_LOADED_MODEL_ID, loadedModelIdRef.get())
                if (!verified) {
                    putString(KEY_ERROR_CODE, "MODEL_VERIFICATION_FAILED")
                }
            }
        }
    }

    private fun handleRunInferenceStub(): Message {
        // MVP stub: no LLM weights bundled. Phase 2 wires LiteRT-LM / llama.cpp JNI here.
        return Message.obtain(null, MSG_INFERENCE_RESULT).apply {
            data = Bundle().apply {
                putBoolean(KEY_OK, false)
                putString(KEY_ERROR_CODE, "NATIVE_SLM_NOT_BUNDLED_IN_MVP")
                putString(KEY_RUNTIME_MODE, RUNTIME_MODE_STUB)
                putInt(KEY_ENGINE_PID, Process.myPid())
            }
        }
    }

    private class IncomingCommandHandler(
        looper: Looper,
        private val service: OnDeviceAiService,
    ) : Handler(looper) {
        override fun handleMessage(msg: Message) {
            service.handleCommand(msg)
        }
    }

    companion object {
        const val PROCESS_SUFFIX = ":ai_engine"
        const val RUNTIME_MODE_STUB = "STUB_ISOLATED_PROCESS"

        const val MSG_PING = 1
        const val MSG_PONG = 2
        const val MSG_LOAD_MODEL = 3
        const val MSG_LOAD_RESULT = 4
        const val MSG_UNLOAD_MODEL = 5
        const val MSG_UNLOAD_RESULT = 6
        const val MSG_RUN_INFERENCE = 7
        const val MSG_INFERENCE_RESULT = 8
        const val MSG_ERROR = 99

        const val KEY_OK = "ok"
        const val KEY_ENGINE_PID = "enginePid"
        const val KEY_RUNTIME_MODE = "runtimeMode"
        const val KEY_LOADED_MODEL_ID = "loadedModelId"
        const val KEY_MODEL_ID = "modelId"
        const val KEY_FILE_NAME = "fileName"
        const val KEY_EXPECTED_SHA256 = "expectedSha256"
        const val KEY_ERROR_CODE = "errorCode"
    }
}
