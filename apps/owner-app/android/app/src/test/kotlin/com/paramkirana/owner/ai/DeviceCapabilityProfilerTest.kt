package com.paramkirana.owner.ai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DeviceCapabilityProfilerTest {

    @Test
    fun classifiesLowRam2GbDeviceAsTier0() {
        val tier = DeviceCapabilityProfiler.classifyTier(
            ramMb = 2048,
            freeStorageMb = 8192,
            isArm64 = true,
            androidApiLevel = 33,
            hasAiCore = false,
        )
        assertEquals(AiDeviceTier.TIER_0_RULE_ONLY, tier)
    }

    @Test
    fun classifies3GbDeviceAsTier0() {
        val tier = DeviceCapabilityProfiler.classifyTier(
            ramMb = 3072,
            freeStorageMb = 8192,
            isArm64 = true,
            androidApiLevel = 34,
            hasAiCore = false,
        )
        assertEquals(AiDeviceTier.TIER_0_RULE_ONLY, tier)
    }

    @Test
    fun classifies6GbArm64Api33DeviceAsTier1() {
        val tier = DeviceCapabilityProfiler.classifyTier(
            ramMb = 6144,
            freeStorageMb = 4096,
            isArm64 = true,
            androidApiLevel = 33,
            hasAiCore = false,
        )
        assertEquals(AiDeviceTier.TIER_1_SLM_1B, tier)
    }

    @Test
    fun classifies4GbArm64Api31WithMinimumStorageAsTier1() {
        val tier = DeviceCapabilityProfiler.classifyTier(
            ramMb = 4096,
            freeStorageMb = 2048,
            isArm64 = true,
            androidApiLevel = 31,
            hasAiCore = false,
        )
        assertEquals(AiDeviceTier.TIER_1_SLM_1B, tier)
    }

    @Test
    fun classifies8GbPlusArm64DeviceAsTier2() {
        val tier = DeviceCapabilityProfiler.classifyTier(
            ramMb = 8192,
            freeStorageMb = 6144,
            isArm64 = true,
            androidApiLevel = 34,
            hasAiCore = false,
        )
        assertEquals(AiDeviceTier.TIER_2_SLM_3B, tier)
    }

    @Test
    fun upgrades6GbDeviceWithAiCoreToTier2() {
        val tier = DeviceCapabilityProfiler.classifyTier(
            ramMb = 6144,
            freeStorageMb = 4096,
            isArm64 = true,
            androidApiLevel = 34,
            hasAiCore = true,
        )
        assertEquals(AiDeviceTier.TIER_2_SLM_3B, tier)
    }

    @Test
    fun downgradesNonArm64LowApiOrLowStorageDevicesToTier0() {
        assertEquals(
            AiDeviceTier.TIER_0_RULE_ONLY,
            DeviceCapabilityProfiler.classifyTier(
                ramMb = 8192,
                freeStorageMb = 8192,
                isArm64 = false,
                androidApiLevel = 34,
                hasAiCore = true,
            ),
        )
        assertEquals(
            AiDeviceTier.TIER_0_RULE_ONLY,
            DeviceCapabilityProfiler.classifyTier(
                ramMb = 6144,
                freeStorageMb = 8192,
                isArm64 = true,
                androidApiLevel = 30,
                hasAiCore = false,
            ),
        )
        assertEquals(
            AiDeviceTier.TIER_0_RULE_ONLY,
            DeviceCapabilityProfiler.classifyTier(
                ramMb = 8192,
                freeStorageMb = 1024,
                isArm64 = true,
                androidApiLevel = 34,
                hasAiCore = false,
            ),
        )
    }

    @Test
    fun detectsArm64AbiCaseInsensitively() {
        assertTrue(DeviceCapabilityProfiler.isArm64Abi("arm64-v8a"))
        assertTrue(DeviceCapabilityProfiler.isArm64Abi("ARM64-V8A"))
        assertFalse(DeviceCapabilityProfiler.isArm64Abi("armeabi-v7a"))
        assertFalse(DeviceCapabilityProfiler.isArm64Abi("x86_64"))
        assertFalse(DeviceCapabilityProfiler.isArm64Abi(null))
    }

    @Test
    fun serializesProfileForMethodChannel() {
        val profile = DeviceCapabilityProfile(
            ramMb = 6144,
            freeStorageMb = 4096,
            abi = "arm64-v8a",
            isArm64 = true,
            androidApiLevel = 33,
            manufacturer = "Samsung",
            hasAiCore = false,
            hasNnapiSupport = true,
            tier = AiDeviceTier.TIER_1_SLM_1B,
        )
        val map = profile.toMethodChannelMap()
        assertEquals(6144, map["ramMb"])
        assertEquals(4096L, map["freeStorageMb"])
        assertEquals("arm64-v8a", map["abi"])
        assertEquals(true, map["isArm64"])
        assertEquals(33, map["androidApiLevel"])
        assertEquals("Samsung", map["manufacturer"])
        assertEquals("TIER_1_SLM_1B", map["tier"])
    }
}
