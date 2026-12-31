# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**বাংলা** · [English][en] · **[সব 21টি ভাষা][languages]**

Bloodroid Studio হলো Android অ্যাপ তৈরির একটি ডেস্কটপ IDE। এর Electron ইন্টারফেস স্যান্ডবক্সে চলে এবং Blood ভাষায় লেখা নেটিভ ব্যাকএন্ডের সঙ্গে সংযোগ স্থাপন করে।

Android SDK ছাড়াও অফলাইনে Java, Kotlin ও XML ফাইল সম্পাদনা করুন, সেভ না করা পরিবর্তনের মধ্যেও খুঁজুন, ত্রুটি ও সতর্কবার্তা পরীক্ষা করুন এবং লেআউটের প্রিভিউ দেখুন।

## 0.2.0 ডাউনলোড করুন

| প্ল্যাটফর্ম | ডাউনলোড | ইনস্টলেশন |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | ফাইলটি [App Center][install] দিয়ে খুলুন। প্রাথমিক Java প্রোজেক্টটি অফলাইনে বিল্ড করার জন্য প্রয়োজনীয় টুলগুলো Ubuntu ইনস্টল করে দেয়। |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | আর্কাইভ থেকে ফাইলগুলো বের করে **Bloodroid Studio.app** টেনে Applications ফোল্ডারে রাখুন। |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | আর্কাইভ থেকে ফাইলগুলো বের করে **Bloodroid Studio.app** টেনে Applications ফোল্ডারে রাখুন। |
| Windows · x64 · পোর্টেবল | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | পুরো আর্কাইভটি `C:\Bloodroid`-এর মতো ছোট কোনো স্থানীয় পাথে এক্সট্র্যাক্ট করুন যেখানে শুধু ASCII অক্ষর রয়েছে। প্রোজেক্টের পাথেও শুধু ASCII অক্ষর ব্যবহার করুন। `Bloodroid Studio.exe` চালু করুন। |

[SHA256SUMS][checksums] · [সোর্স কোড (ZIP)][source]

