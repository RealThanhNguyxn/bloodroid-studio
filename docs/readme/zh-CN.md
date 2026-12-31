# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**简体中文** · [English][en] · **[全部 21 种语言][languages]**

Bloodroid Studio 是一款用于 Android 开发的桌面 IDE。运行在沙盒中的 Electron 界面连接到用 Blood 编写的原生后端。

即使没有安装 Android SDK，也能离线编辑 Java、Kotlin 和 XML 文件，搜索尚未保存的内容，查看诊断信息并预览布局。

## 下载 0.2.0

| 平台 | 下载 | 安装方法 |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | 用 [App Center][install] 打开安装包。Ubuntu 会安装离线构建 Java 示例项目所需的工具。 |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | 解压后，将 **Bloodroid Studio.app** 拖到 Applications 文件夹。 |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | 解压后，将 **Bloodroid Studio.app** 拖到 Applications 文件夹。 |
| Windows · x64 · 便携版 | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | 将整个压缩包解压到本地，选择较短且仅含 ASCII 字符的路径，例如 `C:\Bloodroid`。项目路径也只能包含 ASCII 字符。运行 `Bloodroid Studio.exe`。 |

[SHA256SUMS][checksums] · [源代码 (ZIP)][source]

请通过 [GitHub Releases][releases] 手动更新 0.2.0 公开预览版。此版本不包含 [BloodForge 构建阶段复用 (#5)][pr5]、[设备实时投屏和部署改进 (#6)][pr6]或[编辑器智能辅助、预览、终端和 Git 改进 (#7)][pr7]。这些改动计划在下一版本推出，前提是通过测试并完成合并。

**预览版注意事项**　[macOS 版应用][mac] 使用临时签名（ad hoc），未经 Apple 公证，Gatekeeper 可能会阻止其运行。Windows 版未签名，仅在 Wine 下测试过。请只打开来源可信的版本。

![在编辑器中修改 Orbit 的 XML 布局，右侧显示实时预览][workspace]

## 性能基准测试

我们在同一台 Ubuntu 24.04 x64 虚拟机上，使用小型 Java 应用 Orbit 依次测试了 Bloodroid Studio 0.2.0 和 Android Studio Rabbit 3 (2026.2.3 Patch 1)。除解压后大小仅测量一次外，其余数据均为三次测试的中位数。

| 指标 | Bloodroid Studio | Android Studio | 相对 Android Studio 的变化 |
| --- | ---: | ---: | ---: |
| Java 编辑器就绪时间（热启动） | 251.59 ms | 5,263.68 ms | −95.22% |
| Java 编辑器就绪时间（冷启动） | 304.60 ms | 6,802.78 ms | −95.52% |
| 空闲时的内存占用（PSS） | 252.15 MiB | 1,967.23 MiB | −87.18% |
| 移动光标时的 CPU 占用率（占单个核心的百分比） | 5.416% | 64.577% | −91.61% |
| 解压后大小（仅 IDE） | 279.49 MB | 3,748.08 MB | −92.54% |
| Gradle 全量构建（clean） | 1,018.43 ms | 1,018.78 ms | −0.03% |

测试冷启动时，我们重置了 IDE 的用户配置或缓存，同时保留了操作系统缓存。解压后大小不含 SDK、Gradle 和项目文件。

**两个 IDE 下的 Gradle 构建耗时几乎相同。** 我们每次只打开一个 IDE，从外部执行相同的离线构建，未使用 Android Gradle 插件。测试仅涉及一个小型项目，大型应用的结果可能不同。

[测试方法与结果][perf] · [原始数据 (JSON)][data] · [验证与局限性][verification]

## 运行你的第一个应用

1. 选择 **New project**，在空文件夹中创建 Java 或 Kotlin 计时器应用。也可以选择 **Open project** 打开已有的项目文件夹。
2. 打开 **Manage tools** 或 **Studio setup**，选择 **Java & XML** 或 **Kotlin & XML**，查看缺少的工具并阅读 SDK 条款。ADB 用于连接设备。构建应用还需要 [JDK 和 Android SDK][setup]。
3. 编辑 `app/src/main/res/layout/activity_main.xml`。[预览][preview]只能近似呈现 Android 的渲染效果，请在设备上确认实际效果。
4. 选择 **Build**。请只信任你已审查过的项目。构建脚本可以使用你的权限执行命令。签名后的调试版 APK 位于 `app/build/outputs/apk/debug/`。
5. 启用 USB 调试并授权你信任的计算机，或启动虚拟设备。选好目标设备后，选择 **Run**。用 **Logcat** 查看日志，用 **Debug** 设置 Java 断点。

[编辑器快捷键][editor] · [USB 设置][usb] · [设备与调试][devices]

## 支持的项目类型

- **直接构建**采用 [Blood 构建器][build]，适用于由 Studio 生成且采用标准脚本的单模块项目。构建器支持本地的类库 JAR 文件和[部分 Maven Central 依赖项][deps]。
- 如果项目包含 Gradle Wrapper，Studio 会优先使用 **Gradle**。如果项目需要自定义构建但没有 Wrapper，请安装 **Gradle compatibility**。Studio 会运行 `:app:assembleDebug`，并在标准位置查找调试版 APK。使用其他模块、产品变种或重命名的输出文件时，可能需要单独配置 Gradle 构建流程。

## 构建和测试 Studio

在 Linux x86-64 上安装 Git、Node.js 22.12+、npm、Clang 和 LLVM（均为 18 版）、GNU coreutils、awk、链接器和标准构建工具。请使用配有 Electron 所需库且支持 Chromium 沙盒的图形桌面环境。构建时会获取[指定版本的 Blood 工具链][blood]。如果 `BLOOD_ROOT` 已指向该版本的本地源码目录，则直接使用本地副本。

```sh
npm ci
npm run build:native
npm start
```

关闭 Studio 后，在仓库根目录运行测试。

```sh
npm test
npm run test:desktop
```

[测试前提条件][tests] · [桌面应用架构与打包][desktop] · [原生路由模块][router]

[en]: ../../README.md
[languages]: ../languages.md
[install]: ../installer.md
[mac]: ../../packaging/macos/README.md
[workspace]: ../workspace.png
[perf]: ../../perf/README.md
[data]: ../../perf/orbit.json
[verification]: ../verification.md
[setup]: ../setup.md
[preview]: ../preview.md
[editor]: ../editor.md
[usb]: ../devices.md#connect-a-phone-over-usb
[devices]: ../devices.md
[build]: ../android-build.md
[deps]: ../dependencies.md
[blood]: https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2
[tests]: ../../tests/README.md
[desktop]: ../electron.md
[router]: ../../native/router.blood
[ubuntu]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/bloodroid-studio_0.2.0_amd64.deb
[mac-arm]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/Bloodroid-Studio-0.2.0-arm64.tar.xz
[mac-intel]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/Bloodroid-Studio-0.2.0-x64.tar.xz
[windows]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/Bloodroid-Studio-0.2.0-windows-x64.7z
[checksums]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/SHA256SUMS
[source]: https://github.com/mohakchakraborty2004/bloodroid-studio/archive/d2797401d1e6c0885ffd64c738a3eec31300a5ab.zip
[releases]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases
[pr5]: https://github.com/mohakchakraborty2004/bloodroid-studio/pull/5
[pr6]: https://github.com/mohakchakraborty2004/bloodroid-studio/pull/6
[pr7]: https://github.com/mohakchakraborty2004/bloodroid-studio/pull/7
