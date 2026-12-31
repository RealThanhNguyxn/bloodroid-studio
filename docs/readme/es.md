# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Español** · [English][en] · **[Los 21 idiomas][languages]**

Bloodroid Studio es un IDE de escritorio para desarrollar aplicaciones Android. La interfaz de Electron se ejecuta en un entorno aislado y se conecta a un backend nativo escrito en Blood.

Puedes editar Java, Kotlin y XML, buscar en los cambios sin guardar, consultar diagnósticos y previsualizar diseños sin conexión, incluso sin el SDK de Android.

## Descargar la versión 0.2.0

| Plataforma | Descarga | Instalación |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Abre el paquete en [App Center][install]. Ubuntu instala las herramientas para compilar sin conexión el proyecto de ejemplo en Java. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Descomprime el archivo y arrastra **Bloodroid Studio.app** a la carpeta Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Descomprime el archivo y arrastra **Bloodroid Studio.app** a la carpeta Applications. |
| Windows · x64 · Portable | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Descomprime todo el archivo en una ruta local corta que solo contenga caracteres ASCII, como `C:\Bloodroid`. Las rutas de los proyectos también deben contener solo caracteres ASCII. Ejecuta `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [Código fuente (ZIP)][source]

Actualiza manualmente la versión preliminar pública 0.2.0 desde [GitHub Releases][releases]. No incluye [la reutilización de etapas de compilación de BloodForge (#5)][pr5], [la duplicación de pantalla en vivo y las mejoras de despliegue (#6)][pr6] ni [las mejoras de asistencia inteligente del editor, vistas previas, terminal y Git (#7)][pr7]. Estos cambios están previstos para la próxima versión si superan las pruebas y se integran.

**Versiones preliminares.** Las [aplicaciones para macOS][mac] tienen una firma ad hoc y carecen de notarización de Apple. Gatekeeper podría bloquearlas. La versión para Windows no está firmada y solo se ha probado con Wine. Abre únicamente versiones de confianza.

![Edición del diseño XML de Orbit junto a su vista previa en tiempo real][workspace]

## Pruebas de rendimiento

Ejecutamos Bloodroid Studio 0.2.0 y Android Studio Rabbit 3 (2026.2.3 Patch 1) uno tras otro en la misma máquina virtual con Ubuntu 24.04 x64. Usamos Orbit, una pequeña aplicación en Java. Los valores son las medianas de tres pruebas, salvo el tamaño tras la descompresión, que medimos una sola vez.

| Métrica | Bloodroid Studio | Android Studio | Δ respecto a Android Studio |
| --- | ---: | ---: | ---: |
| Arranque en caliente hasta que el editor de Java está listo | 251.59 ms | 5,263.68 ms | −95.22% |
| Arranque en frío hasta que el editor de Java está listo | 304.60 ms | 6,802.78 ms | −95.52% |
| Memoria en reposo (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| Uso de CPU al mover el cursor (% de un núcleo) | 5.416% | 64.577% | −91.61% |
| Tamaño del IDE solo, una vez descomprimido | 279.49 MB | 3,748.08 MB | −92.54% |
| Compilación limpia con Gradle | 1,018.43 ms | 1,018.78 ms | −0.03% |

En los arranques en frío restablecimos el perfil o la caché del IDE y conservamos el contenido de las cachés del sistema operativo. El tamaño del IDE descomprimido no incluye el SDK, Gradle ni el proyecto.

**Los tiempos de compilación con Gradle fueron casi idénticos.** Con cada IDE abierto, ejecutamos la misma compilación externa sin conexión y sin el complemento de Android para Gradle. Estos resultados corresponden a un único proyecto pequeño y pueden variar en aplicaciones más grandes.

[Método y resultados][perf] · [Datos sin procesar (JSON)][data] · [Verificación y limitaciones][verification]

## Ejecutar tu primera aplicación

1. Elige **New project** para crear un temporizador en Java o Kotlin en una carpeta vacía, o **Open project** para trabajar en una carpeta existente.
2. Abre **Manage tools** o **Studio setup**. Selecciona **Java & XML** o **Kotlin & XML**, comprueba qué herramientas faltan y lee las condiciones de uso del SDK. ADB permite conectarse a los dispositivos. Para compilar también necesitas [un JDK y el SDK de Android][setup].
3. Edita `app/src/main/res/layout/activity_main.xml`. La [vista previa][preview] muestra una aproximación de cómo se verá el diseño en Android. Comprueba el resultado en un dispositivo.
4. Selecciona **Build**. Confía solo en proyectos que hayas revisado. Los scripts de compilación pueden ejecutar comandos con tus permisos. Encontrarás el APK de depuración firmado en `app/build/outputs/apk/debug/`.
5. Activa la depuración por USB y autoriza un equipo de confianza, o inicia un dispositivo virtual. Selecciona el dispositivo de destino y pulsa **Run**. Usa **Logcat** para consultar los registros o **Debug** para establecer puntos de interrupción en Java.

[Atajos de teclado del editor][editor] · [Configuración de la conexión USB][usb] · [Dispositivos y depuración][devices]

## Proyectos compatibles

- Las **compilaciones directas** usan el [sistema de compilación de Blood][build] para los proyectos generados con un solo módulo y scripts estándar. Admite archivos JAR locales que contienen clases y [algunas dependencias de Maven Central][deps].
- **Gradle** tiene prioridad si el proyecto incluye un wrapper. Para compilaciones personalizadas sin wrapper, instala **Gradle compatibility**. Studio ejecuta `:app:assembleDebug` y espera el APK de depuración estándar. Otros módulos, variantes de producto o archivos de salida con nombres distintos pueden requerir un flujo de trabajo de Gradle aparte.

## Compilar y probar Studio

En Linux x86-64, instala Git, Node.js 22.12+, npm, Clang y LLVM 18, GNU coreutils, awk, un enlazador y las herramientas de compilación habituales. Usa un entorno de escritorio gráfico con las bibliotecas de Electron y compatibilidad con el aislamiento de procesos de Chromium (sandbox). La compilación descarga la [versión fijada de la cadena de herramientas de Blood][blood], salvo que `BLOOD_ROOT` apunte a una copia local de esa revisión.

```sh
npm ci
npm run build:native
npm start
```

Tras cerrar Studio, ejecuta las pruebas desde la raíz del repositorio.

```sh
npm test
npm run test:desktop
```

[Requisitos para las pruebas][tests] · [Arquitectura y empaquetado de la aplicación de escritorio][desktop] · [Enrutador nativo][router]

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
