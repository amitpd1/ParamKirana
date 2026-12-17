package com.paramkirana.owner.ai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class ModelHashVerifierTest {

    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun computesAndVerifiesSha256ForBytesAndFiles() {
        val payload = "paramkirana-test-model-stub".toByteArray(Charsets.UTF_8)
        val expectedHash = ModelHashVerifier.sha256Hex(payload)

        assertEquals(64, expectedHash.length)
        assertTrue(ModelHashVerifier.isValidSha256Hex(expectedHash))
        assertTrue(ModelHashVerifier.verifyBytes(payload, expectedHash))
        assertTrue(ModelHashVerifier.verifyBytes(payload, expectedHash.uppercase()))
        assertFalse(ModelHashVerifier.verifyBytes(payload, "0".repeat(64)))
        assertFalse(ModelHashVerifier.verifyBytes(payload, "not-a-valid-sha256"))

        val filesDir = tempFolder.newFolder("files")
        val modelsDir = File(filesDir, ModelHashVerifier.MODELS_DIR_NAME).apply { mkdirs() }
        val modelFile = File(modelsDir, "gemma-1b-q4.litertlm").apply { writeBytes(payload) }

        val resolved = ModelHashVerifier.resolveSafeModelFile(filesDir, "gemma-1b-q4.litertlm")
        assertNotNull(resolved)
        assertEquals(modelFile.canonicalFile, resolved)
        assertTrue(ModelHashVerifier.verifyFile(resolved!!, expectedHash))
    }

    @Test
    fun blocksPathTraversalOutsideAppPrivateModelsDir() {
        val filesDir = tempFolder.newFolder("files")

        assertNull(ModelHashVerifier.resolveSafeModelFile(filesDir, "../secret.key"))
        assertNull(ModelHashVerifier.resolveSafeModelFile(filesDir, "..\\secret.key"))
        assertNull(ModelHashVerifier.resolveSafeModelFile(filesDir, "subdir/model.gguf"))
        assertNull(ModelHashVerifier.resolveSafeModelFile(filesDir, ""))
        assertNull(ModelHashVerifier.resolveSafeModelFile(filesDir, "bad name with spaces.gguf"))
    }
}
