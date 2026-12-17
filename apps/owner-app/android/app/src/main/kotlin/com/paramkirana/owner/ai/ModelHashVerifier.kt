package com.paramkirana.owner.ai

import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

/**
 * Verifies on-demand downloaded AI model files inside app-private `files/models/`.
 *
 * Security invariants (Spec 04 Section 3 & AGENTS.md Section 14):
 * - Zero model weights are ever bundled inside the APK.
 * - Every model file MUST pass SHA-256 verification before being loaded by `:ai_engine`.
 * - Path traversal outside the app-private `models` directory is rejected.
 */
object ModelHashVerifier {

    const val MODELS_DIR_NAME = "models"
    private val SAFE_FILE_NAME_REGEX = Regex("^[a-zA-Z0-9._-]{1,128}$")
    private val SHA256_HEX_REGEX = Regex("^[0-9a-fA-F]{64}$")

    fun resolveSafeModelFile(filesDir: File, fileName: String): File? {
        val trimmed = fileName.trim()
        if (!SAFE_FILE_NAME_REGEX.matches(trimmed) || trimmed.contains("..")) {
            return null
        }
        val modelsDir = File(filesDir, MODELS_DIR_NAME)
        val candidate = File(modelsDir, trimmed)
        val canonicalModelsDir = runCatching { modelsDir.canonicalFile }.getOrNull() ?: return null
        val canonicalCandidate = runCatching { candidate.canonicalFile }.getOrNull() ?: return null
        if (canonicalCandidate.parentFile != canonicalModelsDir) {
            return null
        }
        return canonicalCandidate
    }

    fun isValidSha256Hex(hex: String?): Boolean {
        return hex != null && SHA256_HEX_REGEX.matches(hex.trim())
    }

    fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256")
        return toLowerHex(digest.digest(bytes))
    }

    fun sha256Hex(file: File): String? {
        if (!file.exists() || !file.isFile || !file.canRead()) {
            return null
        }
        return runCatching {
            val digest = MessageDigest.getInstance("SHA-256")
            val buffer = ByteArray(16 * 1024)
            FileInputStream(file).use { input ->
                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    digest.update(buffer, 0, read)
                }
            }
            toLowerHex(digest.digest())
        }.getOrNull()
    }

    fun verifyBytes(bytes: ByteArray, expectedSha256Hex: String): Boolean {
        if (!isValidSha256Hex(expectedSha256Hex)) {
            return false
        }
        val actual = sha256Hex(bytes)
        return constantTimeEquals(actual, expectedSha256Hex.trim().lowercase())
    }

    fun verifyFile(file: File, expectedSha256Hex: String): Boolean {
        if (!isValidSha256Hex(expectedSha256Hex)) {
            return false
        }
        val actual = sha256Hex(file) ?: return false
        return constantTimeEquals(actual, expectedSha256Hex.trim().lowercase())
    }

    private fun constantTimeEquals(a: String, b: String): Boolean {
        return MessageDigest.isEqual(
            a.toByteArray(Charsets.UTF_8),
            b.toByteArray(Charsets.UTF_8),
        )
    }

    private fun toLowerHex(bytes: ByteArray): String {
        val hexChars = "0123456789abcdef"
        val out = StringBuilder(bytes.size * 2)
        for (byte in bytes) {
            val v = byte.toInt() and 0xFF
            out.append(hexChars[v ushr 4])
            out.append(hexChars[v and 0x0F])
        }
        return out.toString()
    }
}
