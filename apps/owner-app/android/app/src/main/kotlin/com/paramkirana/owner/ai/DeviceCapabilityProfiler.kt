package com.paramkirana.owner.ai

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.StatFs

/**
 * Hardware capability tiers for on-device AI inference (Spec 04 Section 2).
 */
enum class AiDeviceTier(val wireName: String) {
    TIER_0_RULE_ONLY("TIER_0_RULE_ONLY"),
    TIER_1_SLM_1B("TIER_1_SLM_1B"),
    TIER_2_SLM_3B("TIER_2_SLM_3B"),
}

data class DeviceCapabilityProfile(
    val ramMb: Int,
    val freeStorageMb: Long,
    val abi: String,
    val isArm64: Boolean,
    val androidApiLevel: Int,
    val manufacturer: String,
    val hasAiCore: Boolean,
    val hasNnapiSupport: Boolean,
    val tier: AiDeviceTier,
) {
    fun toMethodChannelMap(): Map<String, Any> = mapOf(
        "ramMb" to ramMb,
        "freeStorageMb" to freeStorageMb,
        "abi" to abi,
        "isArm64" to isArm64,
        "androidApiLevel" to androidApiLevel,
        "manufacturer" to manufacturer,
        "hasAiCore" to hasAiCore,
        "hasNnapiSupport" to hasNnapiSupport,
        "tier" to tier.wireName,
    )
}

/**
 * Profiles Android handset hardware to determine the safe on-device AI tier.
 *
 * Pure classification lives in [classifyTier] so it can be exhaustively unit-tested
 * without requiring physical devices.
 */
object DeviceCapabilityProfiler {

    const val ARM64_ABI = "arm64-v8a"
    const val MIN_API_FOR_SLM = 31 // Android 12 (Spec 04 Section 2)
    const val MIN_API_FOR_NNAPI = 28 // Android 9+
    const val MIN_RAM_TIER_1_MB = 3800 // Real 4 GB devices report ~3.8-4.0 GB usable RAM
    const val MIN_RAM_TIER_2_MB = 7680 // Real 8 GB devices report ~7.5-8.0 GB usable RAM
    const val MIN_FREE_STORAGE_SLM_MB = 2048L // >= 2 GB free storage required for on-demand SLM
    private const val AICORE_PACKAGE_NAME = "com.google.android.aicore"

    fun profile(context: Context): DeviceCapabilityProfile {
        val ramMb = readTotalRamMb(context)
        val freeStorageMb = readFreeStorageMb(context)
        val supportedAbis = Build.SUPPORTED_ABIS ?: emptyArray()
        val primaryAbi = supportedAbis.firstOrNull()?.takeIf { it.isNotBlank() } ?: "unknown"
        val isArm64 = supportedAbis.any { it.equals(ARM64_ABI, ignoreCase = true) }
        val apiLevel = Build.VERSION.SDK_INT
        val manufacturer = Build.MANUFACTURER?.takeIf { it.isNotBlank() } ?: "Unknown"
        val hasAiCore = detectAiCoreInstalled(context)
        val hasNnapi = apiLevel >= MIN_API_FOR_NNAPI && isArm64

        val tier = classifyTier(
            ramMb = ramMb,
            freeStorageMb = freeStorageMb,
            isArm64 = isArm64,
            androidApiLevel = apiLevel,
            hasAiCore = hasAiCore,
        )

        return DeviceCapabilityProfile(
            ramMb = ramMb,
            freeStorageMb = freeStorageMb,
            abi = primaryAbi,
            isArm64 = isArm64,
            androidApiLevel = apiLevel,
            manufacturer = manufacturer,
            hasAiCore = hasAiCore,
            hasNnapiSupport = hasNnapi,
            tier = tier,
        )
    }

    /**
     * Classifies device into TIER_0_RULE_ONLY, TIER_1_SLM_1B, or TIER_2_SLM_3B.
     *
     * Rules (Spec 04 Section 2):
     * - Non-arm64-v8a, Android < 12 (API < 31), or free storage < 2 GB -> TIER_0_RULE_ONLY
     * - RAM >= 8 GB (~7680+ MB) OR Android AICore available (with >= 4 GB RAM or system AICore) -> TIER_2_SLM_3B
     * - RAM 4-7 GB (~3800..7679 MB) -> TIER_1_SLM_1B
     * - RAM < 4 GB -> TIER_0_RULE_ONLY
     */
    fun classifyTier(
        ramMb: Int,
        freeStorageMb: Long,
        isArm64: Boolean,
        androidApiLevel: Int,
        hasAiCore: Boolean = false,
    ): AiDeviceTier {
        if (!isArm64 || androidApiLevel < MIN_API_FOR_SLM || freeStorageMb < MIN_FREE_STORAGE_SLM_MB) {
            return AiDeviceTier.TIER_0_RULE_ONLY
        }
        if (ramMb >= MIN_RAM_TIER_2_MB) {
            return AiDeviceTier.TIER_2_SLM_3B
        }
        if (hasAiCore && ramMb >= MIN_RAM_TIER_1_MB) {
            return AiDeviceTier.TIER_2_SLM_3B
        }
        if (ramMb >= MIN_RAM_TIER_1_MB) {
            return AiDeviceTier.TIER_1_SLM_1B
        }
        return AiDeviceTier.TIER_0_RULE_ONLY
    }

    fun isArm64Abi(abi: String?): Boolean {
        return abi?.trim().equals(ARM64_ABI, ignoreCase = true)
    }

    private fun readTotalRamMb(context: Context): Int {
        return runCatching {
            val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
                ?: return 0
            val memoryInfo = ActivityManager.MemoryInfo()
            activityManager.getMemoryInfo(memoryInfo)
            (memoryInfo.totalMem / (1024L * 1024L)).toInt().coerceAtLeast(0)
        }.getOrDefault(0)
    }

    private fun readFreeStorageMb(context: Context): Long {
        return runCatching {
            val statFs = StatFs(context.filesDir.absolutePath)
            (statFs.availableBytes / (1024L * 1024L)).coerceAtLeast(0L)
        }.getOrDefault(0L)
    }

    @Suppress("DEPRECATION")
    private fun detectAiCoreInstalled(context: Context): Boolean {
        return runCatching {
            val pm = context.packageManager ?: return false
            pm.getPackageInfo(AICORE_PACKAGE_NAME, 0) != null
        }.getOrDefault(false)
    }
}