পাবলিক প্রিভিউ 0.2.0 আপডেট করতে [GitHub Releases][releases] থেকে নিজে নতুন সংস্করণ ডাউনলোড করে ইনস্টল করুন। এতে [BloodForge-এর বিল্ড ধাপের পুনর্ব্যবহার (#5)][pr5], [ডিভাইসের লাইভ স্ক্রিন মিররিং ও ডিপ্লয়মেন্টের উন্নতি (#6)][pr6] বা [এডিটরের স্মার্ট সহায়তা, প্রিভিউ, টার্মিনাল ও Git-এর উন্নতি (#7)][pr7] নেই। পরীক্ষায় উত্তীর্ণ হলে এবং কোড মার্জ হলে পরবর্তী রিলিজে এগুলো অন্তর্ভুক্ত করার পরিকল্পনা রয়েছে।

**প্রিভিউ সংস্করণ।** [macOS অ্যাপগুলোতে][mac] অ্যাড হক স্বাক্ষর রয়েছে। Apple এগুলো নোটারাইজ করেনি, তাই Gatekeeper এগুলো চালু হতে বাধা দিতে পারে। Windows বিল্ডটি স্বাক্ষরবিহীন এবং কেবল Wine-এ পরীক্ষা করা হয়েছে। শুধু বিশ্বস্ত বিল্ড খুলুন।

![Orbit-এর XML লেআউট সম্পাদনার সময় পাশেই দেখা যাচ্ছে লাইভ প্রিভিউ][workspace]

## কর্মক্ষমতার বেঞ্চমার্ক

একই Ubuntu 24.04 x64 ভার্চুয়াল মেশিনে আমরা পর্যায়ক্রমে Bloodroid Studio 0.2.0 ও Android Studio Rabbit 3 (2026.2.3 Patch 1) চালিয়েছি। দুটিতেই ব্যবহার করেছি Orbit নামে একটি ছোট Java অ্যাপ। আর্কাইভ থেকে ফাইলগুলো বের করার পর সেগুলোর মোট আকার একবার মেপেছি। বাকি প্রতিটি মান তিনবারের পরীক্ষার মধ্যক।

| পরিমাপ | Bloodroid Studio | Android Studio | Android Studio-এর তুলনায় পরিবর্তন |
| --- | ---: | ---: | ---: |
| Java এডিটর প্রস্তুত হতে সময় (ওয়ার্ম স্টার্ট) | 251.59 ms | 5,263.68 ms | −95.22% |
| Java এডিটর প্রস্তুত হতে সময় (কোল্ড স্টার্ট) | 304.60 ms | 6,802.78 ms | −95.52% |
| নিষ্ক্রিয় অবস্থায় মেমরির ব্যবহার (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| কার্সর সরানোর সময় CPU ব্যবহার (একটি কোরের %) | 5.416% | 64.577% | −91.61% |
| আর্কাইভ খোলার পর শুধু IDE-র আকার | 279.49 MB | 3,748.08 MB | −92.54% |
| Gradle ক্লিন বিল্ড | 1,018.43 ms | 1,018.78 ms | −0.03% |

প্রতিবার কোল্ড স্টার্টের আগে IDE-র প্রোফাইল বা ক্যাশ রিসেট করা হয়েছে, তবে অপারেটিং সিস্টেমের ক্যাশ অক্ষুণ্ণ রাখা হয়েছে। ফাইলগুলো বের করার পর আকারের হিসাবে SDK, Gradle ও প্রোজেক্ট অন্তর্ভুক্ত নেই।

**দুই ক্ষেত্রেই Gradle দিয়ে বিল্ড করতে প্রায় সমান সময় লেগেছে।** প্রতিটি IDE খোলা রেখে তার বাইরে একই Gradle বিল্ড অফলাইনে চালিয়েছি। এতে Android Gradle Plugin ব্যবহার করা হয়নি। এই ফলাফল একটি ছোট প্রোজেক্টের। বড় অ্যাপের ক্ষেত্রে ফলাফল ভিন্ন হতে পারে।

[পরীক্ষার পদ্ধতি ও ফলাফল][perf] · [মূল ডেটা (JSON)][data] · [যাচাই ও সীমাবদ্ধতা][verification]

## আপনার প্রথম অ্যাপ চালান

1. খালি ফোল্ডারে Java বা Kotlin দিয়ে টাইমার অ্যাপ তৈরি করতে **New project** বেছে নিন। আগে থেকে থাকা ফোল্ডারে কাজ করতে **Open project** বেছে নিন।
2. **Manage tools** বা **Studio setup** খুলুন। **Java & XML** বা **Kotlin & XML** বেছে নিন। কোন কোন টুল ইনস্টল করা বাকি আছে দেখুন এবং SDK-র শর্তাবলি পড়ুন। ডিভাইসের সঙ্গে সংযোগের জন্য ADB ব্যবহার করা হয়। বিল্ড করতে [JDK ও Android SDK][setup]-ও প্রয়োজন।
3. `app/src/main/res/layout/activity_main.xml` ফাইলটি সম্পাদনা করুন। Android-এ লেআউট কেমন দেখাবে তার আনুমানিক ধারণা পাবেন [প্রিভিউতে][preview]। ডিভাইসে ফলাফল যাচাই করুন।
4. **Build** বেছে নিন। কোনো প্রোজেক্ট নিজে পর্যালোচনা করার পরেই সেটিকে বিশ্বাস করুন। বিল্ড স্ক্রিপ্ট আপনার অ্যাকাউন্টের অধিকার ব্যবহার করে কমান্ড চালাতে পারে। স্বাক্ষরিত ডিবাগ APK পাবেন `app/build/outputs/apk/debug/` ফোল্ডারে।
5. USB ডিবাগিং চালু করে বিশ্বস্ত কম্পিউটারকে সংযোগের অনুমতি দিন অথবা একটি ভার্চুয়াল ডিভাইস চালু করুন। যে ডিভাইসে অ্যাপটি চালাবেন সেটি নির্বাচন করে **Run** বেছে নিন। লগ দেখতে **Logcat** এবং Java কোডে ব্রেকপয়েন্ট বসাতে **Debug** ব্যবহার করুন।

[এডিটরের শর্টকাট][editor] · [USB সেটআপ][usb] · [ডিভাইস ও ডিবাগিং][devices]

## সমর্থিত প্রোজেক্ট

- **সরাসরি বিল্ড** করতে Studio [Blood বিল্ডার][build] ব্যবহার করে। এই পদ্ধতি Studio-তে তৈরি একটিমাত্র মডিউলের প্রোজেক্টের জন্য প্রযোজ্য, যেখানে স্ট্যান্ডার্ড স্ক্রিপ্ট রয়েছে। বিল্ডারটি স্থানীয় ক্লাস JAR ফাইল এবং [Maven Central-এর নির্বাচিত ডিপেন্ডেন্সি][deps] সমর্থন করে।
- প্রোজেক্টে র‍্যাপার থাকলে **Gradle** অগ্রাধিকার পায়। র‍্যাপার ছাড়া কাস্টম বিল্ডের জন্য **Gradle compatibility** ইনস্টল করুন। Studio `:app:assembleDebug` চালিয়ে স্ট্যান্ডার্ড ডিবাগ APK খোঁজে। অন্য মডিউল বা প্রোডাক্ট ফ্লেভার ব্যবহার করলে কিংবা আউটপুটের নাম বদলালে Gradle দিয়ে আলাদাভাবে বিল্ড করতে হতে পারে।

## Studio বিল্ড ও পরীক্ষা করুন

Linux x86-64-এ Git, Node.js 22.12+, npm, Clang ও LLVM 18, GNU coreutils, awk, একটি লিংকার এবং স্ট্যান্ডার্ড বিল্ড টুলগুলো ইনস্টল করুন। এমন গ্রাফিক্যাল ডেস্কটপ ব্যবহার করুন যাতে Electron লাইব্রেরি আছে এবং Chromium স্যান্ডবক্স সমর্থিত। বিল্ডের সময় [Blood টুলচেইনের নির্দিষ্ট সংস্করণ][blood] ডাউনলোড হয়। `BLOOD_ROOT` দিয়ে ওই সংস্করণের চেকআউটের পাথ দেওয়া থাকলে সেটিই ব্যবহার করা হয়।

```sh
npm ci
npm run build:native
npm start
```

Studio বন্ধ করে রিপোজিটরির মূল ডিরেক্টরি থেকে পরীক্ষাগুলো চালান।

```sh
npm test
npm run test:desktop
```

[পরীক্ষার পূর্বশর্ত][tests] · [ডেস্কটপ অ্যাপের স্থাপত্য ও প্যাকেজিং][desktop] · [নেটিভ রাউটার][router]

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
