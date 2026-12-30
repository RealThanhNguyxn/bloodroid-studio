# Bloodroid Studio on Linux

## Run from source

Use Node.js 22.12 or later with npm, Python 3, and a graphical Linux session with Electron's system libraries and Chromium sandbox support. The native build uses the upstream Blood bootstrap and a native linker. Set `BLOOD_ROOT` to an existing upstream checkout to reuse its compiler and runtime. Otherwise the build fetches the pinned revision. The first Electron launch or package build downloads its runtime.

```sh
npm ci
npm run build:native
npm start -- "/absolute/path/to/Android project"
```

Run `npm start` without a path for the welcome screen. Use **New project** or **Open project** and **Browse** for the native folder chooser. Canceling the chooser returns to the dialog. A positional project path and `--project /path` both work. Use **Open project** in the project menu to switch folders within the running window. If you close the window with unsaved edits, **Keep Editing** returns to the editor. **Discard Changes** closes the window without saving any modified files.

For the Ubuntu desktop installer with package-managed prerequisites, see [the installer guide](installer.md).

## Build a portable package

```sh
npm run package:linux
tar -xf dist/bloodroid-studio-linux-x64.tar.xz
./bloodroid-studio-linux-x64/bloodroid-studio "/path/to/project"
```

The example is for Linux x64. Packaging runs the native build first and needs GNU tar and xz. The ready-to-run directory under `dist/` contains the same files as the archive. Keep the executable beside its libraries and resources. Python 3 must be on the launcher's PATH. Android builds and deployment need their own [build tools](android-build.md) and [device tools](devices.md).

The package includes Electron, its licenses, en-US resources, the launcher, the Python host, five Blood executables (document engine, resource index, image builder, provisioner and guest runner), the web UI and project templates. It leaves out npm dependencies, the bootstrap compiler, intermediate files, tests, projects, the Android SDK and the JDK. The runtime uses ordinary files under `resources/app` so Python can run the executables directly. The window icon is a 256 px PNG rendered from `web/mark.svg`.

On Linux without a detected GPU render node the launcher avoids software OpenGL overhead. Pass `--enable-gpu` to let Chromium choose acceleration on a system with a nonstandard device layout.

## Runtime boundary

The main process starts `python3 server.py --port 0` in the application directory. It appends `--project <absolute path>` only when a project was supplied. It waits up to 20 seconds for a flushed `BLOODROID_URL=` line carrying the loopback address and session token. Treat the URL as private. Closing the last window or receiving SIGINT or SIGTERM stops the Python process. If it ignores termination for 1.5 seconds, the launcher kills it.

The isolated, sandboxed preload exposes only `window.bloodroid.chooseDirectory()`. It takes no arguments and resolves to the selected absolute path or `null`. The main process checks the sender window, top frame and origin. The renderer sends the chosen folder to the host's existing project API. The window blocks other origins, redirects, page navigation, popups, subframes, downloads and permission requests. Use a Linux environment with Chromium sandbox support. If the sandbox helper reports an error, check the distribution's user-namespace or sandbox configuration before launching.

## Test

```sh
npm run test:electron
xvfb-run -a -s '-screen 0 1600x1000x24' npm run test:desktop
```

The first command uses Node's test runner and Python to check the server protocol, shutdown and package contents. The second opens a real Electron window with a temporary Python server and scripted dialog responses. It checks isolation, native bridge results, network and navigation restrictions, and host cleanup. Run it directly without `xvfb-run` on a graphical desktop.

## Earlier portable build measurements

These figures predate the installer and guest integration. See [Ubuntu measurements](installer.md) for the five-tool package.

These measurements used an integrated development snapshot on Ubuntu 24.04, a four-vCPU AMD EPYC 9V74 VM with 31 GiB RAM, Electron 45.8.3, Python 3.12.3, and Xvfb at 1600 × 1000. Both Blood binaries were built with the upstream bootstrap and LLVM 18. The host restricted unprivileged user namespaces and had no configured sandbox helper. The test harness supplied `--no-sandbox` externally for the disposable Xvfb session. The launcher and npm scripts leave sandboxing enabled. This run checks isolation settings and behavior but does not validate Chromium's OS sandbox.

- Development `node_modules` after fetching Electron measured 286.5 MiB. The x64 archive measured 87.0 MiB. The extracted directory measured 265.3 MiB by apparent size and occupied 265.4 MiB on disk. The application under `resources/app` accounted for 249 KiB, including both Blood binaries. These figures exclude host Python and Android tooling.
- Seven launches from the extracted package took 275–326 ms, with a **277 ms median**. Each used the same local profile and a generated nine-file Focus project passed on the command line. OS caches were warm. The timing probe used Playwright over a temporary loopback DevTools connection. It measured from process launch until the page was visible, the status read Ready, the editor contained source and highlighted spans, and two animation frames elapsed. Folder selection and installation time are excluded.
- A separate run without the probe measured **257.1 MiB proportional set size** five seconds after launch. Summing Linux `/proc/<pid>/smaps_rollup` across the six Electron processes and Python gave 131.1 MiB private memory and 560.8 MiB RSS. RSS counts shared pages multiple times. The measurement excludes Xvfb and independent Android tools.

For a size check after packaging, run `du -sb node_modules dist/*` and `du -sb dist/*/resources/app`. Divide bytes by 1,048,576 for MiB. Use `du -sB1` to check allocated space.
