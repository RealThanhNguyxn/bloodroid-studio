# Use a personal Android Virtual Device

Open a project and choose **Devices**. Studio looks for the Android SDK
emulator and runs `emulator -list-avds`. It uses existing AVDs only.
No images are downloaded and no SDK terms are accepted by these actions.

1. Select **Start** beside the AVD name. The SDK emulator opens its own
   window with its normal settings and persistent data. The launch message
   means the process started. Android can still be booting.
2. Refresh Devices. Once ADB reports the local emulator online and its
   console identifies the AVD, choose **Connect** beside its name and
   serial. This checks Android boot completion and selects that serial in
   the toolbar. Use Run, Debug or View screen as for a phone.
3. Use **Stop emulator** to close that emulator. Check the name and serial
   in the confirmation dialog. All apps on that AVD close, so save work
   first. The ordinary app Stop action only stops the project package.
   Closing Studio leaves personal emulators alone.

On Linux the Studio Android 9 guest remains a separate disposable device.
It uses its own ADB socket and never receives personal emulator commands.

## If an AVD is missing

- Install Android Emulator and Platform Tools in your Android SDK. Create
  a device in Android Studio Device Manager if the list is empty.
- Check the configured SDK and the standard per-user SDK. The macOS
  default is `~/Library/Android/sdk`. The Windows default is
  `%LOCALAPPDATA%/Android/Sdk`. Studio can find the emulator in a separate
  SDK from the build tools, including via `ANDROID_HOME`, `ANDROID_SDK_ROOT`
  or an absolute PATH entry. Refresh after changes.
- For offline devices, wait for Android to boot. If the console cannot
  identify the AVD, use the emulator window to close it. Studio never
  guesses which device to stop. A personal emulator does not need a
  wireless pairing address or an arbitrary TCP connection.

## Native API and tests

The `devices` response includes `avds`, `emulatorPath`, an optional
`avdHint` and an `avd` name on verified local emulator rows. The
`execute` actions take an `avd` name. Use `emulator` to launch,
`emulator-connect` with `serial` to check readiness, or `emulator-stop`
with `serial` and boolean `confirm` set to true after confirmation.
Both controls recheck the online transport and console identity. These
actions neither build the project nor need an existing APK.

Run `node --test tests/p23-avd.test.cjs tests/native-device.test.cjs`
after building the workers. Set `BS_BIN` for a separate build directory.
The native fixtures run on a POSIX test host with Mac and Windows SDK
layouts. The optional Chromium tests use the shared Playwright harness
and simulate both desktop views. Physical Mac and Windows emulator boots
require a host with a configured SDK, image and virtualization support.
