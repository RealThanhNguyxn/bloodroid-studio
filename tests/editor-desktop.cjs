// Run from the repository root after building the native workers.
// Only substitute the response to the native terminal confirmation.
const {_electron} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'studio-demo-'))
const root = dir+'/Orbit'
const screenshots = process.env.BS_SCREENSHOTS
process.on('exit',()=>fs.rmSync(dir,{force:true,recursive:true}))

const main='app/src/main/java/demo/MainActivity.kt',xml='app/src/main/res/layout/activity_main.xml'
function write(file,text) {
  const target = root+'/'+file
  fs.mkdirSync(path.dirname(target),{recursive:true})
  fs.writeFileSync(target,text)
}
const src=fs.readFileSync('tests/preview/Compose.kt','utf8')
write(main,src.replace('Focus clock','Pomodoro'))
write('app/src/main/res/values/strings.xml','<resources><string name="caption">Make time for your next idea</string><color name="subtle">#555677</color></resources>')
write(xml,`<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:background="#F0EEFF"
    android:padding="24dp">

    <include layout="@layout/header" />

    <TextView android:text="@string/caption"
        android:textSize="16sp"
        android:textColor="@color/subtle" />

    <Button android:text="Start session"
        android:layout_width="match_parent"
        android:layout_marginTop="20dp" />
</LinearLayout>`)
write('app/src/main/res/layout/header.xml','<TextView text="Focus clock" textSize="28sp" textStyle="bold" textColor="#252541"/>')
write('app/src/main/java/demo/Counter.java','package demo;\nclass Counter {\n    int minutes = 25\n}\n')
const git = (...args) => execFileSync('/usr/bin/git',args,{
  cwd:root, env:{HOME:dir,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}
})
git('init','-q','-b','main')
git('add','.')
git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','Initial')
write(main,src)

async function run() {
  const app = await _electron.launch({
    executablePath:require('electron'), args:['.','--project',root],
    env:{...process.env,HOME:dir,XDG_CONFIG_HOME:dir+'/settings',XDG_DATA_HOME:dir+'/data'}
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror',e=>errors.push(e.message))
    const $ = s => page.locator(s)
    const click = s => $(s).click()
    const shot = async name => {
      if (screenshots) await page.screenshot({path:screenshots+'/'+name+'.png',animations:'disabled'})
      console.log('Verified',name)
    }
    await page.getByText('Ready',{exact:true}).first().waitFor()
    await $('.bp-screen').getByText('Focus clock').waitFor()
    await shot('xml')
    await click('#tabs button[title$="/MainActivity.kt"]')
    await $('.bp-entry').waitFor()
    await shot('compose')
    const input=$('.bs-input')
    await input.focus()
    await page.keyboard.press('Control+Home')
    for(let i=0;i<3;i++)await page.keyboard.press('ArrowDown')
    for(let i=0;i<6;i++)await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Shift+F6')
    await $('.ci-form input').fill('ClockHeading')
    await click('.ci-form .ci-main')
    await $('.ci-diffs').waitFor()
    await shot('rename')
    await page.getByText('Apply to tabs',{exact:true}).click()
    await $('.bs-code').waitFor({state:'hidden'})
    assert.match(await input.inputValue(),/ClockHeading/)
    assert.equal(fs.readFileSync(root+'/'+main,'utf8'),src)
    await input.focus()
    await page.keyboard.press('Control+z')
    assert.doesNotMatch(await input.inputValue(),/ClockHeading/)
    const tab = $('#tabs .active')
    assert.doesNotMatch(await tab.innerText(),/●/)
    await page.keyboard.press('Control+Home')
    await page.keyboard.press('Space')
    const dirtyTab = await tab.elementHandle()
    assert.match(await tab.innerText(),/●/)
    await page.keyboard.press('Space')
    assert.ok(await dirtyTab.evaluate(el=>el.isConnected))
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    assert.doesNotMatch(await tab.innerText(),/●/)
    assert.equal(await input.inputValue(),src)
    await click('#project')
    await click('#git')
    await page.getByText('Trust and view status').click()
    await click('.vcs button[title$="/MainActivity.kt"]')
    await $('.vcs-patch').waitFor()
    await shot('git')
    await page.keyboard.press('Escape')
    await click('[data-side="Symbols"]')
    await $('#query').fill('Counter')
    await $('#list b').getByText('Counter',{exact:true}).click()
    await page.waitForFunction(()=>document.querySelector('#crumbs').innerText.includes('Counter.java'))
    await click('#codeActions')
    await page.getByText('Check with compiler').click()
    await click('#cancel')
    await click('#codeActions')
    await page.getByText('Check with compiler').click()
    await click('#submit')
    await click('[data-tool="Problems"]')
    await page.waitForFunction(()=>document.querySelector('#output').innerText.includes('expected'))
    await shot('compiler')
    await click('[data-action="build"]')
    await page.getByText('Trust this project?',{exact:true}).waitFor()
    await click('#cancel')
    assert.deepEqual(errors,[])
    await app.evaluate(({dialog},path)=>{
      dialog.showMessageBox = async (_win,options) => {
        if (options.buttons[1] !== 'Open Terminal' || options.defaultId !== 0 ||
            !options.detail.endsWith(path)) throw Error('Unexpected confirmation')
        return {response:1}
      }
    },fs.realpathSync(root))
    await click('[data-tool="Terminal"]')
    await click('.local-terminal .primary')
    await page.getByText(/Local Bash/).waitFor()
    await $('.local-terminal pre').focus()
    await page.keyboard.type('git status --short')
    await page.keyboard.press('Enter')
    await page.waitForFunction(()=>document.querySelector('.local-terminal pre').innerText.includes('MainActivity.kt'))
    await shot('terminal')
    await page.getByText('Close terminal',{exact:true}).click()
    assert.deepEqual(errors,[])
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{})
    await app.close()
  }
}

run().catch(error=>{console.error(error);process.exitCode=1})
