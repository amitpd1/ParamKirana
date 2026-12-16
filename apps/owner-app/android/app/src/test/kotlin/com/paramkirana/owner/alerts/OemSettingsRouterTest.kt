package com.paramkirana.owner.alerts

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class OemSettingsRouterTest {

    @Test
    fun classifiesAllMajorIndianAndroidManufacturers() {
        assertEquals(OemBrand.XIAOMI, OemSettingsRouter.detectBrand("Xiaomi"))
        assertEquals(OemBrand.XIAOMI, OemSettingsRouter.detectBrand("Redmi"))
        assertEquals(OemBrand.XIAOMI, OemSettingsRouter.detectBrand("POCO"))
        assertEquals(OemBrand.OPPO, OemSettingsRouter.detectBrand("OPPO"))
        assertEquals(OemBrand.VIVO, OemSettingsRouter.detectBrand("vivo"))
        assertEquals(OemBrand.VIVO, OemSettingsRouter.detectBrand("iQOO"))
        assertEquals(OemBrand.REALME, OemSettingsRouter.detectBrand("realme"))
        assertEquals(OemBrand.SAMSUNG, OemSettingsRouter.detectBrand("samsung"))
        assertEquals(OemBrand.ONEPLUS, OemSettingsRouter.detectBrand("OnePlus"))
        assertEquals(OemBrand.OTHER, OemSettingsRouter.detectBrand("Google"))
        assertEquals(OemBrand.OTHER, OemSettingsRouter.detectBrand(null))
    }

    @Test
    fun providesAutostartTargetsForEverySupportedOem() {
        val supported = listOf(
            OemBrand.XIAOMI,
            OemBrand.OPPO,
            OemBrand.VIVO,
            OemBrand.REALME,
            OemBrand.SAMSUNG,
            OemBrand.ONEPLUS,
        )
        for (brand in supported) {
            val targets = OemSettingsRouter.autostartTargetsFor(brand)
            assertTrue("Expected autostart targets for $brand", targets.isNotEmpty())
        }
        assertTrue(OemSettingsRouter.autostartTargetsFor(OemBrand.OTHER).isEmpty())
    }
}
