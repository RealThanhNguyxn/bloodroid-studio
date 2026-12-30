// 0.1.2 resource navigation fixtures, rechecked through a real Studio session.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {test} = require('node:test')
const {session} = require('./session.cjs')

function indexTest(name, run) {
  test(name, t => {
    const s = session(t, true)
    const index = () => {
      s.call('refresh')
      return s.call('index')
    }
    run({...s, index})
  })
}

indexTest('resource navigation skips build output and handles nine-patches', ({index, write}) => {
  const layout = 'app/src/main/res/layout-land/home.xml'
  write(layout, '<Button\n    android:id="@+id/go"/>')
  write('app/src/main/res/drawable-xhdpi/icon.9.png', 'image')
  write('app/build/res/layout/generated.xml', '<View/>')
  const {symbols, diagnostics} = index()
  assert.deepEqual(diagnostics, [])
  assert.deepEqual(symbols.map(s => s.name), ['@drawable/icon', '@layout/home', '@id/go'])
  assert.deepEqual(symbols.at(-1), {path:layout, line:2, column:22, kind:'id', name:'@id/go'})
})

indexTest('named values ignore comments and report UTF-16 positions', ({index, write}) => {
  write('res/values-fr/copy.xml', `<resources>
<!-- <string name="ignored"/> -->
<string name="hello">😀</string><color name='sky'>#000</color>
<item name="header" type="id"/>
<string-array name="cities"><item>London</item></string-array>
<style name="Theme.Test"><item name="custom">42</item></style>
</resources>`)
  const {symbols} = index()
  assert.deepEqual(symbols.map(s => s.name),
    ['@string/hello','@color/sky','@id/header','@array/cities','@style/Theme.Test'])
  assert.equal(symbols[1].column, 46)
})

indexTest('link Java, Kotlin, manifest, XML and aliases across files', ({index, write}) => {
  write('Activity.java', `class Activity {
    int x = R.layout.home, y = R.id.go;
    int z = R.id.gone;
    String ignored = "R.string.fake"; // R.color.fake
    int ok = android.R.id.content;
}`)
  write('Screen.kt', `/* R.layout.fake */
val theme = R.style.Theme_App
val label = R . string . label
val msg = """R.id.fake"""
val oops = R.string.missing`)
  write('AndroidManifest.xml', '<application label="@string/label"/>')
  write('res/values/a.xml', `<resources>
<string name="label">hello</string>
<style name="Theme.App"/>
<color name="alias">@color/missing</color>
</resources>`)
  write('res/layout/home.xml', `<View id="@+id/go" label="@string/label"
    color="@android:color/black" text="@drawable/missing">
    <!-- @id/fake --><![CDATA[@string/fake]]>
</View>`)
  const {diagnostics} = index()
  assert.deepEqual(diagnostics.map(d => [d.path, d.line, d.message]), [
    ['Activity.java', 3, 'Unresolved resource @id/gone'],
    ['Screen.kt', 5, 'Unresolved resource @string/missing'],
    ['res/layout/home.xml', 2, 'Unresolved resource @drawable/missing'],
    ['res/values/a.xml', 4, 'Unresolved resource @color/missing'],
  ])
  assert.equal(diagnostics[0].column, 13)
})

indexTest('scope duplicates to resource configuration', ({index, write}) => {
  for (const folder of ['values','values-fr','values-night']) {
    write('res/' + folder + '/a.xml', '<resources><string name="app"/></resources>')
  }
  write('res/values/b.xml', '<resources><string name="app"/></resources>')
  for (const name of ['one','two']) write('res/layout/' + name + '.xml', '<View id="@+id/header"/>')
  assert.deepEqual(index().diagnostics, [
    {path:'res/values/b.xml', line:1, column:26, message:'Duplicate resource @string/app'}])
})

indexTest('repeated index, edits, deletions and relinking', ({index, write, call}) => {
  write('A.java', 'int v = R.string.title;')
  const file = 'res/values/a.xml'
  const value = write(file, '<resources><string name="title">T</string></resources>')
  const before = index()
  assert.deepEqual(before.diagnostics, [])
  assert.equal(before.symbols.length, 1)
  assert.deepEqual(index(), before)
  const {text, revision} = call('read', {path:file})
  call('save', {path:file, revision, text:text.replace('>T<','>Title<')})
  assert.deepEqual(index().diagnostics, [])
  fs.unlinkSync(value)
  assert.equal(index().diagnostics[0].path, 'A.java')
  write(file, '<resources><string name="title"/></resources>')
  assert.deepEqual(index().diagnostics, [])
})

