# Maven Central JARs in direct builds

In a generated single-app project, append one block to `app/build.gradle`. Keep the generated settings and the rest of the script unchanged.

```groovy
dependencies {
    implementation "org.hamcrest:hamcrest-library:1.3"
}
```

Build the trusted project. The first build fetches Hamcrest Library, Hamcrest Core and their POMs from Maven Central. Both JARs go on the compiler classpath and into the dexer. Subsequent builds can use the verified cache offline. The following declaration uses both libraries.

```java
org.hamcrest.Matcher<String> matcher = org.hamcrest.Matchers.containsString("ready");
```

## Supported dependencies

- Each declaration uses `implementation` with one literal `group:artifact:version`. Single or double quotes, parentheses, line comments, newlines and semicolons work. Versions must start with a digit. Coordinates use ASCII letters, digits, underscores, hyphens and dotted segments.
- The resolver reads Maven 4.0.0 POMs. It follows literal compile-time JAR dependencies in declaration order, skips test, provided and optional dependencies, and deduplicates identical coordinates. Parent POMs can supply group and version. A parent with additional compile dependencies requires Gradle.
- Direct builds support JARs containing classes and ordinary packaging metadata. They cannot merge arbitrary resources. Service providers, native libraries, alternate class versions and manifest classpaths require Gradle.
- Unsupported inputs include version conflicts, dynamic selectors, snapshots, interpolation, classifiers, AARs, exclusions, runtime-only dependencies, imported BOMs, dependency management affecting compile dependencies, Gradle module variants, custom repositories and executable dependency logic. The helper returns a reason and an empty classpath. The trusted builder can then use its existing Gradle path. If Gradle is unavailable, the build fails.
- Bounds are 32 distinct JAR coordinates, four parent levels per artifact, scripts below 64 KiB, POMs below 512 KiB and JARs up to 16 MiB each. The resolver budgets one minute for network requests. Larger or more complex graphs should use Gradle.

## Integrity and offline operation

The resolver runs only as part of a trusted build. It never evaluates Gradle or POM code. It uses system curl with a fixed HTTPS origin at `repo.maven.apache.org/maven2/`, no redirects and no curl configuration file. It checks Central's SHA-256 sidecar. When that sidecar returns HTTP 404, it checks the legacy SHA-1 sidecar instead. Both come from the same HTTPS repository. These checks detect damaged downloads and do not authenticate the publisher independently.

Files live in `$BS_DATA/maven-v1`. Each POM and JAR gets a local SHA-256 pin before publication. Every resolution verifies those pins and reconstructs the graph from the current declarations. A dependency change therefore changes the set of verified inputs to the builder. The cache assumes the same trusted local account as Studio.

Set `BS_DEPS_OFFLINE=1` to prevent the resolver from making network requests. This setting applies only to the direct resolver. Gradle has its own networking and cache policy. A missing file, bad checksum or unsafe cache path produces an explicit failure. To repair a corrupted file, close Studio, remove the affected cached JAR or POM, keep its `.sha256` pin and rebuild online. Investigate a persistent pin mismatch before trusting replacement content.

## Local JARs

To use only local libraries, append this exact line to the generated `app/build.gradle`.

```groovy
dependencies { implementation fileTree(dir: 'libs', include: ['*.jar']) }
```

Place up to 32 regular JAR files directly under `app/libs`. The builder calls `build/deps local`, which sorts the paths and applies the same class-only checks without contacting Central. Missing or empty directories give an empty classpath. Symlinks, nested directories, other files and mixed local and Maven declarations require Gradle. The project owner supplies and trusts local files. The builder includes their contents in its cache key.

## Developer checks

The internal command reads `{}` from stdin, the absolute project root from `BS_PROJECT` and the private Studio data directory from `BS_DATA`. It writes a single JSON object containing `ok`, `jars` and `log`. Only the trusted builder invokes it. It has no renderer operation.

```sh
perf/native.sh "$BLOOD_ROOT" native/deps.blood build/deps
printf '{}\n' | BS_PROJECT="$PWD/example" BS_DATA="$HOME/.local/share/bloodroid-studio" build/deps resolve
node --test tests/deps.test.cjs
BS_DEPS_NETWORK=1 BS_DEPS_APK=1 node --test tests/deps.test.cjs
```

The default tests use local fixtures and the JDK `jar` tool. The network check downloads real artifacts and compiles and runs Java. The APK check additionally requires the compiled builder, Android platform and build tools. It builds a generated app online and again offline after a source change, and checks both libraries in the resulting dex.
