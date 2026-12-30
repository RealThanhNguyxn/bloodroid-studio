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
| Ctrl+S | Request save |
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

## Browser tests and performance

Run `python3 -B tests/test_editor.py -v` with Python Playwright and its Chromium browser installed. The tests serve the module through an in-memory Playwright route. No host or SDK is required. To run only the benchmark, use `python3 -B tests/test_editor.py EditorTest.test_large_document_latency`.

An example run on Linux with headless Chromium 161.0.8219.4 used a 620 × 420 px editor, 100,000 Java source lines plus a trailing newline, 5,400,000 ASCII bytes and 100,000 precomputed tokens. The editor mounted 117 rows around line 50,000.

| Operation | Elapsed |
| --- | ---: |
| Load text and index line starts | 7.4 ms |
| Apply prepared tokens | 1.4 ms |
| Jump to line 50,000 | 5.7 ms |
| Single-character insertion, median of 40 | 6.1 ms |
| Single-character insertion, 95th percentile | 10.7 ms |

The benchmark times synchronous editor operations through a forced layout with `performance.now()`. It schedules each insertion on a separate animation frame. Results vary by machine and exclude IPC, token generation, file I/O, paint and display latency. Tests check the edited document and bound the mounted row count without enforcing a hardware-specific time limit.

The editor uses a native unwrapped textarea with a synchronized highlight layer and gutter. Buffering 48 lines on either side limits DOM work. The full text stays in memory, and edits rebuild the line-start index. History retains up to 300 changes, so repeated whole-file replacements can consume more memory. Very long individual lines still require native layout across their full width.
