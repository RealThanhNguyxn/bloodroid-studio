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

## Using the preview

The size picker sets the **content area** to 320 × 568, 360 × 720 (default), 412 × 892 or 600 × 960 dp. Rotate switches orientation. Both choices persist per container across edits. The phone scales to fit the pane using Chromium CSS container units and length division. The status and navigation bars sit outside the content area. Each dp, sp or px equals one CSS pixel before scaling.

- Linear layouts use flex sizing, weights, gravity, margins and padding. Frame layouts and cards stack children using layout gravity.
- Relative layouts support parent alignment, centering, sibling edge alignment and above, below, start and end placement.
- Constraint layouts support parent and sibling side anchors, bias, opposing anchors with zero dimensions, and guidelines. Measurements are batched per axis and nesting level.
- Text, buttons, inputs, selection controls, toolbars, progress indicators and sliders are static. Scroll containers can scroll. Lists show sample rows. Images use local shapes or placeholders.

This is a visual approximation. Check actual device behavior for font metrics, themes, RTL, nested wrap-content sizing, complex constraints such as chains or baselines, and runtime data. Custom views and includes show placeholders. Missing references, cycles, invalid XML and unsupported views produce feedback inside the pane. The module shows up to four distinct notes per render.

## Safety and limits

The renderer parses detached XML and builds fresh elements using text nodes and validated style values. It never imports project nodes, fetches assets, runs callbacks from XML or evaluates data binding expressions. DTDs, entity declarations and XML stylesheets are rejected. CSS is scoped under `.br-preview`. The host must permit inline styles.

The layout and cumulative parsed drawable XML each have a 262,144 UTF-16 code unit limit. The renderer allows 500 views, up to 40 nested levels below the root, and 12 style or resource reference steps. Resolved scalar resources are truncated at 8,192 code units.

## Browser tests

Run this command from the repository root with Node.js, `playwright-core` and its matching Chromium installed.

```sh
node --test tests/preview.test.cjs
```

The test harness intercepts browser requests and serves the module from disk without a running server. It checks measured layout geometry, resource precedence, controls, malformed XML recovery and inert markup using fixtures in `tests/preview/`. The suite skips if `playwright-core` is unavailable. To use an existing copy, set `PLAYWRIGHT_CORE` to its absolute module path. The app has no dependency on Playwright.
