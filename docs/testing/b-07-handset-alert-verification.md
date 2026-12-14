# B-07 Manual Handset Alert Verification Plan

*Purpose: Verify that ParamKirana's high-priority data-only FCM + Kotlin `OrderAlarmService` reliably wakes and rings Indian kirana Android handsets in **< 10 s (MVP gate)** and **< 5 s p95 (pilot gate)** across aggressive OEM battery savers.*

---

## 1. Target 10-Handset Matrix (₹8k–₹18k Karnataka Kirana Fleet)

| # | OEM / OS Skin | Representative Device | Android Version | RAM | Specific OEM Setting to Verify |
|---|---|---|---|---|---|
| 1 | Xiaomi / MIUI | Redmi 12 / 13C | Android 13–14 | 4 GB | Security -> Autostart ON; Battery Saver -> No restrictions |
| 2 | Xiaomi / HyperOS | POCO C65 / M6 | Android 14 | 4 GB | Autostart ON; Show on Lock Screen ON |
| 3 | Samsung / One UI | Galaxy A05 / A14 / M14 | Android 13–14 | 4 GB | Battery -> Unrestricted; Device Care -> Never sleeping apps |
| 4 | Samsung / One UI Core | Galaxy A04e (low-end) | Android 12–13 | 2–3 GB | Verify smooth alarm + no OOM kill |
| 5 | Vivo / Funtouch OS | Vivo Y16 / Y18 | Android 12–14 | 4 GB | Background power consumption -> High; Autostart ON |
| 6 | iQOO / Funtouch OS | iQOO Z9x | Android 14 | 6 GB | Autostart ON; Floating + Lock screen notifications ON |
| 7 | Oppo / ColorOS | Oppo A17 / A38 | Android 12–14 | 4 GB | App Management -> Allow auto-launch + Allow background activity |
| 8 | Realme / Realme UI | Realme Narzo N53 / C53 | Android 13–14 | 4 GB | Auto-launch ON; Allow background activity ON |
| 9 | OnePlus / OxygenOS | OnePlus Nord CE 3 Lite | Android 13–14 | 8 GB | Battery -> Unrestricted; Auto-launch ON |
| 10 | Motorola / Stock Android | Moto G04 / G24 | Android 14 | 4 GB | Battery -> Unrestricted; `USE_FULL_SCREEN_INTENT` allowed (Android 14) |

---

## 2. Pre-Test Setup

1. Install debug/release APK (`com.paramkirana.owner`) with valid Firebase `google-services.json` configured for staging.
2. Sign in as a store owner and confirm `POST /api/v1/owner/device-token` succeeded.
3. Open **More -> Keep Alerts Working** (`OemBatteryGuideScreen`):
   - Verify the detected phone brand chip matches the handset OEM.
   - Tap **Open Autostart Settings** -> confirm the OEM autostart screen opens (or falls back cleanly to Battery Settings).
   - Tap **Allow Background Battery** -> select *Unrestricted / No restrictions*.
   - Tap **Open Notification Settings** -> confirm `New Order Alarms` (`pk_new_orders_alarm`) channel is enabled with sound and lock-screen pop-up.
   - Tap **Test Shop Bell Sound** -> confirm loud looping brass bell plays on the `ALARM` volume stream even if phone media volume is muted; tap **Stop Test Bell** to confirm immediate silence.
   - Return to guide -> verify summary turns green (**Order Alerts Ready**).

---

## 3. Core Reliability Scenarios (Run on Every Handset)

Use `POST /api/v1/dev/simulate-customer-order` (staging/dev) or place a real test order and record wall-clock latency from API `201 Created` to audible bell start:

| Scenario | Device State Before Trigger | Expected Behaviour | Pass Criteria |
|---|---|---|---|
| **S1: Foreground** | App open on Orders tab | `OrderAlarmService` starts immediately; looping `shop_bell.ogg` + vibration plays; Flutter receives `onNewOrderAlert`. | Audible bell in **< 3 s**; silences immediately on Stop/Accept/Reject. |
| **S2: Backgrounded** | Home screen visible, screen ON | High-priority data-only FCM starts foreground service with ongoing alarm notification and looping bell. | Audible bell in **< 5 s**; tapping notification opens app to order. |
| **S3: Swiped Away (Recents)** | App swiped off Recent Apps list | FCM wakes process -> `OrderAlarmService` rings continuously; tapping notification relaunches app. | Audible bell in **< 8 s** (MVP < 10 s). |
| **S4: Screen Locked** | Screen locked for 2+ minutes | `FullScreenIntent` wakes display (`showWhenLocked="true"`, `turnScreenOn="true"`) + looping alarm plays over lock screen. | Screen wakes + audible bell in **< 8 s**. |
| **S5: Deep Doze Mode** | Run `adb shell dumpsys deviceidle force-idle` on USB-disconnected Wi-Fi/4G device | High-priority data-only FCM breaks through Doze; foreground service acquires bounded `PARTIAL_WAKE_LOCK` and loops bell. | Audible bell in **< 10 s**; no `BackgroundServiceStartNotAllowedException` in `logcat`. |
| **S6: Silence Action** | Bell actively ringing in notification shade | Tap **Silence Bell** notification action -> `OrderAlarmActionReceiver` stops `OrderAlarmService` immediately. | Audio + vibration + notification stop within **< 1 s**. |
| **S7: Multi-Device `CANCEL_ALARM`** | Two owner phones logged into same store; both ringing for Order X | Accept Order X on Phone A -> server sends `CANCEL_ALARM` FCM -> Phone B silences automatically. | Phone B stops ringing within **< 5 s** with zero owner taps. |
| **S8: Stale `CANCEL_ALARM` Safety** | Order A already silenced; Order B now actively ringing | Late `CANCEL_ALARM` arrives for Order A -> `OrderAlarmService` / `OrderAlarmEventBus` ignores it. | Order B continues ringing uninterrupted. |
| **S9: 5-Min Timeout Auto-Decline** | Do not touch phone for 5 min | Step 0 (0 s) rings -> Step 1 (60 s) re-alerts -> Step 2 (2 m) WhatsApp/SMS -> Step 3 (3 m) call -> Step 4 (5 m) `DECLINED_TIMEOUT` + `CANCEL_ALARM` stops bell. | Bell stops automatically at 5 min; WakeLock released (`dumpsys power`). |

---

## 4. Sign-Off Checklist (Before M4 Friendly Store Launch)

- [ ] 10 / 10 handsets pass S1–S7 with **0 crashes** in `adb logcat`.
- [ ] Median alert latency **< 3 s**, p95 **< 5 s** (hard MVP gate: **< 10 s** on all 10 models).
- [ ] `adb shell dumpsys power` confirms `paramkirana:OrderAlarmWakeLock` is **not held** after alarm stops.
- [ ] Release APK size (`flutter build apk --release --split-per-abi`) verified **< 25 MB** (including `shop_bell.ogg`).
- [ ] Zero `READ_SMS` permissions declared in merged `AndroidManifest.xml`.
