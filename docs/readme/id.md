# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Bahasa Indonesia** · [English][en] · **[Semua 21 bahasa][languages]**

Bloodroid Studio adalah IDE desktop untuk pengembangan aplikasi Android. Antarmuka Electron berjalan di dalam sandbox dan terhubung ke backend native yang ditulis dalam bahasa Blood.

Tanpa Android SDK sekalipun, Anda dapat menyunting berkas Java, Kotlin, dan XML, menelusuri perubahan yang belum disimpan, memeriksa hasil diagnostik, dan melihat pratinjau tata letak secara luring.

## Unduh versi 0.2.0

| Platform | Unduhan | Cara memasang |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Buka paket di [App Center][install]. Ubuntu akan memasang alat yang diperlukan untuk melakukan build proyek contoh Java secara luring. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Ekstrak arsip, lalu seret **Bloodroid Studio.app** ke folder Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Ekstrak arsip, lalu seret **Bloodroid Studio.app** ke folder Applications. |
| Windows · x64 · Portabel | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Ekstrak seluruh isi arsip ke folder lokal dengan jalur pendek yang hanya berisi karakter ASCII, misalnya `C:\Bloodroid`. Jalur proyek juga harus menggunakan karakter ASCII saja. Jalankan `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [Kode sumber (ZIP)][source]

Perbarui versi pratinjau publik 0.2.0 secara manual melalui [GitHub Releases][releases]. Versi ini belum mencakup [penggunaan ulang tahap build BloodForge (#5)][pr5], [pencerminan layar perangkat secara langsung dan peningkatan deployment (#6)][pr6], atau [peningkatan fitur cerdas editor, pratinjau, terminal, dan Git (#7)][pr7]. Ketiganya direncanakan untuk rilis berikutnya jika lolos pengujian dan digabungkan.

**Versi pratinjau.** [Aplikasi macOS][mac] menggunakan tanda tangan ad hoc dan belum melalui proses notarisasi Apple. Gatekeeper mungkin memblokirnya. Versi Windows tidak ditandatangani dan baru diuji di Wine. Buka hanya versi yang Anda percayai.

![Penyuntingan tata letak XML Orbit dengan pratinjau langsung di sebelah kanan][workspace]

## Tolok ukur kinerja

Kami menjalankan Bloodroid Studio 0.2.0 dan Android Studio Rabbit 3 (2026.2.3 Patch 1) secara bergantian di mesin virtual Ubuntu 24.04 x64 yang sama. Di setiap IDE, kami membuka Orbit, sebuah aplikasi Java kecil. Setiap nilai merupakan median dari tiga kali pengujian, kecuali ukuran setelah ekstraksi yang hanya diukur sekali.

| Metrik | Bloodroid Studio | Android Studio | Selisih dari Android Studio |
| --- | ---: | ---: | ---: |
| Waktu hingga editor Java siap (warm start) | 251.59 ms | 5,263.68 ms | −95.22% |
| Waktu hingga editor Java siap (cold start) | 304.60 ms | 6,802.78 ms | −95.52% |
| Penggunaan memori saat tidak aktif (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| Penggunaan CPU saat kursor bergerak (% dari satu inti) | 5.416% | 64.577% | −91.61% |
| Ukuran setelah ekstraksi (hanya IDE) | 279.49 MB | 3,748.08 MB | −92.54% |
| Build bersih dengan Gradle | 1,018.43 ms | 1,018.78 ms | −0.03% |

Untuk pengujian cold start, kami menyetel ulang profil atau cache IDE dan mempertahankan cache sistem operasi. Ukuran setelah ekstraksi tidak mencakup SDK, Gradle, maupun proyek.

**Waktu build Gradle hampir sama.** Kami membuka satu IDE pada satu waktu, lalu menjalankan build luring yang sama dari luar IDE tanpa Android Gradle Plugin. Pengujian ini hanya mencakup satu proyek kecil. Hasilnya bisa berbeda untuk aplikasi yang lebih besar.

[Metode dan hasil][perf] · [Data mentah (JSON)][data] · [Verifikasi dan batasan][verification]

## Jalankan aplikasi pertama Anda

1. Pilih **New project** untuk membuat aplikasi pengatur waktu dengan Java atau Kotlin di folder kosong. Untuk bekerja di folder yang sudah ada, pilih **Open project**.
2. Buka **Manage tools** atau **Studio setup**. Pilih **Java & XML** atau **Kotlin & XML**, lalu periksa alat yang belum terpasang dan baca persyaratan SDK. ADB digunakan untuk menghubungkan perangkat. Proses build juga memerlukan [JDK dan Android SDK][setup].
3. Sunting `app/src/main/res/layout/activity_main.xml`. [Pratinjau][preview] hanya menunjukkan perkiraan tampilan di Android. Periksa hasilnya di perangkat.
4. Pilih **Build**. Percayai hanya proyek yang sudah Anda tinjau. Skrip build dapat menjalankan perintah dengan hak akses Anda. APK debug yang telah ditandatangani tersedia di `app/build/outputs/apk/debug/`.
5. Aktifkan debugging USB dan izinkan koneksi dari komputer tepercaya, atau jalankan perangkat virtual. Pilih perangkat tujuan, lalu pilih **Run**. Gunakan **Logcat** untuk melihat log atau **Debug** untuk menetapkan titik henti di kode Java.

[Pintasan editor][editor] · [Penyiapan USB][usb] · [Perangkat dan debugging][devices]

## Proyek yang didukung

- **Build langsung** menggunakan [alat build Blood][build] untuk proyek satu modul yang dibuat oleh Studio dan memakai skrip standar. Alat ini mendukung berkas JAR lokal yang berisi kelas serta [sebagian dependensi Maven Central][deps].
- Studio mengutamakan **Gradle** jika proyek menyertakan Gradle Wrapper. Untuk build khusus tanpa wrapper, pasang **Gradle compatibility**. Studio menjalankan `:app:assembleDebug` dan mencari APK debug di lokasi standar. Modul lain, varian produk (flavor), atau berkas keluaran yang namanya diubah mungkin memerlukan alur kerja Gradle tersendiri.

## Menjalankan build dan pengujian Studio

Di Linux x86-64, pasang Git, Node.js 22.12+, npm, Clang dan LLVM versi 18, GNU coreutils, awk, linker, serta alat build standar. Gunakan lingkungan desktop grafis yang dilengkapi pustaka Electron dan mendukung sandbox Chromium. Proses build akan mengambil [toolchain Blood dengan versi yang telah ditentukan][blood], kecuali jika `BLOOD_ROOT` sudah mengarah ke salinan lokal versi tersebut.

```sh
npm ci
npm run build:native
npm start
```

Setelah menutup Studio, jalankan pengujian dari direktori utama repositori.

```sh
npm test
npm run test:desktop
```

[Prasyarat pengujian][tests] · [Arsitektur dan pengemasan aplikasi desktop][desktop] · [Router native][router]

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
