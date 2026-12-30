# Android resource navigation and lint

Run `./build.sh` in the integrated Studio checkout. To build this component
alone with the same upstream Blood checkout, use the following commands
from the repository root.

```sh
BLOOD_ROOT=/path/to/blood ./build_index.sh
python3 -m unittest discover -s tests -p test_android_index.py -v
wc -c build/android_index
```

The pinned bootstrap is for Linux x86-64. Studio ships the executable at
`build/android_index`. Indexing needs Python 3's standard library and the
executable. It runs locally without invoking Gradle, adb, or project code.

## Host interface

Call `android_index.analyze_project(root: Path)` from a background host
thread on project open, refresh and save. Results describe saved files.
Both lists use project-relative paths with forward slashes and 1-based lines
and UTF-16 columns. A declaration points at its name. A file resource
points at line 1, column 1. Binary resources participate in resolution,
so check that the editor can open the path before navigating.

```json
{
  "symbols": [
    {"path":"res/values/strings.xml","line":2,"column":19,"name":"@string/title","kind":"string"}
  ],
  "diagnostics": [
    {"path":"Main.kt","line":5,"column":9,"message":"Unresolved resource @id/header"}
  ]
}
```

Blood scans resource filenames, named values, typed items, arrays, styles,
custom view attributes, generated styleable fields and `@+id` declarations.
It resolves local XML `@type/name` and `?attr/name` references and unqualified
Java and Kotlin `R.type.name` expressions. A native hash table indexes all
definitions before checking references. Duplicate checks use the containing
directory, so different resource configurations and source sets can coexist.
IDs may be reused across layouts. The scanner also reports incomplete
references and invalid resource names. Python checks XML well-formedness
with Expat while preserving partial navigation results.

The index treats the project as a single resource namespace. Gradle variants,
dependencies, generated resources and package-qualified names are outside
its scope. A dependency can supply a name the index reports as unresolved.
Kotlin string templates, import aliases and data binding expressions are
not evaluated. Use the Android build for authoritative validation.

## Incremental work

The host caches one project's file stamps, extracted records and result
in memory. It skips symlinks, hidden directories and common output trees.
Each request compares inode, change time, modification time and size.
Only changed text files are read. Binary and raw resources use filenames
alone. Files over 512 KiB, invalid UTF-8, embedded NULs and XML document
type declarations produce diagnostics. Scans are batched by source bytes
and file count. An unchanged request launches no native process. When
records change or a file disappears, Blood relinks compact records across
the project without rescanning the other sources.

## Local measurements

On Linux x86-64 with Blood `3ceccbd2`, the integrated LLVM 18 build was
55,936 bytes. The bootstrap release build was 203,728 bytes. Both passed
the same ten tests. Run `python3 perf/bench.py --index build/android_index`
in the integrated checkout to measure native scan and link requests.

Median wall times below cover nine calls per case, including Python,
filesystem traversal and process startup. The generated project contained
500 Java files, 500 layouts and one values file with 500 strings
(521,754 bytes, 1,500 symbols). The filesystem cache was warm. Cold means
clearing only the project index. The reference edit changed one Java lookup.
The values edit inserted a leading newline, shifting all 500 declarations.

| Build | Cold | Unchanged | Reference edit | Values edit |
| --- | ---: | ---: | ---: | ---: |
| Integrated | 75.47 ms | 3.73 ms | 11.78 ms | 20.69 ms |
| Bootstrap release | 246.98 ms | 3.67 ms | 41.55 ms | 83.76 ms |
