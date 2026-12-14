package com.paramkirana.owner.alerts

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings

enum class OemBrand(val key: String) {
    XIAOMI("xiaomi"),
    OPPO("oppo"),
    VIVO("vivo"),
    REALME("realme"),
    SAMSUNG("samsung"),
    ONEPLUS("oneplus"),
    OTHER("other"),
}

data class OemComponentTarget(
    val packageName: String,
    val className: String,
)

object OemSettingsRouter {
    fun detectBrand(manufacturer: String?): OemBrand {
        val normalized = manufacturer?.trim()?.lowercase().orEmpty()
        return when {
            normalized.contains("xiaomi") ||
                normalized.contains("redmi") ||
                normalized.contains("poco") ||
                normalized.contains("blackshark") -> OemBrand.XIAOMI
            normalized.contains("realme") -> OemBrand.REALME
            normalized.contains("oppo") -> OemBrand.OPPO
            normalized.contains("vivo") || normalized.contains("iqoo") -> OemBrand.VIVO
            normalized.contains("samsung") -> OemBrand.SAMSUNG
            normalized.contains("oneplus") -> OemBrand.ONEPLUS
            else -> OemBrand.OTHER
        }
    }

    fun autostartTargetsFor(brand: OemBrand): List<OemComponentTarget> = when (brand) {
        OemBrand.XIAOMI -> listOf(
            OemComponentTarget(
                "com.miui.securitycenter",
                "com.miui.permcenter.autostart.AutoStartManagementActivity",
            ),
            OemComponentTarget(
                "com.miui.securitycenter",
                "com.miui.powercenter.PowerSettings",
            ),
        )
        OemBrand.OPPO -> listOf(
            OemComponentTarget(
                "com.coloros.safecenter",
                "com.coloros.safecenter.permission.startup.StartupAppListActivity",
            ),
            OemComponentTarget(
                "com.oplus.safecenter",
                "com.oplus.safecenter.permission.startup.StartupAppListActivity",
            ),
            OemComponentTarget(
                "com.oppo.safe",
                "com.oppo.safe.permission.startup.StartupAppListActivity",
            ),
        )
        OemBrand.REALME -> listOf(
            OemComponentTarget(
                "com.coloros.safecenter",
                "com.coloros.safecenter.startupapp.StartupAppListActivity",
            ),
            OemComponentTarget(
                "com.oplus.safecenter",
                "com.oplus.safecenter.permission.startup.StartupAppListActivity",
            ),
            OemComponentTarget(
                "com.coloros.safecenter",
                "com.coloros.safecenter.permission.startup.StartupAppListActivity",
            ),
        )
        OemBrand.VIVO -> listOf(
            OemComponentTarget(
                "com.iqoo.secure",
                "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity",
            ),
            OemComponentTarget(
                "com.vivo.permissionmanager",
                "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
            ),
            OemComponentTarget(
                "com.iqoo.secure",
                "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
            ),
        )
        OemBrand.SAMSUNG -> listOf(
            OemComponentTarget(
                "com.samsung.android.lool",
                "com.samsung.android.sm.battery.ui.BatteryActivity",
            ),
            OemComponentTarget(
                "com.samsung.android.sm_cn",
                "com.samsung.android.sm.ui.ram.AutoRunActivity",
            ),
        )
        OemBrand.ONEPLUS -> listOf(
            OemComponentTarget(
                "com.oneplus.security",
                "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity",
            ),
            OemComponentTarget(
                "com.oplus.battery",
                "com.oplus.powermanager.fuelgaue.PowerControlActivity",
            ),
        )
        OemBrand.OTHER -> emptyList()
    }

    fun openOemAutostartSettings(context: Context, manufacturer: String?): Boolean {
        val brand = detectBrand(manufacturer)
        val targets = autostartTargetsFor(brand)
        val pm = context.packageManager

        for (target in targets) {
            val intent = Intent().apply {
                component = ComponentName(target.packageName, target.className)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (isResolvable(pm, intent)) {
                val launched = runCatching { context.startActivity(intent) }.isSuccess
                if (launched) return true
            }
        }

        return openBatteryOptimizationSettings(context)
    }

    fun openBatteryOptimizationSettings(context: Context): Boolean {
        val batteryIntent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (isResolvable(context.packageManager, batteryIntent)) {
            if (runCatching { context.startActivity(batteryIntent) }.isSuccess) {
                return true
            }
        }
        return openAppDetailsSettings(context)
    }

    fun openRequestIgnoreBatteryOptimization(context: Context): Boolean {
        val intent = Intent(
            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:${context.packageName}"),
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (isResolvable(context.packageManager, intent)) {
            if (runCatching { context.startActivity(intent) }.isSuccess) {
                return true
            }
        }
        return openBatteryOptimizationSettings(context)
    }

    fun openNotificationSettings(context: Context): Boolean {
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (isResolvable(context.packageManager, intent)) {
            if (runCatching { context.startActivity(intent) }.isSuccess) {
                return true
            }
        }
        return openAppDetailsSettings(context)
    }

    fun openAppDetailsSettings(context: Context): Boolean {
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${context.packageName}"),
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching { context.startActivity(intent) }.isSuccess
    }

    private fun isResolvable(pm: PackageManager, intent: Intent): Boolean {
        return pm.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY) != null
    }
}
