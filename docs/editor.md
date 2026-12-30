# Bloodroid editor

`web/editor.js` is a standalone browser ES module for Electron's Chromium renderer. It has no runtime dependencies, network requests, or build step. Give the container a height and allow it to shrink with `min-height: 0` inside a flex layout.

```js
import {createEditor} from './editor.js'

const editor = createEditor(document.querySelector('#editor'), {
    onChange(text) { scheduleAnalysis(text) },
    onSave() { saveCurrentFile(editor.getText()) },
    onCursor(line, column) { showPosition(line, column) }
})
editor.setText(source, 'MainActivity.java')
editor.setAnalysis({tokens, diagnostics})
editor.goTo(3, 1)
editor.focus()
```

The example uses host-provided callbacks and data. `setText` loads a new file, normalizes line endings to LF, resets history and analysis, and leaves `onChange` silent. `getText()` returns the complete buffer. Edits including undo and redo call `onChange` with that buffer.

`goTo(line, column = 1, endColumn = column)` focuses the editor and reveals the caret. Both columns are one-based and clamped to the requested line. The optional end column is exclusive. To select a single-line search hit, use `editor.goTo(hit.line, hit.column, hit.column + hit.length)`, with length in UTF-16 code units.

Save `tab.view = editor.getViewState()` before switching away. Restore with `editor.setText(tab.text, tab.filename, tab.view)` when the tab returns. The snapshot stores the selection anchor and head as UTF-16 offsets and both scroll positions in pixels. It excludes the document, history and analysis. Omitting the view starts the editor at the top of the file.

Use the text from `getText()` or `onChange` for Blood analysis. The textarea contains only a moving window of lines. The host should debounce native work and discard results for stale file versions before calling `setAnalysis`.

- Tokens are ordered, non-overlapping `{start, end, kind}` ranges in UTF-16 code units with a zero-based start and exclusive end. The mirror uses `tok-keyword`, `tok-type`, `tok-string`, `tok-comment`, `tok-number`, `tok-call`, `tok-attribute` and `tok-element` classes for Blood output.
- Diagnostics are `{line, column, message}`. Lines and UTF-16 columns start at one for diagnostics, `goTo` and `onCursor`. Hover over a marked gutter number for messages. Click a number to select the line.
- While fresh analysis is pending, the editor retains unaffected visible tokens and clears obsolete diagnostics. The host owns file persistence and tab state. Loading another file resets the editor's undo stack.

## Keyboard

| Keys | Action |
| --- | --- |
| Ctrl+S / Ctrl+Shift+S | Save the current file / save all modified tabs |
| Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y | Undo, redo |
| Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V | Select all, copy, cut, paste plain text across pages |
| Ctrl+Home / End, Page Up / Down | Navigate the document. Add Shift to extend selection |
| Tab / Shift+Tab | Insert spaces to the next four-column stop or indent / unindent selected lines |
| Enter | Copy indentation and add a level after an opening bracket or XML tag |
| Ctrl+F / Ctrl+H | Find / replace literal, case-sensitive text within the file |
| Enter / Shift+Enter in Find, F3 / Shift+F3 in code | Next / previous match with wraparound |
| Enter in Replace, or All | Replace one match or all matches in one undo step |
| Ctrl+Space | Complete using Android and Java, Kotlin or XML vocabulary plus nearby identifiers |
| Up / Down, Enter or Tab in completion | Choose and accept a suggestion |
| Escape | Dismiss completion or find |

The editor also accepts Command as a modifier. Completion scans at most 8,192 code units on either side of the caret and offers up to eight prefix matches. It does not resolve types or project symbols. Ctrl+Shift+F remains available to the shell for project search.

## Native workspace

Electron sends workspace requests to the Blood router. The router pins a project key to each request and runs `build/workspace` with a single JSON object on stdin. The worker returns one JSON object, including an `error` field when a request fails.

- `open` takes an absolute folder path. `info` and `refresh` use the active project. All three return the canonical root, name, key, default projects directory and an ordered list of editable relative paths. The walk skips linked directories, hidden folders and build output. Open a smaller folder if a project contains more than 10,000 editable files.
- `read` takes a relative path and returns text and its SHA-256 revision over the original bytes. The native editor API accepts UTF-8 source files up to 512 KiB and rejects NUL bytes. Studio retains the original CRLF convention on save.
- `save` takes a path, text and the last revision. Omit the revision only to create a new file. The worker opens directories without following links, checks the prior revision, stages the new data in the destination directory and atomically replaces the file. It uses the system SHA-256 tool with data on stdin. A stale revision leaves the local tab dirty so the user can copy edits before reloading.

## Tests and performance

After the native build, run `node --test tests/workspace.test.cjs tests/native-router.test.cjs` to exercise the workers and project switching. Set `BS_APP` to the integrated application directory to test another build.

Run `node --test tests/editor.test.cjs tests/workspace-ui.test.cjs` with Playwright Core and Chromium installed. Set `PLAYWRIGHT_CORE` to the module path if it is outside the Node search path. These tests use local browser routes and simulated IPC replies. To run only the editor benchmark, use `node --test --test-name-pattern="large document latency" tests/editor.test.cjs`. It loads synthetic text directly into the editor, bypassing the workspace file limit.

An example run on Linux with headless Chromium 161.0.8219.4 used a 620 × 420 px editor, 100,000 Java source lines plus a trailing newline, 5,400,000 ASCII bytes and 100,000 precomputed tokens. The editor mounted 117 rows around line 50,000.

| Operation | Elapsed |
| --- | ---: |
| Load text and index line starts | 10.2 ms |
| Apply prepared tokens | 1.3 ms |
| Jump to line 50,000 | 8.9 ms |
| Single-character insertion, median of 40 | 7.1 ms |
| Single-character insertion, 95th percentile | 11.0 ms |

The benchmark times synchronous editor operations through a forced layout with `performance.now()`. It schedules each insertion on a separate animation frame. Results vary by machine and exclude IPC, token generation, file I/O, paint and display latency. Tests check the edited document and bound the mounted row count without enforcing a hardware-specific time limit.

The editor uses a native unwrapped textarea with a synchronized highlight layer and gutter. Buffering 48 lines on either side limits DOM work. The full text stays in memory, and edits rebuild the line-start index. History retains up to 300 changes, so repeated whole-file replacements can consume more memory. Very long individual lines still require native layout across their full width.
