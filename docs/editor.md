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
- While fresh analysis is pending, the editor retains unaffected visible tokens and clears obsolete diagnostics. The host owns file persistence and tab state. Restoring the original view object with matching text and path restores that tab’s undo history.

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
| Ctrl+T | Search project declarations and Android resources |
| Shift+F10 | Open the Code menu |
| F12 or Shift+F12 | Go to definition or find references |
| Shift+F6 | Preview a rename across Java and Kotlin files |
| Alt+Enter | Review quick fixes for the current line |
| Ctrl+Space | Complete project symbols, with local vocabulary as a fallback |
| Up / Down, Enter or Tab in completion | Choose and accept a suggestion |
| Escape | Dismiss completion or find |

The editor also accepts Command as a modifier. Java and Kotlin completions use project declarations and unsaved tabs. When no project suggestions match, manual completion uses local vocabulary. Ctrl+Shift+F searches project text.

## Reviewing changes

Open **Code** to navigate, rename a symbol or [check the active file with the compiler](diagnostics.md). Blood resolves common lexical scopes, imports and simple receivers. It cannot model the complete Java or Kotlin type system, generated sources or external library APIs. Ambiguous references, overloads and unsafe renames can be refused. Review every occurrence before applying a rename.

**Apply to tabs** rechecks file revisions and edits the open buffers together. Undo and redo require all affected tabs to stay open and unchanged. Save All checks all revisions before writing. Writes are atomic per file. If a later write fails, check the saved count and review the remaining dirty tabs.

Open **Git changes** in the project menu to review saved files in a local Git repository. Confirm trust for this dialog, then select a file to review and confirm staging or unstaging. Commits use the staged changes and require confirmation. No push or fetch is available. Linked worktrees, redirected metadata, filters and config includes are unsupported. The [local terminal](terminal.md) requires separate approval each time it starts.

## Native workspace

Electron sends workspace requests to the Blood router. The router pins a project key to each request and runs `build/workspace` with a single JSON object on stdin. The worker returns one JSON object, including an `error` field when a request fails.

- `open` takes an absolute folder path. `info` and `refresh` use the active project. All three return the canonical root, name, key, default projects directory and an ordered list of editable relative paths. The walk skips linked directories, hidden folders and build output. A project with more than 10,000 editable files opens at once with `"partial": true` and an empty list. Studio then shows its tree one folder at a time.
- `list` takes a project-relative `dir` (empty for the root) and an optional `offset`. It returns the folder's listed subfolders and editable file names in byte order, up to 2,000 entries, and `next` with the offset of the following page or null.
- `read` takes a relative path and returns text and its SHA-256 revision over the original bytes. The native editor API accepts UTF-8 source files up to 512 KiB and rejects NUL bytes. Studio retains the original CRLF convention on save.
- `save` takes a path, text and the last revision. Omit the revision only to create a new file. The worker opens directories without following links, checks the prior revision, stages the new data in the destination directory and atomically replaces the file. It uses the system SHA-256 tool with data on stdin. A stale revision leaves the local tab dirty so the user can copy edits before reloading.

## Tests and performance

Run `node tests/editor-desktop.cjs` from the repository root on a Linux desktop with Electron, Playwright Core, Git, a JDK and the native build. Set `PLAYWRIGHT_CORE` to an external module path if needed. Set `BS_SCREENSHOTS` to an existing directory to capture the six views. The walkthrough uses a disposable project and approves only the native terminal prompt for that directory.

| XML includes and resources | Static Compose preview |
| --- | --- |
| ![XML preview](images/editor/xml.png) | ![Compose preview](images/editor/compose.png) |
| **Review rename before applying** | **Java compiler diagnostics** |
| ![Rename review](images/editor/rename.png) | ![Compiler diagnostic](images/editor/compiler.png) |
| **Review local changes** | **Confirmed Bash session** |
| ![Git diff](images/editor/git.png) | ![Terminal](images/editor/terminal.png) |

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
