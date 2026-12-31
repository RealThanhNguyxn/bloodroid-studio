# Android layout preview

`web/preview.js` is a standalone browser ES module. Mount it in a visible element with a width and height. Call `renderPreview` again after editing XML or resources. Each call replaces the pane contents synchronously. For live typing, coalesce edits in the host and skip calls while the pane is hidden. Relative and constraint layouts measure the mounted DOM.

```js
import { renderPreview } from './preview.js'

renderPreview(document.querySelector('#preview'), `
  <LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
      android:layout_width="match_parent" android:layout_height="match_parent"
      android:orientation="vertical" android:padding="@dimen/gutter">
    <TextView style="@style/Title" android:text="@string/title"
        android:layout_width="wrap_content" android:layout_height="wrap_content"/>
  </LinearLayout>`, {
  '@string/title': 'Inbox',
  '@dimen/gutter': '20dp',
  '@color/ink': '#FF21243D',
  '@style/Base': { 'android:textColor': '@color/ink' },
  '@style/Title': { parent: 'Base', textSize: '24sp', textStyle: 'bold' }
})
```

The optional third argument is a plain object supplied by the host. Keys use Android reference syntax. Values can be strings, numbers, booleans or aliases. Styles accept direct properties or an `items` object, with optional `parent`. Dotted style names inherit from their prefix unless a parent is specified. Inline attributes override styles and `tools:` values take precedence for design-time samples. Colors use Android hex notation, including alpha-first ARGB. A drawable may be a color, an object such as `{color: '#21243D', radius: '24dp'}`, or local `<shape>` XML with solid fill, corners, stroke, oval or a two-color linear gradient.

## Compose from Kotlin

Open a Kotlin file containing a `@Preview`, a `setContent { … }` block or a `@Composable` function. The preview prioritizes these in that order. When there are several candidates, select the function above the phone. Changes use the current editor text, so saving or building the app is unnecessary. Try [the Orbit example](../tests/preview/Compose.kt).

The native Blood analysis worker imports `native/compose.blood`. It returns a static tree as `info.compose` in the existing Kotlin analysis response. Non-Compose input returns `null`. The shell passes the tree and local resource map to `renderComposePreview(container, info.compose, resources)`. No project code, Gradle task, Compose compiler or Android runtime participates in the preview.

- Column, Row, Box, Surface, Card, buttons, Text, text fields, Spacer, dividers, selection and progress controls use local browser layout. Static lazy list items can be previewed. Images use local shapes or placeholders.
- The reader recognizes literal strings, numbers, simple named and positional arguments, colors, dp/sp dimensions, basic alignment and arrangement, typography, and direct Android resource calls such as `stringResource(R.string.title)`. Same-file composable calls can pass literal values or use literal defaults.
- Common modifiers include fill, size, width, height, padding, background, alignment, alpha and weight. Padding, clipping and modifier order are approximations. Material colors and typography are estimates.
- Runtime state, control flow, arbitrary Kotlin expressions, animation, custom themes, callbacks, cross-file declarations, overload resolution and full Kotlin syntax are outside the reader's scope. Unresolved text uses an ellipsis. Unknown calls use placeholders. Incomplete blocks and oversized or recursive input display an explanation. Verify layout, behavior and appearance on a real device.

The reader bounds Kotlin input at 128 KiB, 16,384 tokens, 8,192 bytes per token, 96 delimiter levels and 32 entry points. It limits expansion to 24 nested calls, 400 calls total and a 128 KiB preview response. It skips callback arguments and never evaluates Kotlin strings as code.

## Using the preview

The size picker sets the **content area** to 320 × 568, 360 × 720 (default), 412 × 892 or 600 × 960 dp. Rotate switches orientation. Both choices persist per container across edits. The phone scales to fit the pane using Chromium CSS container units and length division. The status and navigation bars sit outside the content area. Each dp, sp or px equals one CSS pixel before scaling.

- Linear layouts use flex sizing, weights, gravity, margins and padding. Frame layouts and cards stack children using layout gravity.
- Relative layouts support parent alignment, centering, sibling edge alignment and above, below, start and end placement.
- Constraint layouts support parent and sibling side anchors, bias, opposing anchors with zero dimensions, guidelines, percentage dimensions and simple dimension ratios. Measurements are batched per axis and nesting level.
- Text, buttons, inputs, selection controls, toolbars, progress indicators and sliders are static. Scroll containers can scroll. Lists show sample rows. Images use local shapes or placeholders.

This is a visual approximation. Check actual device behavior for font metrics, themes, RTL, nested wrap-content sizing, complex constraints such as chains or baselines, and runtime data. Supply layout XML under keys such as `@layout/header` for local includes. Included merge roots contribute children directly to their parent. A scoped `android:theme` can resolve simple `?attr/name` references. Custom views and unresolved includes show placeholders. Missing references, cycles, invalid XML and unsupported views produce feedback inside the pane. The module shows up to four distinct notes per render.

## Safety and limits

The renderer parses detached XML and builds fresh elements using text nodes and validated style values. It never imports project nodes, fetches assets, runs callbacks from XML or evaluates data binding expressions. DTDs, entity declarations and XML stylesheets are rejected. CSS is scoped under `.br-preview`. The host must permit inline styles.

The layout, cumulative included XML and cumulative parsed drawable XML each have a 262,144 UTF-16 code unit limit. The renderer allows 500 views, up to 40 nested levels below the root, and 12 style or resource reference steps. Resolved scalar resources are truncated at 8,192 code units.

## Browser tests

Build the native analysis worker first using the standard project build. Run this command from the repository root with Node.js, `playwright-core` and its matching Chromium installed.

```sh
node --test tests/preview.test.cjs tests/p23-preview.test.cjs tests/p23-compose.test.cjs
```

The test harness intercepts browser requests and serves the module from disk without a running server. It checks measured layout geometry, resource precedence, controls, malformed XML recovery and inert markup using fixtures in `tests/preview/`. The browser cases skip if `playwright-core` is unavailable. To use an existing copy, set `PLAYWRIGHT_CORE` to its absolute module path. The app has no dependency on Playwright.
