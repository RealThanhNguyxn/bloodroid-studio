# Devices and debugging

The Ubuntu package supplies ADB and QEMU. Use **Devices → Start virtual device** for a local Android 9 session. Review the [image download](../guest/IMAGE.md) and start the device after installation. When the [Blood runner](../guest/RUN.md) reports ready, choose **Android 9 · Studio**. The host uses a private ADB socket for this target and preserves the system ADB server for other devices.

Choose **View screen** from Devices or Build for the selected target. Studio refreshes the screenshot about once per second plus capture time. Click the image to tap. Back, Home and Wake send Android key events. Close the panel to end capture. No screenshots are written to disk by this feature. Use **Stop virtual device** to discard guest changes. Use disposable data on a trusted computer because other local processes can reach the loopback device port.

## Connect a phone over USB

1. Connect an unlocked phone with a USB data cable. Enable **USB debugging** in Developer options.
2. Open **Devices**. Studio scans every few seconds while this panel is visible. Click **Refresh devices** for an immediate scan. If Studio cannot find ADB, click **Install Platform Tools**. You can also use **Studio setup → Android Platform Tools**.
3. Click **Fetch terms** to review [Google’s Platform Tools terms](https://developer.android.com/tools/releases/platform-tools). If you agree, check the box and confirm. Studio downloads the pinned 37.0.3 archive from Google, verifies its size and SHA-256, restores execute permission on ADB and runs `adb version` before moving the tools into place.
4. Studio refreshes after installation. On the phone, allow USB debugging only for a computer you trust. Choose the phone in the toolbar. You can inspect its screen without installing a JDK or Gradle. Building an APK still requires Android build tools.

![Devices offers a standalone Platform Tools download when ADB is missing](usb-setup.png)

![Review the installation scope before fetching the terms](usb-review.png)

| What Devices shows | Next step |
|---|---|
| ADB missing | Choose **Install Platform Tools**. Switching USB modes cannot install ADB on the computer. |
| ADB cannot run | Check the reported path or use the standalone install to replace Studio’s own copy. |
| No phone detected | Ensure USB debugging is enabled. Try a data cable, another port, or File Transfer if the phone asks for USB mode. Wait a few seconds after reconnecting. |
| Unauthorized | Unlock the phone and approve the debugging prompt for this computer. |
| Offline | Reconnect the phone and toggle USB debugging. Studio rechecks offline and unauthorized phones while Devices is visible. |
| No permissions | On Linux, check user access and Android udev rules. |

## Developer setup for external Android tools

Devices and Studio setup use the same ADB lookup on each refresh. Studio checks its own standalone Platform Tools and managed SDK, then SDKs from `ANDROID_HOME` and `ANDROID_SDK_ROOT`, standard per-user SDK folders, `~/platform-tools` and absolute entries in `PATH`. Finder launches also check `~/Library/Android/sdk`, Homebrew locations under `/opt/homebrew` and `/usr/local`, and the managed folder under `~/Library/Application Support/bloodroid-studio`. An ADB-only installation works without the rest of the SDK. The optional emulator is discovered separately.

The Ubuntu package includes ADB. The [Mac preview](../packaging/macos/README.md) uses the same USB workflow. Screenshots show that renderer on Linux with an isolated search path. Actual USB access on macOS still needs a phone test. The private Android 9 guest described above is specific to Linux.

## Choose a target

For USB, enable USB debugging and approve the host on the device. For an
emulator, select an existing AVD and start it, then refresh after boot.
`devices()` returns one `{serial, state, model}` record per ADB transport.
A missing model is an empty string. Only a unique serial in the `device`
state can receive actions. Offline and unauthorized devices remain visible.
Every action checks the current list and uses `adb -s SERIAL`.
Studio shows serial numbers for identical models in the toolbar. When a
selected phone disconnects, choose a target again. Studio will keep the
selection empty even if another phone is already connected.

`avds()` returns names from `emulator -list-avds`, or an empty list if
the emulator is absent. Discovery command failures raise `RuntimeError`.
`start_avd(name)` rechecks the list before launching `emulator -avd NAME`.
It reports startup errors within 300 ms and otherwise returns the new PID.
The AVD can still fail to boot. Check the device list before deploying.

## Host calls

Call these synchronous functions on a worker thread. SDK commands have a
five-second timeout by default. Installation allows 120 seconds and launch
allows 30 seconds. A timeout ends the local command. Check device state
before retrying, as an in-progress operation can still finish on Android.

`device_action(action, serial, apk="", package="", activity="")` and
`start_avd(name)` return `{"ok": bool, "log": str}`. Use the package and
launcher from the same build as the supplied APK.

- **Run** (`run`) installs the APK with `-r`, which can replace an existing
  installation. It checks for install success before starting the launcher
  with `am start -W`. Supply an activity such as `.MainActivity` or
  `com.example.demo.MainActivity`. If launch fails, the APK remains installed.
- **Stop** (`stop`) force-stops the package for the current Android user.
- **Logcat** (`logcat`) requests a snapshot of up to 300 recent entries,
  filtered by the running app's main PID. It leaves log buffers intact.
  Logcat and Debug require a single matching `pidof PACKAGE` result.
  Secondary processes and previous runs are outside this filter.
- **Debug** (`debug`) deploys the supplied APK as for Run, then prepares a
  JDWP endpoint. Omit the APK to target an already running app without
  installing or relaunching it.

## Attach a debugger

Use a debuggable build. Debug checks the PID against `adb jdwp` and reuses a
matching TCP forward for that device and PID. Otherwise ADB picks an unused
port with `forward --no-rebind tcp:0 jdwp:PID`. The device module
returns `jdb -attach localhost:PORT` in the success log for both new and
reused forwards. The host can use this endpoint for an interactive console.
To attach manually with a local ADB server, run that command from a JDK
when no other debugger is attached. The app keeps running while you attach.
A successful device action confirms the forward is ready.

Studio detaches and removes its own forwards on exit. For a manual integration with the system ADB server, disconnect the debugger when done. For a newly created forward, run the
specific `adb -s SERIAL forward --remove tcp:PORT` command shown in the log.
Existing forwards are left alone. After an app restart the PID can change,
so request Debug again.

## Verify

Run the isolated fixture suite on a POSIX host from the repository root.

```sh
python3 -B -m unittest discover -s tests -p test_devices.py -v
```

For a read-only check against your installed SDK, run

```sh
python3 -B -c 'import devices; print(devices.devices(), devices.avds())'
```

## USB workflow verification

Run `python3 -m unittest discover -s tests -p test_usb.py` for isolated path, permission, download and consent checks. The optional Playwright case in `tests/test_studio.py` exercises the complete UI with a temporary executable and fixture agreement. It covers a missing installation, a disabled confirmation button, the refresh after setup, an unauthorized phone, an offline phone, a connected target and disconnection.

The Mac renderer also ran under Linux Electron with the Linux Python and Blood binaries. It loaded the live Google Platform Tools agreement without accepting it. Adding a real Linux ADB binary to an incomplete managed SDK while Studio was running made the next refresh find it. Against an isolated Android-x86 guest, Studio automatically switched from offline to connected and captured Android’s boot screen. This used loopback ADB. Physical USB on macOS and Google’s Mac binaries still need native testing.

![Live Android guest reached through the partial SDK and displayed by Studio](usb-transport.png)
