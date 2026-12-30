const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {browserSuite} = require('./browser.cjs')

const fixture = name => fs.readFileSync(path.join(__dirname, 'preview', name + '.xml'), 'utf8')
const android = 'xmlns:android="http://schemas.android.com/apk/res/android"'
const match = 'android:layout_width="match_parent" android:layout_height="match_parent"'

browserSuite('preview', browserTest => {
  function preview(name, run) {
    browserTest(name, async page => {
      await page.evaluate(async () => {
        const {renderPreview} = await import('/preview.js')
        window.render = args => renderPreview(document.querySelector('main'), ...args)
      })
      const render = (...args) => page.evaluate(args => window.render(args), args)
      const $ = selector => page.locator(selector)
      const rect = selector => $(selector).evaluate(el =>
        [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight])
      await run({render, rect, $, page})
    })
  }

  preview('linear weight, frame gravity and ARGB resources', async ({render, rect, $}) => {
    await render(`<LinearLayout ${android} ${match} android:orientation="vertical"
        android:padding="@dimen/inset">
      <TextView android:text="@string/title" android:textColor="#8f00" android:layout_height="40dp" />
      <FrameLayout android:layout_height="0dp" android:layout_weight="1" android:layout_width="match_parent">
        <Button android:layout_gravity="center" android:layout_width="100dp"
          android:layout_height="48dp" android:text="OK" />
      </FrameLayout>
    </LinearLayout>`, {'@dimen/inset': '20dp', '@string/title': 'Preview'})
    const title = $('[data-view=TextView]')
    assert.equal(await title.textContent(), 'Preview')
    assert.equal(await title.evaluate(el => el.style.color), 'rgba(255, 0, 0, 0.533)')
    assert.deepEqual(await rect('[data-view=FrameLayout]'), [20, 60, 320, 640])
    assert.deepEqual(await rect('[data-view=Button]'), [110, 296, 100, 48])
  })

  preview('style inheritance, overrides and shape resources', async ({render, $}) => {
    await render(`<TextView ${android} style="@style/Title.Emphasis"
        android:textSize="24sp" android:background="@drawable/panel" />`, {
      '@style/Title': {'android:text': '@string/title', textSize: '12sp'},
      '@style/Title.Emphasis': {textColor: '@color/ink'},
      '@color/ink': '#123456', '@string/title': 'Reviewed',
      '@drawable/panel': `<shape ${android}><solid android:color="@color/panel"/>
        <corners android:radius="24dp"/><stroke android:color="#fff" android:width="2dp"/></shape>`,
      '@color/panel': '@color/lilac', '@color/lilac': '#F0EEFF',
    })
    const title = $('[data-view=TextView]')
    assert.equal(await title.textContent(), 'Reviewed')
    assert.deepEqual(await title.evaluate(({style:s}) =>
      [s.fontSize, s.color, s.backgroundColor, s.borderRadius, s.borderWidth]),
      ['24px', 'rgb(18, 52, 86)', 'rgb(240, 238, 255)', '24px', '2px'])
    assert.equal(await $('.bp-note').count(), 0)
  })

  preview('relative forward references', async ({render, rect}) => {
    await render(fixture('relative'))
    assert.deepEqual(await rect('[data-id=title]'), [110, 340, 140, 40])
    assert.deepEqual(await rect('[data-id=status]'), [186, 388, 64, 24])
    assert.deepEqual(await rect('[data-id=dot]'), [250, 388, 8, 8])
  })

  preview('bias, stretch and guideline', async ({render, rect, $}) => {
    await render(fixture('constraints'))
    assert.deepEqual(await rect('[data-id=title]'), [80, 20, 80, 40])
    assert.deepEqual(await rect('[data-id=detail]'), [80, 68, 248, 32])
    assert.deepEqual(await rect('[data-id=action]'), [180, 652, 100, 48])
    assert.equal(await $('.bp-note').count(), 0)
  })

  preview('cycles and missing anchors', async ({render, $}) => {
    await render(`<RelativeLayout ${android} ${match}>
      <View android:id="@+id/a" android:layout_below="@id/b" />
      <View android:id="@+id/b" android:layout_below="@id/a" android:layout_alignStart="@id/missing" />
    </RelativeLayout>`)
    const message = await $('.bp-note').textContent()
    assert.match(message, /Cyclic/)
    assert.match(message, /Missing target/)
  })

  preview('widget fixture', async ({render, $}) => {
    await render(fixture('widgets'))
    assert.equal(await $('.bp-mark.bp-on').count(), 3)
    assert.equal(await $('.bp-input').textContent(), 'Display name')
    assert.equal(await $('.bp-button').textContent(), 'Save changes')
    assert.deepEqual(await $('.bp-bar').evaluateAll(els =>
      els.map(el => getComputedStyle(el).getPropertyValue('--progress'))), ['75%', '40%'])
    assert.equal(await $('.bp-note, .bp-screen input, .bp-screen button').count(), 0)
  })

  preview('device fit and rotation across edits', async ({render, rect, $}) => {
    await $('main').evaluate(el => { el.style.cssText = 'display:grid;place-items:center;width:230px;height:400px' })
    await render(fixture('constraints'))
    const phone = $('.bp-phone')
    assert.ok((await phone.boundingBox()).width <= 230)
    assert.ok((await phone.boundingBox()).height <= 370)
    await $('.bp-size').selectOption({index:2})
    assert.deepEqual((await rect('.bp-screen')).slice(2), [412, 892])
    await $('.bp-rotate').click()
    assert.deepEqual((await rect('.bp-screen')).slice(2), [892, 412])
    assert.deepEqual(await rect('[data-id=action]'), [446, 344, 100, 48])
    assert.ok((await phone.boundingBox()).width <= 230)
    await render('<TextView text="Edited"/>')
    assert.deepEqual((await rect('.bp-screen')).slice(2), [892, 412])
    assert.equal(await phone.count(), 1)
  })

  preview('bad input and recovery', async ({render, $}) => {
    for (const [xml, message] of [['', /Open a layout/], ['<resources/>', /Open a layout/],
      [fixture('malformed'), /Invalid XML/], ['<!DOCTYPE x><x/>', /disabled/],
      ['<CustomView/>', /Unsupported/]]) {
      await render(xml)
      assert.match(await $('.bp-note').textContent(), message)
    }
    await render('<TextView text="Ready"/>')
    assert.equal(await $('.bp-note').count(), 0)
    assert.equal(await $('.bp-screen').textContent(), 'Ready')
  })

  preview('bounded input and resource cycles', async ({render, $}) => {
    for (const xml of ['<FrameLayout>' + '<View/>'.repeat(500) + '</FrameLayout>',
      '<FrameLayout>'.repeat(43) + '</FrameLayout>'.repeat(43), '<View/>' + ' '.repeat(256*1024)]) {
      await render(xml)
      assert.match(await $('.bp-note').textContent(), /preview/)
      assert.equal(await $('.bp-screen').count(), 0)
    }
    await render('<TextView style="@style/A" text="@string/a"/>', {
      '@style/A': {parent:'@style/B'}, '@style/B': {parent:'@style/A'},
      '@string/a': '@string/b', '@string/b': '@string/a',
    })
    assert.match(await $('.bp-note').textContent(), /cycle/)
  })

  preview('untrusted XML stays inert and offline', async ({render, $, page}) => {
    await render(fixture('untrusted'), {
      '@string/title': '<img src=x onerror=alert(1)>',
      '@color/untrusted': 'red; background: url(https://example.invalid/',
      '@drawable/button': '<!DOCTYPE x SYSTEM "https://example.invalid/"><x/>',
    })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    assert.equal(await $('main script, main img, main svg, main [onclick]').count(), 0)
    assert.match(await $('.bp-screen').textContent(), /<img src=x/)
    assert.ok(!await page.evaluate(() => window.compromised))
  })
})
