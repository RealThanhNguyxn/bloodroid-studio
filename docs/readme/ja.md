# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**日本語** · [English][en] · **[全 21 言語][languages]**

Bloodroid Studio は Android 開発用のデスクトップ IDE です。サンドボックス内で動作する Electron の UI が、Blood で書かれたネイティブバックエンドに接続します。

Android SDK がなくても、オフラインで Java、Kotlin、XML の編集、未保存の変更を含む検索、診断結果の確認、レイアウトのプレビューができます。

## 0.2.0 をダウンロード

| プラットフォーム | ダウンロード | インストール方法 |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | [App Center][install] でパッケージを開きます。Java のサンプルプロジェクトをオフラインでビルドするために必要なツールは Ubuntu がインストールします。 |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | 展開し、**Bloodroid Studio.app** を Applications フォルダにドラッグします。 |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | 展開し、**Bloodroid Studio.app** を Applications フォルダにドラッグします。 |
| Windows · x64 · ポータブル版 | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | `C:\Bloodroid` など、ASCII 文字だけで構成された短いローカルパスにアーカイブ全体を展開します。プロジェクトのパスにも ASCII 文字のみを使用してください。`Bloodroid Studio.exe` を起動します。 |

[SHA256SUMS][checksums] · [ソースコード (ZIP)][source]

公開プレビュー版 0.2.0 は [GitHub Releases][releases] から手動で更新してください。[BloodForge のビルド工程の再利用 (#5)][pr5]、[端末画面のリアルタイムミラーリングとデプロイの改善 (#6)][pr6]、[エディターの入力支援、プレビュー、ターミナル、Git の改善 (#7)][pr7]は含まれていません。いずれもテストとマージを条件に次回リリースでの提供を予定しています。

**プレビュー版の注意点**　[macOS 版][mac] はアドホック署名のみで、Apple の公証を受けていないため、Gatekeeper が起動をブロックする場合があります。Windows 版は署名されておらず、動作確認は Wine 上でのみ行っています。信頼できるビルドだけを開いてください。

![Orbit の XML レイアウトを編集中の画面。右側にライブプレビューが表示されている][workspace]

## ベンチマーク

同じ Ubuntu 24.04 x64 仮想マシン上で Bloodroid Studio 0.2.0 と Android Studio Rabbit 3 (2026.2.3 Patch 1) を順に起動し、それぞれで小規模な Java アプリ Orbit を開きました。展開後のサイズは 1 回だけ測定し、それ以外は 3 回の測定値の中央値を示しています。

| 測定項目 | Bloodroid Studio | Android Studio | Android Studio 比 |
| --- | ---: | ---: | ---: |
| Java エディタの起動時間（ウォームスタート） | 251.59 ms | 5,263.68 ms | −95.22% |
| Java エディタの起動時間（コールドスタート） | 304.60 ms | 6,802.78 ms | −95.52% |
| アイドル時のメモリ使用量（PSS） | 252.15 MiB | 1,967.23 MiB | −87.18% |
| カーソル移動時の CPU 使用率（1 コアに対する割合） | 5.416% | 64.577% | −91.61% |
| 展開後のサイズ（IDE のみ） | 279.49 MB | 3,748.08 MB | −92.54% |
| Gradle のクリーンビルド | 1,018.43 ms | 1,018.78 ms | −0.03% |

コールドスタートの測定では、OS のキャッシュを保持したまま、IDE のプロファイルまたはキャッシュをリセットしました。展開後のサイズに SDK、Gradle、プロジェクトは含まれません。

**Gradle のビルド時間はほぼ同じでした。** 各 IDE を個別に開いた状態で、Android Gradle プラグインを使わず、IDE の外部から同じオフラインビルドを実行しました。測定対象は小規模なプロジェクト 1 件のみで、大規模なアプリでは結果が異なる場合があります。

[測定方法と結果][perf] · [生データ (JSON)][data] · [検証結果と制約][verification]

## 最初のアプリを実行する

1. **New project** を選び、空のフォルダに Java または Kotlin でタイマーアプリを作成します。既存のフォルダで作業するには **Open project** を選びます。
2. **Manage tools** または **Studio setup** を開き、**Java & XML** または **Kotlin & XML** を選んで、不足しているツールと SDK の利用規約を確認します。デバイスの接続には ADB を使います。ビルドには [JDK と Android SDK][setup] も必要です。
3. `app/src/main/res/layout/activity_main.xml` を編集します。[プレビュー][preview]は Android の描画を近似したものです。実際の表示はデバイスで確認してください。
4. **Build** を選びます。内容を確認したプロジェクトだけを信頼してください。ビルドスクリプトはユーザーの権限でコマンドを実行できます。署名済みのデバッグ APK は `app/build/outputs/apk/debug/` に出力されます。
5. USB デバッグを有効にして信頼できるパソコンからの接続を許可するか、仮想デバイスを起動します。対象のデバイスを選んで **Run** をクリックします。ログの確認には **Logcat**、Java のブレークポイントの設定には **Debug** を使います。

[エディタのショートカット][editor] · [USB 接続の設定][usb] · [デバイスとデバッグ][devices]

## 対応するプロジェクト

- **直接ビルド**では、Studio が生成した標準スクリプトを使う単一モジュールのプロジェクトを [Blood ビルダー][build]でビルドします。ローカルのクラス JAR と [Maven Central の一部の依存ライブラリ][deps]に対応しています。
- プロジェクトに Gradle Wrapper がある場合は **Gradle** が優先されます。Wrapper なしでカスタムビルドを行うには、**Gradle compatibility** をインストールしてください。Studio は `:app:assembleDebug` を実行し、標準の出力先でデバッグ APK を探します。別のモジュールやプロダクトフレーバーを使う場合、または出力ファイル名を変更した場合は、別途 Gradle のビルド手順が必要になることがあります。

## Studio をビルドしてテストする

Linux x86-64 に Git、Node.js 22.12+、npm、Clang と LLVM のバージョン 18、GNU coreutils、awk、リンカー、標準のビルドツールをインストールします。Electron に必要なライブラリがあり、Chromium のサンドボックスに対応したデスクトップ環境を使用してください。ビルド時に[指定バージョンの Blood ツールチェーン][blood]を取得します。`BLOOD_ROOT` がそのバージョンをチェックアウトしたディレクトリを指している場合は、それを使用します。

```sh
npm ci
npm run build:native
npm start
```

Studio を終了し、リポジトリのルートでテストを実行します。

```sh
npm test
npm run test:desktop
```

[テストの前提条件][tests] · [デスクトップ版のアーキテクチャとパッケージ化][desktop] · [ネイティブルーター][router]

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
