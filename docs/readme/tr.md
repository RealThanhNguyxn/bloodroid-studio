# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Türkçe** · [English][en] · **[Tüm diller (21)][languages]**

Bloodroid Studio, Android uygulamaları geliştirmek için kullanılan bir masaüstü IDE’sidir. Korumalı alanda çalışan Electron arayüzü, Blood ile yazılmış yerel arka uçla iletişim kurar.

İnternet bağlantısı veya Android SDK olmadan da Java, Kotlin ve XML kodunu düzenleyebilir, kaydedilmemiş değişikliklerde arama yapabilir, tanılama iletilerini inceleyebilir ve ekran düzenlerini önizleyebilirsiniz.

## 0.2.0 sürümünü indirin

| Platform | İndirme | Kurulum |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Paketi [App Center][install] ile açın. Ubuntu, örnek Java projesini çevrimdışı derlemek için gereken araçları kurar. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Arşivi açın ve **Bloodroid Studio.app** dosyasını Applications klasörüne sürükleyin. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Arşivi açın ve **Bloodroid Studio.app** dosyasını Applications klasörüne sürükleyin. |
| Windows · x64 · Taşınabilir | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Arşivin tamamını `C:\Bloodroid` gibi kısa ve yalnızca ASCII karakterlerinden oluşan bir yerel yola çıkarın. Proje yollarında da yalnızca ASCII karakterleri kullanın. `Bloodroid Studio.exe` dosyasını çalıştırın. |

[SHA256SUMS][checksums] · [Kaynak kodu (ZIP)][source]

