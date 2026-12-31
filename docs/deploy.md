# Deploying changes

Run, Debug and Apply all require a trusted project and a successful build.
The device worker uses the APK, application ID and launcher from that build.
A failed build stops before deployment.

| Situation | What happens |
| --- | --- |
| First deployment, different device or unverified installation | Studio requests a full replacement install, then launches the app. |
| Same verified APK, Apply, one running app process | Studio leaves the process and activity alone. |
| Same verified APK, Run or Debug | Studio starts the launcher with Android's single-top flag. A launcher that is already on top can receive the intent without a new instance. |
| Same verified APK, Apply, app stopped | Studio starts the app without reinstalling. |
| Changed APK, previous installation verified | Studio requests ADB fast deploy when supported, otherwise a regular install. Android can restart the process. Studio launches the app after installation. |

A source edit can produce an identical APK. Apply can preserve the running
app in that case. An edit that produces new code or resources can lose
in-memory state. Save any important state before applying changes.

## Apply on save

Turn on **Apply on save** beside the Apply button to run Apply after each
successful save in Studio. It is off by default, needs a selected device and
asks for build trust if you have not granted it. It turns off when you switch
projects or close Studio.

- Each Apply builds the files on disk. Saving one tab leaves other edited tabs
  unsaved. Use **Save all** for a change that spans several files.
- Saves made during a build or another device task share one Apply afterward.
- A failed build opens the Build panel. Otherwise the open panel stays put.
- Apply closes the debugger, so saves made while debugging share one Apply when
  the session ends. Choosing **Stop** leaves the app closed and skips it.
- If the selected device disconnects, Studio saves the file and asks you to
  choose a device again.

This is not hot reload. The table above still decides whether the app keeps
running, and an edit that changes the APK can restart it. Files changed by
other editors do not trigger Apply.

## How Studio checks an installation

The builder fingerprints the APK before and after signature verification and
package inspection. A build cache hit must match the private cache record's
signed APK digest. The device worker independently hashes the local APK
against this build receipt and checks again before launching.

The private Studio session keeps the last successful deployment in
`deploy.json`. To reuse it, Studio checks the project, output path, launcher
component, selected serial and ADB server context. It asks Android for its
boot ID, current user, SDK level and single base APK path, then compares the
installed file's SHA-256 with the previous receipt. A PID alone cannot permit
reuse. A reboot, changed user, split APK, inaccessible file or unsupported
probe forces a full install. If Android confirms installation but cannot
report the checksum, the next request also reinstalls. A reported checksum
mismatch after installation blocks launch.

The worker invalidates the previous record before deployment. A failed
install, changed local file or missing launch confirmation leaves no new
record. ADB commands use the selected serial and Studio's guest retains its
own private ADB server.

## Compatibility and limits

* [ADB fast deploy](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/client/adb_install.cpp)
  needs Android API 24 or newer and an ADB client advertising
  `--fastdeploy`. The request allows ADB to fall back to a regular transfer.
  If fast deploy fails, Studio reports the failure and retries a regular
  install once. An uncertain timeout or truncated response stops the attempt.
* [Android incremental installation](https://source.android.com/docs/security/features/apksigning/v4)
  uses a separate v4 signature file. Studio does not force that mode for
  single-APK builds without a verified matching sidecar.
* [Android Studio's live Apply Changes](https://developer.android.com/studio/run#apply-changes)
  uses Android runtime tooling for debuggable apps on API 26 or newer.
  This worker does not ship a JVMTI agent, redefine classes or patch
  resources inside a running process. It reports installation and relaunch
  when the APK changes.

## Checks

After building the native workers, run
`node --test tests/p23-deploy.test.cjs tests/native-device.test.cjs tests/native-deploy.test.cjs`.
With Playwright Core and Chromium installed, `node --test tests/apply-on-save.test.cjs`
checks when a save starts an Apply.
Set `BS_APK=1` with Android build tools and a JDK installed to include the real
signature, cache and damaged-output checks. For a guest smoke test, run a
timer app, tap Start and select Apply without edits. Check that the timer
continues on the same PID. Change a visible string, apply again and confirm
the new text after launch.
