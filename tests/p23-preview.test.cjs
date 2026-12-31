const assert = require('node:assert/strict')
const {browserSuite} = require('./browser.cjs')

browserSuite('layout resources', browserTest => {
  browserTest('included roots, merge, scoped theme and design sample', async page => {
    await page.evaluate(async () => {
      const {renderPreview} = await import('/preview.js')
      renderPreview(document.querySelector('main'), `
        <LinearLayout xmlns:tools="urn:tools" orientation="vertical" layout_width="match_parent">
          <include layout="@layout/header" id="@+id/title" layout_width="match_parent" layout_height="60dp"/>
          <include layout="@layout/buttons"/>
          <TextView text="@{binding.value}" tools:text="Sample"/>
        </LinearLayout>`, {
        '@layout/header': '<TextView theme="@style/Page" textAppearance="@style/Title" text="@string/name"/>',
        '@layout/buttons': '<merge><Button text="Add"/><Button text="Delete"/></merge>',
        '@string/name': 'Things', '@style/Title': {textColor: '?attr/colorPrimary', textSize: '21sp'},
        '@style/Page': {colorPrimary: '#567abc'}
      })
    })
    assert.equal(await page.locator('.bp-note').count(), 0)
    assert.deepEqual(await page.locator('[data-id=title]').evaluate(el =>
      [el.offsetWidth, el.offsetHeight, el.style.color, el.style.fontSize]), [360,60,'rgb(86, 122, 188)','21px'])
    assert.deepEqual(await page.locator('[data-view=LinearLayout] > div').allTextContents(),
      ['Things','Add','Delete','Sample'])
  })

  browserTest('constraint percent and ratio follow the viewport', async page => {
    await page.evaluate(async () => {
      const {renderPreview} = await import('/preview.js')
      renderPreview(document.querySelector('main'), `
        <ConstraintLayout layout_width="match_parent" layout_height="match_parent">
          <View id="@+id/photo" layout_width="0dp" layout_height="0dp"
            layout_constraintWidth_percent="0.8" layout_constraintDimensionRatio="H,16:9"
            layout_constraintStart_toStartOf="parent" layout_constraintEnd_toEndOf="parent"
            layout_constraintTop_toTopOf="parent"/>
          <View id="@+id/icon" layout_height="20dp" layout_width="0dp"
            layout_constraintDimensionRatio="2" layout_constraintTop_toBottomOf="@id/photo"/>
        </ConstraintLayout>`)
    })
    const boxes = () => page.locator('[data-id]').evaluateAll(els =>
      els.map(el => [el.offsetLeft,el.offsetTop,el.offsetWidth,el.offsetHeight]))
    assert.deepEqual(await boxes(), [[36,0,288,162],[0,162,40,20]])
    await page.locator('.bp-rotate').click()
    assert.deepEqual(await boxes(), [[72,0,576,324],[0,324,40,20]])
  })

  browserTest('missing, malformed and recursive includes leave usable siblings', async page => {
    await page.evaluate(async () => {
      const {renderPreview} = await import('/preview.js')
      renderPreview(document.querySelector('main'), `<LinearLayout>
        <include layout="@layout/missing"/><include layout="@layout/header"/>
        <include layout="@layout/loop"/><TextView text="Survives"/></LinearLayout>`, {
        '@layout/header': '<!DOCTYPE x><View/>',
        '@layout/loop': '<merge><include layout="@layout/loop"/></merge>'
      })
    })
    const note = await page.locator('.bp-note').textContent()
    assert.match(note, /Missing layout/)
    assert.match(note, /disabled/)
    assert.match(note, /Recursive layout/)
    assert.equal(await page.locator('[data-view=TextView]').textContent(), 'Survives')
  })
})