Herkese açık 0.2.0 önizlemesini [GitHub Releases][releases] üzerinden elle güncelleyin. Bu sürümde [BloodForge derleme aşamalarının yeniden kullanımı (#5)][pr5], [canlı cihaz ekranı yansıtma ve dağıtım iyileştirmeleri (#6)][pr6] ve [akıllı editör desteği, önizleme, terminal ve Git iyileştirmeleri (#7)][pr7] yer almıyor. Bu değişiklikler testleri geçip ana dala birleştirilirse bir sonraki sürüme dahil edilecek.

**Önizleme sürümleri.** [macOS uygulamaları][mac] ad hoc yöntemiyle imzalanmıştır ve Apple tarafından noter onayı verilmemiştir. Gatekeeper bu uygulamaların açılmasını engelleyebilir. Windows sürümü imzasızdır ve yalnızca Wine altında test edilmiştir. Yalnızca güvendiğiniz sürümleri çalıştırın.

![Orbit’in ekran düzenine ait XML kodu ve hemen yanında değişikliklerin canlı önizlemesi][workspace]

## Performans ölçümleri

Küçük bir Java uygulaması olan Orbit’i aynı Ubuntu 24.04 x64 sanal makinesinde sırasıyla Bloodroid Studio 0.2.0 ve Android Studio Rabbit 3 (2026.2.3 Patch 1) ile açtık. İki IDE’yi ayrı ayrı çalıştırdık. Arşivden çıkarılan dosyaların boyutunu bir kez ölçtük. Diğer değerler üç ölçümün ortancasıdır.

| Ölçüt | Bloodroid Studio | Android Studio | Android Studio’ya göre fark |
| --- | ---: | ---: | ---: |
| Java düzenleyicisinin hazır olma süresi, sıcak başlatma | 251.59 ms | 5,263.68 ms | −95.22% |
| Java düzenleyicisinin hazır olma süresi, soğuk başlatma | 304.60 ms | 6,802.78 ms | −95.52% |
| Boştayken bellek kullanımı (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| İmleç hareket ederken CPU kullanımı (tek çekirdeğin yüzdesi) | 5.416% | 64.577% | −91.61% |
| Arşivden çıkarılan IDE’nin tek başına boyutu | 279.49 MB | 3,748.08 MB | −92.54% |
| Gradle ile sıfırdan derleme | 1,018.43 ms | 1,018.78 ms | −0.03% |

Soğuk başlatmalarda IDE profilini sıfırladık veya IDE önbelleğini temizledik. İşletim sisteminin önbellekleri sıcak kaldı. Boyuta SDK, Gradle ve proje dâhil değildir.

**Gradle ile derleme süreleri neredeyse aynıydı.** Her iki durumda da IDE açıkken aynı derlemeyi IDE dışında, çevrimdışı olarak ve Android Gradle Plugin kullanmadan gerçekleştirdik. Sonuçlar tek bir küçük projeye aittir ve daha büyük uygulamalarda farklılık gösterebilir.

[Yöntem ve sonuçlar][perf] · [Ham veriler (JSON)][data] · [Doğrulama ve sınırlamalar][verification]

## İlk uygulamanızı çalıştırın

1. Boş bir klasörde Java veya Kotlin ile bir zamanlayıcı uygulaması oluşturmak için **New project** seçeneğini kullanın. Mevcut bir klasörde çalışmak için **Open project** seçeneğini kullanın.
2. **Manage tools** veya **Studio setup** bölümünü açın. **Java & XML** ya da **Kotlin & XML** seçeneğini belirleyip eksik araçları ve SDK kullanım koşullarını inceleyin. ADB, cihazlara bağlanmak için kullanılır. Derleme için ayrıca [JDK ve Android SDK][setup] gerekir.
3. `app/src/main/res/layout/activity_main.xml` dosyasını düzenleyin. [Önizleme][preview], arayüzün Android’de nasıl görüneceği hakkında yaklaşık bir fikir verir. Sonucu bir cihazda kontrol edin.
4. **Build** düğmesine tıklayın. Yalnızca incelediğiniz projelere güvenin. Derleme betikleri sizin yetkilerinizle komut çalıştırabilir. Hata ayıklama için imzalanmış APK dosyasını `app/build/outputs/apk/debug/` klasöründe bulabilirsiniz.
5. USB üzerinden hata ayıklamayı etkinleştirip güvendiğiniz bir bilgisayara erişim izni verin veya bir sanal cihaz başlatın. Hedef cihazı seçip **Run** düğmesine tıklayın. Günlükleri görüntülemek için **Logcat**, Java kodunda kesme noktalarıyla çalışmak için **Debug** bölümünü kullanın.

[Düzenleyici kısayolları][editor] · [USB kurulumu][usb] · [Cihazlar ve hata ayıklama][devices]

## Desteklenen projeler

- **Doğrudan derleme** için Studio’nun oluşturduğu, standart betiklere sahip tek modüllü projelerde [Blood ile yazılmış derleme aracı][build] kullanılır. Bu araç, sınıf içeren yerel JAR dosyalarını ve [Maven Central’daki belirli bağımlılıkları][deps] destekler.
- **Gradle**, projede Gradle Wrapper varsa önceliklidir. Gradle Wrapper içermeyen özel derlemeler için **Gradle compatibility** bileşenini kurun. Studio, `:app:assembleDebug` görevini çalıştırır ve standart hata ayıklama APK’sını bekler. Farklı modüller, ürün çeşitleri (flavors) veya yeniden adlandırılmış çıktılar için ayrı bir Gradle iş akışı gerekebilir.

## Studio’yu derleme ve test etme

Linux x86-64 üzerinde Git, Node.js 22.12+, npm, Clang ve LLVM (sürüm 18), GNU coreutils, awk, bir bağlayıcı ve standart derleme araçlarını kurun. Electron kitaplıklarını içeren ve Chromium’un korumalı alanını destekleyen bir grafik masaüstü ortamı kullanın. Derleme sırasında [Blood araç zincirinin sabitlenmiş sürümü][blood] indirilir. `BLOOD_ROOT` bu sürümün yerel kopyasını gösteriyorsa indirme adımı atlanır.

```sh
npm ci
npm run build:native
npm start
```

Studio’yu kapattıktan sonra testleri deponun kök dizininden çalıştırın.

```sh
npm test
npm run test:desktop
```

[Testler için ön koşullar][tests] · [Masaüstü uygulamasının mimarisi ve paketlenmesi][desktop] · [Yerel yönlendirici][router]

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
