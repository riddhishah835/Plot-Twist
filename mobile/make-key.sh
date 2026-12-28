#!/bin/sh
# Makes the key that proves updates to the Android app come from you. Run it once,
# on your own computer or in a private terminal. It needs Java (keytool).
set -e
[ -e plot-twist.jks ] && { echo "plot-twist.jks already exists. Keep using that one."; exit 1; }
password=$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')
keytool -genkeypair -keystore plot-twist.jks -alias plot-twist -keyalg RSA -keysize 4096 -validity 20000 \
  -storepass "$password" -keypass "$password" -dname "CN=Plot Twist"
base64 < plot-twist.jks | tr -d '\n' > plot-twist.jks.txt
echo
echo "On GitHub, open Settings, Secrets and variables, Actions, and add two repository secrets:"
echo "  ANDROID_KEY           everything inside plot-twist.jks.txt"
echo "  ANDROID_KEY_PASSWORD  $password"
echo "Then save plot-twist.jks and the password somewhere safe, and delete plot-twist.jks.txt."
echo "If you lose them, everyone has to uninstall the app before they can get a new one."
