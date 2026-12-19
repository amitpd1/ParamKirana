# Staging Deployment & Real-Handset M3/M4 Runbook

*Plain-language guide for standing up ParamKirana on a Linux staging VPS (Docker Compose + Caddy HTTPS) and running the M3/M4 Android handset test.*

---

## 1. Prerequisites
- **Indian Linux VPS** (Ubuntu 24.04, 2 vCPU / 4 GB RAM minimum) with Docker Engine + Docker Compose v2 installed and ports `80` and `443` open.
- **Staging DNS record:** Point an `A` record (for example `staging.paramkirana.in`) to the VPS public IP.
- **Firebase project (free):**
  - Register Android app package `com.paramkirana.owner` and download `google-services.json`.
  - Create a Firebase Service Account JSON key (for `FCM_PROVIDER=fcm-v1`).
- **Staging OTP delivery (Option A — ₹0 third-party spend):**
  - Set `SMS_PROVIDER=webhook` pointing to a private HTTPS relay (for example a private ntfy/Slack/Telegram relay) with `SMS_WEBHOOK_TOKEN`, **or** temporarily `SMS_PROVIDER=disabled` while testing non-OTP flows.
  - Keep `WHATSAPP_PROVIDER=disabled` and `VOICE_CALL_PROVIDER=disabled` until Meta/Exotel accounts are approved.

---

## 2. Deploy the Staging Stack on the VPS
```bash
git clone https://github.com/amitpd1/ParamKirana.git /opt/paramkirana
cd /opt/paramkirana

# Create your staging env file (NEVER commit it)
# Use hex/alphanumeric passwords (`openssl rand -hex 24`) for Postgres & Valkey
# and >=32-char random secrets (`openssl rand -base64 36`) for JWT_SECRET & DELIVERY_LINK_SECRET.
cp infra/.env.staging.example infra/.env.staging
nano infra/.env.staging

# Base64-encode your Firebase service account JSON for FIREBASE_SERVICE_ACCOUNT_JSON:
base64 -w 0 firebase-service-account.json
```

Start the stack (runs Postgres 16 + RLS role init, Valkey 8, Prisma migrations + `db:bootstrap`, API, Web, and Caddy automatic HTTPS):
```bash
chmod +x infra/postgres/init-staging/01-init-roles.sh infra/scripts/*.sh
docker compose -f infra/docker-compose.staging.yml --env-file infra/.env.staging up -d --build
```

Verify health:
```bash
curl -fsS https://staging.paramkirana.in/health
# Expected: {"status":"ok","service":"paramkirana-api","db":"up","valkey":"up",...}
```

Schedule nightly PostgreSQL backups (`chmod +x infra/scripts/*.sh` and add to root crontab):
```bash
chmod +x /opt/paramkirana/infra/scripts/backup-db.sh /opt/paramkirana/infra/scripts/restore-db.sh
# 02:30 IST (21:00 UTC) daily:
0 21 * * * /opt/paramkirana/infra/scripts/backup-db.sh >> /var/log/paramkirana-backup.log 2>&1
```

---

## 3. Build a Signed Staging Android APK
1. Place Firebase's `google-services.json` at `apps/owner-app/android/app/google-services.json` (git-ignored).
2. Generate a staging keystore once and copy `apps/owner-app/android/key.properties.example` to `apps/owner-app/android/key.properties` (git-ignored):
   ```bash
   cd apps/owner-app/android
   keytool -genkey -v -keystore paramkirana-staging.jks -keyalg RSA -keysize 2048 -validity 10000 -alias paramkirana
   ```
3. Build split release APKs pointed at staging (each split must stay **< 25 MB**):
   ```bash
   cd apps/owner-app
   flutter build apk --release --split-per-abi \
     --dart-define=API_BASE_URL=https://staging.paramkirana.in \
     --dart-define=APP_BASE_URL=https://staging.paramkirana.in
   ```
4. Install `build/app/outputs/flutter-apk/app-arm64-v8a-release.apk` onto a test Android handset (`adb install -r ...`).

---

## 4. M3 / M4 Real-Handset Sign-Off Checklist
- [ ] **Control Center (`/admin`):** Log in with `BOOTSTRAP_ADMIN_PHONE`, verify `ai_assistant_enabled = false` and `ads_enabled = false`, import starter catalog CSV, approve a test store.
- [ ] **Owner Onboarding (< 10 min):** Install Owner APK, complete phone OTP + 5-step shop wizard + pick starter items + verify store QR poster shows `staging.paramkirana.in/<slug>`.
- [ ] **OEM Alert Test (Locked Screen & Killed App):** Complete in-app OEM battery-saver guide, lock the phone screen, place an order from a second phone at `https://staging.paramkirana.in/<slug>`, and verify the looping `shop_bell.ogg` alarm wakes the handset in **< 5 seconds** (MVP gate: < 10 s).
- [ ] **Order Lifecycle & Item Edit:** Accept order, mark 1 item unavailable (confirm customer page recalculates total live), mark Ready, generate `/d/<token>` delivery link (confirm it uses `staging.paramkirana.in/d/...`), open link in browser and mark Delivered.
- [ ] **Payments & Privacy:** Scan customer UPI QR in a UPI app (confirm direct-to-store payee & exact amount), verify customer `/account` DPDP JSON export, and confirm zero AI widgets appear anywhere in the Owner app while `ai_assistant_enabled = false`.
- [ ] **Backup Drill:** Run `infra/scripts/backup-db.sh` and verify the `.dump` and `.sha256` files are created cleanly.
