package com.paramkirana.owner.ai

import android.content.ComponentName
import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.Messenger
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class OnDeviceAiServiceManifestTest {

    @Test
    fun manifestDeclaresOnDeviceAiServiceInIsolatedAiEngineProcess() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val component = ComponentName(context, OnDeviceAiService::class.java)
        val serviceInfo = context.packageManager.getServiceInfo(component, 0)

        assertNotNull(serviceInfo)
        assertFalse("OnDeviceAiService must not be exported", serviceInfo.exported)
        assertTrue(
            "OnDeviceAiService must run in isolated :ai_engine process, found ${serviceInfo.processName}",
            serviceInfo.processName?.endsWith(OnDeviceAiService.PROCESS_SUFFIX) == true,
        )
    }

    @Test
    fun serviceHandlesPingLoadUnloadInferenceAndRejectsPathTraversal() {
        val controller = Robolectric.buildService(OnDeviceAiService::class.java).create()
        val service = controller.get()

        val replies = mutableListOf<Message>()
        val replyMessenger = Messenger(
            object : Handler(Looper.getMainLooper()) {
                override fun handleMessage(msg: Message) {
                    replies.add(Message.obtain(msg))
                }
            },
        )

        // 1. Ping
        service.handleCommand(
            Message.obtain(null, OnDeviceAiService.MSG_PING).apply {
                replyTo = replyMessenger
            },
        )
        Shadows.shadowOf(Looper.getMainLooper()).idle()

        assertEquals(1, replies.size)
        assertEquals(OnDeviceAiService.MSG_PONG, replies.last().what)
        assertTrue(replies.last().data.getBoolean(OnDeviceAiService.KEY_OK))
        assertEquals(
            OnDeviceAiService.RUNTIME_MODE_STUB,
            replies.last().data.getString(OnDeviceAiService.KEY_RUNTIME_MODE),
        )

        // 2. Setup a valid stub model file
        val bytes = "stub-model-content".toByteArray(Charsets.UTF_8)
        val validSha = ModelHashVerifier.sha256Hex(bytes)
        val modelsDir = File(service.filesDir, ModelHashVerifier.MODELS_DIR_NAME).apply { mkdirs() }
        File(modelsDir, "stub-model.bin").writeBytes(bytes)

        // 3. Path traversal in MSG_LOAD_MODEL must be rejected
        service.handleCommand(
            Message.obtain(null, OnDeviceAiService.MSG_LOAD_MODEL).apply {
                replyTo = replyMessenger
                data = Bundle().apply {
                    putString(OnDeviceAiService.KEY_MODEL_ID, "escape")
                    putString(OnDeviceAiService.KEY_FILE_NAME, "../stub-model.bin")
                    putString(OnDeviceAiService.KEY_EXPECTED_SHA256, validSha)
                }
            },
        )
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        assertFalse(replies.last().data.getBoolean(OnDeviceAiService.KEY_OK))

        // 4. Mismatched SHA-256 must be rejected
        service.handleCommand(
            Message.obtain(null, OnDeviceAiService.MSG_LOAD_MODEL).apply {
                replyTo = replyMessenger
                data = Bundle().apply {
                    putString(OnDeviceAiService.KEY_MODEL_ID, "tier1-test")
                    putString(OnDeviceAiService.KEY_FILE_NAME, "stub-model.bin")
                    putString(OnDeviceAiService.KEY_EXPECTED_SHA256, "f".repeat(64))
                }
            },
        )
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        assertFalse(replies.last().data.getBoolean(OnDeviceAiService.KEY_OK))

        // 5. Valid SHA-256 succeeds
        service.handleCommand(
            Message.obtain(null, OnDeviceAiService.MSG_LOAD_MODEL).apply {
                replyTo = replyMessenger
                data = Bundle().apply {
                    putString(OnDeviceAiService.KEY_MODEL_ID, "tier1-test")
                    putString(OnDeviceAiService.KEY_FILE_NAME, "stub-model.bin")
                    putString(OnDeviceAiService.KEY_EXPECTED_SHA256, validSha)
                }
            },
        )
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        assertTrue(replies.last().data.getBoolean(OnDeviceAiService.KEY_OK))
        assertEquals("tier1-test", replies.last().data.getString(OnDeviceAiService.KEY_LOADED_MODEL_ID))

        // 6. Stub inference returns NATIVE_SLM_NOT_BUNDLED_IN_MVP
        service.handleCommand(
            Message.obtain(null, OnDeviceAiService.MSG_RUN_INFERENCE).apply {
                replyTo = replyMessenger
            },
        )
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        assertEquals(OnDeviceAiService.MSG_INFERENCE_RESULT, replies.last().what)
        assertFalse(replies.last().data.getBoolean(OnDeviceAiService.KEY_OK))
        assertEquals(
            "NATIVE_SLM_NOT_BUNDLED_IN_MVP",
            replies.last().data.getString(OnDeviceAiService.KEY_ERROR_CODE),
        )

        // 7. Unload clears loaded model
        service.handleCommand(
            Message.obtain(null, OnDeviceAiService.MSG_UNLOAD_MODEL).apply {
                replyTo = replyMessenger
            },
        )
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        assertEquals(OnDeviceAiService.MSG_UNLOAD_RESULT, replies.last().what)
        assertTrue(replies.last().data.getBoolean(OnDeviceAiService.KEY_OK))

        service.handleCommand(
            Message.obtain(null, OnDeviceAiService.MSG_PING).apply {
                replyTo = replyMessenger
            },
        )
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        assertNull(replies.last().data.getString(OnDeviceAiService.KEY_LOADED_MODEL_ID))

        controller.destroy()
    }
}
