#!/usr/bin/env bash
# Runs inside the CI emulator.
set -euo pipefail
ID=com.hanzala.lifesync
mkdir -p results

echo "== release APK installs and starts"
adb install apk/lifesync.apk
adb shell pm grant $ID android.permission.POST_NOTIFICATIONS || true
adb logcat -c
adb shell monkey -p $ID -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 20
adb exec-out screencap -p > results/release-start.png
adb shell pidof $ID
! adb logcat -d | grep -A5 "FATAL EXCEPTION"
# A release build does not let a computer read its files.
! adb shell run-as $ID ls
adb uninstall $ID

echo "== test APK: use the app"
adb install apk/lifesync-debug.apk
adb shell pm grant $ID android.permission.POST_NOTIFICATIONS || true
node frontend/tests/emulator.mjs || { adb logcat -d | grep -iE -A20 "FATAL EXCEPTION|render process|lowmemorykiller|am_crash|has died" | head -80; exit 1; }

echo "== Android's own backup brings the data back after a reinstall"
adb shell bmgr enable true
adb shell bmgr transport com.android.localtransport/.LocalTransport
# (Not force-stopped: Android refuses to back up a stopped app.)
adb shell bmgr backupnow $ID | tee results/backup.txt
grep -q "Package $ID with result: Success" results/backup.txt
adb uninstall $ID
adb install apk/lifesync-debug.apk
sleep 10
adb shell pm grant $ID android.permission.POST_NOTIFICATIONS || true
node frontend/tests/emulator.mjs restored
