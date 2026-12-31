# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Português do Brasil** · [English][en] · **[Todos os 21 idiomas][languages]**

O Bloodroid Studio é um IDE de desktop para desenvolver aplicativos Android. A interface do Electron é executada em um ambiente isolado e se conecta a um backend nativo escrito em Blood.

Mesmo sem o SDK do Android, você pode editar Java, Kotlin e XML, pesquisar em alterações não salvas, consultar diagnósticos e pré-visualizar layouts, tudo offline.

## Baixar a versão 0.2.0

| Plataforma | Download | Instalação |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Abra o pacote no [App Center][install]. O Ubuntu instala as ferramentas para compilar o projeto de exemplo em Java offline. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Extraia o arquivo e arraste **Bloodroid Studio.app** para a pasta Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Extraia o arquivo e arraste **Bloodroid Studio.app** para a pasta Applications. |
| Windows · x64 · Portátil | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Extraia todo o conteúdo do arquivo em um caminho local curto que contenha apenas caracteres ASCII, como `C:\Bloodroid`. Os caminhos dos projetos também devem conter apenas caracteres ASCII. Execute `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [Código-fonte (ZIP)][source]

Atualize manualmente a prévia pública 0.2.0 pelo [GitHub Releases][releases]. Ela não inclui [a reutilização de etapas de compilação do BloodForge (#5)][pr5], [o espelhamento ao vivo da tela do dispositivo e melhorias na implantação (#6)][pr6] nem [melhorias na assistência inteligente do editor, nas prévias, no terminal e no Git (#7)][pr7]. Essas mudanças estão previstas para a próxima versão, dependendo dos testes e da integração.

**Versões preliminares.** Os [aplicativos para macOS][mac] têm assinatura ad hoc e não passaram pela notarização da Apple. O Gatekeeper pode bloqueá-los. A versão para Windows não é assinada e só foi testada no Wine. Abra apenas versões em que você confia.

![Edição do layout XML do Orbit ao lado da prévia em tempo real][workspace]

## Testes de desempenho

Executamos o Bloodroid Studio 0.2.0 e o Android Studio Rabbit 3 (2026.2.3 Patch 1), um de cada vez, na mesma máquina virtual com Ubuntu 24.04 x64. Usamos o Orbit, um pequeno aplicativo em Java. Os valores são as medianas de três execuções, exceto o tamanho após a extração, que medimos uma única vez.

| Métrica | Bloodroid Studio | Android Studio | Δ em relação ao Android Studio |
| --- | ---: | ---: | ---: |
| Inicialização a quente até o editor Java ficar pronto | 251.59 ms | 5,263.68 ms | −95.22% |
| Inicialização a frio até o editor Java ficar pronto | 304.60 ms | 6,802.78 ms | −95.52% |
| Memória em repouso (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| Uso de CPU ao mover o cursor (% de um núcleo) | 5.416% | 64.577% | −91.61% |
| Tamanho apenas do IDE após a extração | 279.49 MB | 3,748.08 MB | −92.54% |
| Compilação limpa com o Gradle | 1,018.43 ms | 1,018.78 ms | −0.03% |

Nas inicializações a frio, redefinimos o perfil ou o cache do IDE e preservamos o conteúdo dos caches do sistema operacional. O tamanho após a extração não inclui o SDK, o Gradle nem o projeto.

**Os tempos de compilação com o Gradle foram quase idênticos.** Com cada IDE aberto, executamos a mesma compilação externa, offline e sem o plug-in do Android para Gradle. Esses resultados se referem a um único projeto pequeno e podem variar em aplicativos maiores.

[Método e resultados][perf] · [Dados brutos (JSON)][data] · [Verificação e limitações][verification]

## Executar seu primeiro aplicativo

1. Selecione **New project** para criar um temporizador em Java ou Kotlin em uma pasta vazia ou **Open project** para trabalhar em uma pasta existente.
2. Abra **Manage tools** ou **Studio setup**. Selecione **Java & XML** ou **Kotlin & XML**, confira quais ferramentas faltam e leia os termos de uso do SDK. O ADB permite a conexão com os dispositivos. Para compilar, você também precisa de [um JDK e do SDK do Android][setup].
3. Edite `app/src/main/res/layout/activity_main.xml`. A [prévia][preview] mostra aproximadamente como o Android vai exibir o layout. Confira o resultado em um dispositivo.
4. Selecione **Build**. Só marque como confiáveis os projetos que você já revisou. Os scripts de compilação podem executar comandos com as suas permissões. O APK de depuração assinado fica em `app/build/outputs/apk/debug/`.
5. Ative a depuração USB e autorize um computador de confiança ou inicie um dispositivo virtual. Selecione o dispositivo de destino e clique em **Run**. Use **Logcat** para consultar os logs ou **Debug** para definir pontos de interrupção em Java.

[Atalhos do editor][editor] · [Configuração da conexão USB][usb] · [Dispositivos e depuração][devices]

## Projetos compatíveis

- As **compilações diretas** usam o [sistema de compilação do Blood][build] nos projetos gerados com um único módulo e scripts padrão. Ele aceita arquivos JAR locais com classes e [algumas dependências do Maven Central][deps].
- O **Gradle** tem prioridade quando o projeto inclui um wrapper. Para compilações personalizadas sem wrapper, instale **Gradle compatibility**. O Studio executa `:app:assembleDebug` e espera encontrar o APK de depuração padrão. Outros módulos, variantes de produto ou arquivos de saída renomeados podem exigir um fluxo de trabalho separado com o Gradle.

## Compilar e testar o Studio

No Linux x86-64, instale Git, Node.js 22.12+, npm, Clang e LLVM 18, GNU coreutils, awk, um vinculador e as ferramentas de compilação padrão. Use um ambiente gráfico com as bibliotecas do Electron e suporte ao sandbox do Chromium. A compilação baixa a [versão fixada da cadeia de ferramentas do Blood][blood], a menos que `BLOOD_ROOT` aponte para uma cópia local dessa revisão.

```sh
npm ci
npm run build:native
npm start
```

Depois de fechar o Studio, execute os testes na raiz do repositório.

```sh
npm test
npm run test:desktop
```

[Pré-requisitos para os testes][tests] · [Arquitetura e empacotamento do aplicativo de desktop][desktop] · [Roteador nativo][router]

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