indexTest('invalid sources and project switches', ({index, write, project, dir, call}) => {
  write('Broken.java', Buffer.from([47,47,255]))
  write('Broken.kt', 'R.id.fake\0')
  write('Big.java', 'x'.repeat(512*1024+1))
  write('res/raw/test.xml', Buffer.from([0,255]))
  const good = write('res/layout/page.xml', '<View/>')
  fs.symlinkSync(good, path.join(project, 'link.xml'))
  const result = index()
  assert.deepEqual(result.diagnostics.map(d => d.path), ['Big.java','Broken.java','Broken.kt'])
  assert.deepEqual(result.symbols.map(s => s.name), ['@layout/page','@raw/test'])
  const other = path.join(dir,'Other')
  fs.mkdirSync(other)
  call('open', {root:other})
  assert.deepEqual(index(), {symbols:[], diagnostics:[]})
  call('open', {root:project})
  assert.deepEqual(index(), result)
})

indexTest('malformed resources keep valid neighbors', ({index, write}) => {
  write('res/values/names.xml', `<resources>
    <string>missing</string>
    <color name="bad name">#123</color>
    <string name="ok">Hi</string>
</resources>`)
  write('res/layout/Bad-name.xml', '<View text="@string/"/>')
  write('App.kt', 'val msg = R.string.\n')
  write('App.java', 'int x = R.string.;')
  const {symbols, diagnostics} = index()
  assert.deepEqual(symbols.map(s => s.name), ['@string/ok'])
  for (const [file,line,column,message] of [
    ['App.java',1,9,'Incomplete R reference'], ['App.kt',1,11,'Incomplete R reference'],
    ['res/values/names.xml',2,6,'Missing resource name'],
    ['res/values/names.xml',3,18,'Invalid resource name'],
    ['res/layout/Bad-name.xml',1,13,'Incomplete resource reference'],
  ]) {
    assert.ok(diagnostics.some(d => d.path === file && d.line === line &&
      d.column === column && d.message === message), JSON.stringify(diagnostics))
  }
  assert.ok(diagnostics.some(d => d.message.includes('filename')))
})

indexTest('recover after malformed XML and reject DTDs', ({index, write}) => {
  write('res/layout/broken.xml', '<View>\n  😀</Other>')
  write('res/values/dtd.xml', '<!DOCTYPE resources><resources/>')
  const {symbols, diagnostics} = index()
  assert.deepEqual(symbols.map(s => s.name), ['@layout/broken'])
  assert.equal(diagnostics.length, 2)
  assert.deepEqual([diagnostics[0].line, diagnostics[0].column], [2,7])
  assert.ok(diagnostics.every(d => d.message.includes('Invalid XML')))
})

indexTest('custom attributes, platform styleables and literal text', ({index, write}) => {
  write('res/values/attrs.xml', `<resources>
    <declare-styleable name="Widget">
        <attr name="android:text"/>
        <attr name="mode" format="enum"><enum name="wide" value="1"/></attr>
    </declare-styleable>
    <string name="literal">"@string/literal_text"</string>
</resources>`)
  write('res/layout/widget.xml', '<Widget mode="?attr/mode"/>')
  write('Widget.java', `int[] attrs = R.styleable.Widget;
int text = R.styleable.Widget_android_text, mode = R.styleable.Widget_mode;`)
  const {diagnostics, symbols} = index()
  assert.deepEqual(diagnostics, [])
  assert.deepEqual(new Set(symbols.map(s => s.name)), new Set(['@layout/widget', '@styleable/Widget',
    '@styleable/Widget_android_text', '@styleable/Widget_mode', '@attr/mode', '@string/literal']))
})

indexTest('cross-batch scan resolves 1025 icons with one missing symbol', ({write, index}) => {
  for (let i = 0; i < 1025; i++) write('res/drawable/icon_' + i + '.png', '')
  write('App.java', 'import static com.example.R.drawable.*;\n' + Array.from({length:1026},
    (_,i) => `int d${i} = R.drawable.icon_${i};\n`).join(''))
  const {symbols, diagnostics} = index()
  assert.equal(symbols.length, 1025)
  assert.deepEqual(diagnostics.map(d => d.message), ['Unresolved resource @drawable/icon_1025'])
})
