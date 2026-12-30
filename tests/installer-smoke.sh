#!/bin/sh
# Offline, non-root check using only tools present after installing the .deb.
set -eu
test "$(id -u)" -ne 0
install=/opt/bloodroid-studio
test "$(stat -c '%u:%g:%a' "$install/chrome-sandbox")" = 0:0:4755
test "$(readlink -f /usr/bin/bloodroid-studio)" = "$install/bloodroid-studio"
grep -Fx "Exec=$install/bloodroid-studio" /usr/share/applications/bloodroid-studio.desktop
test -s /usr/share/icons/hicolor/256x256/apps/bloodroid-studio.png
export PATH=/usr/bin:/bin:/usr/sbin:/usr/lib/android-sdk/build-tools/debian:/usr/lib/android-sdk/platform-tools
export BS_APP="$install/resources/app" BS_OS=linux BS_ARCH=x64
export BS_BIN="$BS_APP/build"
cd "$BS_APP"
for tool in router analysis workspace builder deps tools device guest image provision runner; do
    test -x "$BS_BIN/$tool"
done
for tool in debugfs mke2fs qemu-system-x86_64 curl unzip adb javac; do
    command -v "$tool"
done
HOME=$(mktemp -d /tmp/bloodroid-install.XXXXXXXX)
export HOME
export BS_DATA="$HOME/.local/share/bloodroid-studio" BS_SESSION="$HOME/session"
mkdir -m 700 "$BS_SESSION"
request() {
    printf '%s' "$2" | "$BS_BIN/router" "$1"
}
trap 'request shutdown "{}" || true; rm -r "$HOME"' EXIT
unset ANDROID_HOME ANDROID_SDK_ROOT JAVA_HOME GRADLE_USER_HOME XDG_DATA_HOME
key() {
    sed -n 's/.*"key" *: *"\([^"]*\)".*/\1/p'
}
info=$(request info '{}')
printf '%s\n' "$info" | grep -E '"root" *: *null'
welcome=$(printf '%s\n' "$info" | key)
test -n "$welcome"
project="$HOME/Sample Project"
created=$(request create "{\"key\":\"$welcome\",\"root\":\"$project\",\"package\":\"example.sample\",\"name\":\"Sample\",\"language\":\"java\"}")
current=$(printf '%s\n' "$created" | key)
test -n "$current"
result=$(request execute "{\"key\":\"$current\",\"action\":\"build\",\"trust\":true}")
printf '%s\n' "$result" | grep -E '"ok" *: *true'
apksigner verify --verbose "$project/app/build/outputs/apk/debug/app-debug.apk"
