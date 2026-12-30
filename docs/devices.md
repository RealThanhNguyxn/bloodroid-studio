# Devices and debugging

`devices.py` uses the Python standard library and the installed Android SDK.
Set `ANDROID_HOME` to the SDK directory, or put `platform-tools/adb` and
optionally `emulator/emulator` on `PATH`. The module checks `ANDROID_HOME`,
then `ANDROID_SDK_ROOT`, then `PATH`. It does not install SDK packages,
accept licenses, create virtual devices, or reset the ADB server.

## Choose a target

For USB, enable USB debugging and approve the host on the device. For an
emulator, select an existing AVD and start it, then refresh after boot.
`devices()` returns one `{serial, state, model}` record per ADB transport.
A missing model is an empty string. Only a unique serial in the `device`
state can receive actions. Offline and unauthorized devices remain visible.
Every action checks the current list and uses `adb -s SERIAL`.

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

Disconnect the debugger when done. For a newly created forward, run the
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
