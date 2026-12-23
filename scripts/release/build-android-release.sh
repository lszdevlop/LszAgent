#!/usr/bin/env bash
# Builds the release APK and signs it with the release key (CI only):
#   build-android-release.sh <output.apk>
# The programs have to be in place already, see build-android-backend.mjs.
set -euo pipefail

output="$(realpath -m "$1")"
cd "$(dirname "$0")/../.."

# Pin LszAgent's own public signing certificate for in-place updates.
certificate_sha256=859adf620328e320199165922d6ff269ef7964514ed85e36c9e5d669459db1e5

export LIVEAGENT_ANDROID_KEYSTORE="$RUNNER_TEMP/release.keystore"
trap 'rm -f "$LIVEAGENT_ANDROID_KEYSTORE"' EXIT
# Windows tools add CRLF and BEGIN/END lines.
(umask 077 && sed '/^-----/d' <<<"$ANDROID_KEYSTORE_BASE64" | base64 --decode --ignore-garbage > "$LIVEAGENT_ANDROID_KEYSTORE")

unset ANDROID_KEYSTORE_BASE64

# Android refuses to install a lower code over a higher one. Minutes since 1970
# go up across workflows, whose run numbers are unrelated.
LIVEAGENT_ANDROID_VERSION_CODE="$(($(date +%s) / 60))"
export LIVEAGENT_ANDROID_VERSION_CODE

(cd crates/agent-mobile/android && sh gradlew --console=plain assembleRelease)

mkdir -p "$(dirname "$output")"
cp crates/agent-mobile/android/app/build/outputs/apk/release/app-release.apk "$output"

build_tools="$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 | sort -V | tail -1)"
badging="$("$build_tools/aapt2" dump badging "$output")"
head -1 <<<"$badging"
grep -qF "package: name='com.lszdevlop.lszagent'" <<<"$badging"
grep -qF "application-label:'LszAgent'" <<<"$badging"
grep -qF "versionCode='$LIVEAGENT_ANDROID_VERSION_CODE'" <<<"$badging"
if grep -q '^application-debuggable' <<<"$badging"; then
  echo "The release APK must not be debuggable." >&2
  exit 1
fi
contents="$(unzip -Z1 "$output")"
for program in libkbrain.so libgateway.so; do
  grep -Fxq "lib/arm64-v8a/$program" <<<"$contents"
done
if [ -n "${LIVEAGENT_APP_VERSION:-}" ]; then
  grep -qF "versionName='$LIVEAGENT_APP_VERSION'" <<<"$badging"
fi
certificates="$("$build_tools/apksigner" verify --print-certs "$output")"
echo "$certificates"
grep -qF "certificate SHA-256 digest: $certificate_sha256" <<<"$certificates"
