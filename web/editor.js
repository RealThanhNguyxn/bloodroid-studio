// The native textarea and its mirror cover a sliding window of complete lines.
// All public positions, selections and Blood ranges refer to the full document.
const ROW = 22
const PAD = 10
const BUFFER = 48
const kinds = ['', 'keyword', 'type', 'string', 'comment', 'number', 'call', 'attribute', 'element']

const words = {
    xml: 'android:id android:layout_width android:layout_height android:orientation android:padding android:layout_margin android:text android:textColor android:background android:gravity android:src android:hint android:contentDescription match_parent wrap_content LinearLayout FrameLayout ScrollView TextView ImageView EditText Button View ConstraintLayout manifest application activity uses-permission resources string color style',
    android: 'Activity AppCompatActivity AlertDialog Bundle Bitmap Context Intent LayoutInflater Log MainActivity RecyclerView String TextView Toast View ViewGroup Button onCreate onResume onPause onDestroy onStart onStop setContentView findViewById setOnClickListener startActivity getResources getString class interface import package private public protected final return if else for while this super true false null try catch throw',
    java: '@Override abstract boolean break case char continue default double enum extends float implements instanceof int long native new short static switch synchronized throws void',
    kotlin: 'as data fun in internal is lateinit object open override sealed suspend val var when'
}

const style = `
.bs-editor { position:relative; width:100%; height:100%; min-height:0; overflow:hidden;
    background:#1e1f22; color:#bcbec4; color-scheme:dark; text-align:left;
    font:14px/${ROW}px "JetBrains Mono",Consolas,"Liberation Mono",monospace;
    font-variant-ligatures:none; letter-spacing:normal; tab-size:4; }
.bs-editor .bs-scroll { position:absolute; inset:0; overflow:auto; overflow-anchor:none;
    scrollbar-color:#4b4d52 transparent; scrollbar-width:thin; }
.bs-editor .bs-sheet { position:relative; margin-left:var(--gutter); min-width:calc(100% - var(--gutter)); }
.bs-editor .bs-page { position:absolute; left:0; width:100%; }
.bs-editor .bs-mirror, .bs-editor .bs-input {
    position:absolute; inset:0; width:100%; height:100%; box-sizing:border-box;
    display:block; margin:0; padding:0 12px; border:0; outline:0; border-radius:0;
    font:inherit; font-variant-ligatures:none; letter-spacing:inherit; tab-size:inherit;
    white-space:pre; overflow:hidden; resize:none; }
.bs-editor .bs-input { color:transparent; background:transparent; caret-color:#eee; }
.bs-editor .bs-input::selection { background:#427ab577; color:transparent; }
.bs-editor .bs-mirror { pointer-events:none; user-select:none; }
.bs-editor .bs-row { height:${ROW}px; }
.bs-editor .bs-current { background:#26282e; }
.bs-editor .bs-gutter { position:absolute; top:0; left:0; width:var(--gutter); height:100%;
    background:#1e1f22; user-select:none; color:#777d87; text-align:right;
    box-sizing:border-box; border-right:1px solid #303238; overflow:hidden; }
.bs-editor .bs-num { height:${ROW}px; padding-right:12px; cursor:pointer; }
.bs-editor .bs-current.bs-num { color:#dadce0; }
.bs-editor .bs-issue { color:#ff757f; }
.bs-editor .bs-issue::before { content:'●'; float:left; padding-left:8px; font-size:10px; }
.bs-editor .bs-error { text-decoration:underline wavy #f36a75; text-underline-offset:3px; }
.bs-editor .tok-keyword { color:#cf8e6d; }
.bs-editor .tok-type { color:#8bbbd8; }
.bs-editor .tok-string { color:#6aab73; }
.bs-editor .tok-comment { color:#89919d; }
.bs-editor .tok-number { color:#2aacb8; }
.bs-editor .tok-call, .bs-editor .tok-function { color:#56a8f5; }
.bs-editor .tok-attribute, .bs-editor .tok-annotation { color:#c77dbb; }
.bs-editor .tok-element, .bs-editor .tok-tag { color:#e8bf6a; }
.bs-editor .bs-match { background:#735c2a; }
.bs-editor .bs-find, .bs-editor .bs-complete { position:absolute; background:#2b2d30; color:#dfe1e5;
    border:1px solid #45484e; font:13px/20px system-ui,sans-serif; }
.bs-editor .bs-find { inset:0 0 auto; padding:5px 8px; overflow:auto; }
.bs-editor .bs-find-row { display:flex; align-items:center; gap:5px; height:30px; }
.bs-editor [hidden] { display:none; }
.bs-editor .bs-find input { font:inherit; background:#1e1f22; color:inherit; border:1px solid #56585d;
    border-radius:4px; padding:2px 6px; flex:1; min-width:50px; }
.bs-editor button { background:transparent; color:inherit; border:none; padding:3px 8px;
    font:inherit; text-transform:none; border-radius:4px; cursor:pointer; white-space:nowrap; }
.bs-editor button:hover { background:#41444a; }
.bs-editor .bs-complete { max-width:95%; overflow:auto; border-radius:5px; padding:3px;
    box-shadow:0 5px 14px #0006; }
.bs-editor .bs-complete button { display:block; width:100%; text-align:left; font:13px/18px monospace; }
.bs-editor .bs-complete [aria-selected=true] { background:#2e436e; color:white; }
.bs-editor:has(.bs-find:not([hidden])) { --bar:42px; }
.bs-editor:has(.bs-find-row + .bs-find-row:not([hidden])):has(.bs-find:not([hidden])) { --bar:72px; }
.bs-editor .bs-scroll, .bs-editor .bs-gutter { top:var(--bar, 0px); }
`

function node(parent, tag, cls, text = '') {
    const el = document.createElement(tag)
    el.className = cls
    el.textContent = text
    parent.append(el)
    return el
}

// Index of the first entry strictly past the given offset.
function upperBound(array, offset, key) {
    let lo = 0, hi = array.length
    while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if ((key ? array[mid][key] : array[mid]) <= offset) lo = mid + 1
        else hi = mid
    }
    return lo
}

export function createEditor(container, {onChange, onSave, onCursor} = {}) {
    container.replaceChildren()
    const root = node(container, 'div', 'bs-editor')
    node(root, 'style', '', style)
    const scroll = node(root, 'div', 'bs-scroll')
    const sheet = node(scroll, 'div', 'bs-sheet')
    const page = node(sheet, 'div', 'bs-page')
    const mirror = node(page, 'div', 'bs-mirror')
    const input = node(page, 'textarea', 'bs-input')
    const gutter = node(root, 'div', 'bs-gutter')
    const nums = node(gutter, 'div', 'bs-nums')
    input.wrap = 'off'
    input.spellcheck = false
    input.autocapitalize = 'off'
    input.autocomplete = 'off'
    mirror.setAttribute('aria-hidden', 'true')
    gutter.setAttribute('aria-hidden', 'true')

    const find = node(root, 'div', 'bs-find')
    const searchRow = node(find, 'div', 'bs-find-row')
    const query = node(searchRow, 'input', '')
    const status = node(searchRow, 'span', '')
    const replaceRow = node(find, 'div', 'bs-find-row')
    const replacement = node(replaceRow, 'input', '')
    const menu = node(root, 'div', 'bs-complete')
    find.hidden = menu.hidden = true
    status.setAttribute('role', 'status')
    menu.setAttribute('role', 'listbox')
    for (const [el, name] of [[query,'Find'], [replacement,'Replace']]) {
        el.placeholder = name
        el.setAttribute('aria-label', name)
        el.spellcheck = false
    }

    let text = '', starts, tokens, issues
    let first, limit, base, end, anchor, head, current = -1
    let appliedStart, appliedEnd, appliedDirection, filename, navigationFrame
    const undo = [], redo = []
    const left = () => Math.min(anchor, head)
    const right = () => Math.max(anchor, head)
    const rowOf = offset => upperBound(starts, offset) - 1
    const lineEnd = row => (starts[row + 1] ?? text.length + 1) - 1
    const offsetAt = (line, column) => {
        const row = Math.max(0, Math.min(starts.length - 1, line - 1))
        return Math.min(starts[row] + Math.max(0, column - 1), lineEnd(row))
    }
    const focus = () => input.focus({preventScroll:true})

    function indexLines() {
        starts = [0]
        for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1)
        sheet.style.height = starts.length * ROW + PAD * 2 + 'px'
        root.style.setProperty('--gutter', `calc(${Math.max(2, String(starts.length).length)}ch + 34px)`)
    }

    function highlight() {
        mirror.replaceChildren()
        nums.replaceChildren()
        let t = upperBound(tokens, base, 'end')
        for (let row = first; row < limit; row++) {
            const number = node(nums, 'div', 'bs-num', row + 1)
            const line = node(mirror, 'div', 'bs-row')
            const stop = lineEnd(row)
            const errors = issues.get(row)
            if (errors) {
                number.classList.add('bs-issue')
                number.title = errors.map(d => d.message).join('\n')
            }
            const match = !find.hidden && head !== anchor && left() >= starts[row] && right() <= stop &&
                text.slice(left(), right()) === query.value
            let pos = starts[row], e = 0
            while (pos < stop) {
                while (t < tokens.length && tokens[t].end <= pos) t++
                while (errors && e < errors.length && errors[e].offset < pos) e++
                const tok = tokens[t]
                const error = errors?.[e]?.offset
                const kind = tok && tok.start <= pos ? (kinds[tok.kind] || tok.kind || 'plain') : ''
                const matched = match && pos >= left() && pos < right()
                const boundary = matched ? right() : match && pos < left() ? left() : stop
                const next = Math.min(boundary, (kind ? tok.end : tok?.start) ?? stop,
                    error === pos ? pos + (text.codePointAt(pos) > 65535 ? 2 : 1) : error ?? stop)
                const chunk = text.slice(pos, next)
                if (kind || error === pos || matched) {
                    const span = node(line, 'span', kind ? 'tok-' + kind : '', chunk)
                    if (matched) span.classList.add('bs-match')
                    if (error === pos) span.classList.add('bs-error')
                } else line.append(chunk)
                pos = next
            }
        }
        current = -1
        markLine()
    }

    function markLine() {
        const row = rowOf(head)
        if (current === row) return
        for (const layer of [nums, mirror]) {
            layer.children[current - first]?.classList.remove('bs-current')
            layer.children[row - first]?.classList.add('bs-current')
        }
        current = row
    }

    function syncSelection() {
        const clip = p => Math.min(end, Math.max(base, p)) - base
        appliedStart = clip(Math.min(anchor, head))
        appliedEnd = clip(Math.max(anchor, head))
        appliedDirection = head < anchor ? 'backward' : 'forward'
        input.setSelectionRange(appliedStart, appliedEnd, appliedDirection)
        input.style.caretColor = head < base || head > end ? 'transparent' : ''
        markLine()
    }

    function render(force = false) {
        const top = Math.min(starts.length - 1, Math.floor(scroll.scrollTop / ROW))
        const bottom = Math.min(starts.length, top + Math.ceil(scroll.clientHeight / ROW) + 1)
        if (force || (first && top < first + 8) || (limit < starts.length && bottom > limit - 8)) {
            first = Math.max(0, top - BUFFER)
            limit = Math.min(starts.length, bottom + BUFFER)
            base = starts[first]
            end = lineEnd(limit - 1)
            page.style.top = first * ROW + PAD + 'px'
            page.style.height = (limit - first) * ROW + 'px'
            const value = text.slice(base, end)
            if (input.value !== value) input.value = value
            highlight()
            // Let Chromium measure tabs, fallback fonts and wide glyphs.
            if (input.scrollWidth > input.clientWidth) sheet.style.width = input.scrollWidth + 2 + 'px'
            input.scrollTop = input.scrollLeft = 0
            syncSelection()
        }
        nums.style.transform = `translateY(${first * ROW + PAD - scroll.scrollTop}px)`
    }

    function notifyCursor() {
        const row = rowOf(head)
        onCursor?.(row + 1, head - starts[row] + 1)
    }

    // Measure the caret on the mirror, accounting for tabs and fallback fonts.
    function caretX(line) {
        let remaining = head - starts[rowOf(head)]
        for (const part of line.childNodes) {
            if (remaining <= part.textContent.length) {
                const range = document.createRange()
                range.setStart(part.firstChild || part, remaining)
                range.collapse(true)
                return range.getBoundingClientRect().left - line.getBoundingClientRect().left
            }
            remaining -= part.textContent.length
        }
        return 0
    }

    function reveal() {
        const row = rowOf(head)
        const y = row * ROW + PAD
        const height = scroll.clientHeight
        if (y < scroll.scrollTop || y + ROW > scroll.scrollTop + height)
            scroll.scrollTop = Math.max(0, y - Math.floor(height / 2))
        render()
        syncSelection()
        const line = mirror.children[row - first]
        if (line) {
            const x = caretX(line)
            const width = scroll.clientWidth - gutter.offsetWidth - 24
            if (x < scroll.scrollLeft || x > scroll.scrollLeft + width)
                scroll.scrollLeft = Math.max(0, x - width / 2)
        }
        notifyCursor()
    }

    function select(a, b = a) {
        anchor = a
        head = b
        reveal()
    }

    function setAnalysis({tokens: incoming = [], diagnostics = []}) {
        tokens = incoming
        issues = new Map()
        for (const d of diagnostics) {
            if (d.line < 1 || d.line > starts.length) continue
            if (!issues.has(d.line - 1)) issues.set(d.line - 1, [])
            issues.get(d.line - 1).push({...d, offset:offsetAt(d.line, d.column || 1)})
        }
        for (const items of issues.values()) items.sort((a, b) => a.offset - b.offset)
        highlight()
    }

    function getViewState() {
        readSelection()
        return {anchor, head, scrollTop:scroll.scrollTop, scrollLeft:scroll.scrollLeft}
    }

    function setText(value, name = '', view) {
        cancelAnimationFrame(navigationFrame)
        if (find.contains(document.activeElement)) focus()
        find.hidden = menu.hidden = true
        extending = false
        filename = name
        undo.length = redo.length = 0
        text = (value ?? '').replace(/\r\n?/g, '\n')
        input.setAttribute('aria-label', filename || 'Source editor')
        tokens = []
        issues = new Map()
        anchor = Math.max(0, Math.min(text.length, view?.anchor ?? 0))
        head = Math.max(0, Math.min(text.length, view?.head ?? anchor))
        page.style.top = '0px'
        sheet.style.width = ''
        indexLines()
        scroll.scrollTop = view?.scrollTop ?? 0
        render(true)
        // The mounted lines determine the width of the horizontal scroll area.
        scroll.scrollLeft = view?.scrollLeft ?? 0
        if (value !== undefined) notifyCursor()
    }

    scroll.addEventListener('scroll', () => render())
    new ResizeObserver(() => render(true)).observe(scroll)
    gutter.addEventListener('wheel', event => {
        event.preventDefault()
        scroll.scrollTop += event.deltaY
    }, {passive:false})
    nums.addEventListener('click', event => {
        const index = Array.prototype.indexOf.call(nums.children, event.target)
        if (index < 0) return
        const row = first + index
        focus()
        select(starts[row], starts[row + 1] ?? text.length)
    })

    function readSelection(extend = extending) {
        const {selectionStart:a, selectionEnd:b, selectionDirection:direction} = input
        if (appliedStart === a && appliedEnd === b && (a === b || appliedDirection === direction)) return
        appliedStart = a
        appliedEnd = b
        appliedDirection = direction
        const backward = direction === 'backward'
        if (!extend) anchor = base + (backward ? b : a)
        head = base + (backward ? a : b)
        input.style.caretColor = ''
        markLine()
        notifyCursor()
    }

    // Record only the replaced range. Native undo cannot span textarea windows.
    function apply(from, to, value, a, b) {
        text = text.slice(0, from) + value + text.slice(to)
        anchor = a
        head = b
        // Keep unaffected visible tokens until the next asynchronous Blood
        // result. Never walk or mutate the full analysis on a keystroke.
        const delta = value.length - (to - from)
        const visible = []
        for (let i = upperBound(tokens, base, 'end'); i < tokens.length && tokens[i].start < end; i++) {
            const token = tokens[i]
            if (token.end <= from) visible.push(token)
            else if (token.start >= to)
                visible.push({...token, start:token.start + delta, end:token.end + delta})
        }
        tokens = visible
        issues.clear()
        indexLines()
        render(true)
        reveal()
        if (!menu.hidden) complete()
        onChange?.(text)
    }

    function replace(from, to, value, a = from + value.length, b = a, typing = false) {
        const prior = undo.at(-1)
        const now = performance.now()
        if (typing && from === to && prior?.typing && prior.from + prior.value.length === from &&
            now - prior.time < 750 && prior.old === '') {
            prior.value += value
            prior.after = [a, b]
            prior.time = now
        } else {
            undo.push({from, old:text.slice(from, to), value, before:[anchor, head],
                after:[a, b], time:now, typing})
            if (undo.length > 300) undo.shift()
        }
        redo.length = 0
        apply(from, to, value, a, b)
    }

    function history(back) {
        const item = (back ? undo : redo).pop()
        if (!item) return
        item.typing = false
        const destination = back ? redo : undo
        destination.push(item)
        const {from, old, value, before, after} = item
        if (back) apply(from, from + value.length, old, ...before)
        else apply(from, from + old.length, value, ...after)
    }

    function indent(remove) {
        const start = rowOf(left())
        if (!remove && anchor === head) {
            const count = 4 - (head - starts[start]) % 4
            replace(head, head, ' '.repeat(count))
            return
        }
        const last = rowOf(Math.max(left(), right() - 1))
        const from = starts[start], to = lineEnd(last)
        let a = anchor, b = head
        const lines = []
        for (let i = start; i <= last; i++) {
            const line = text.slice(starts[i], lineEnd(i))
            const delta = remove ? -line.match(/^(?:\t| {0,4})/)[0].length : 4
            if (anchor >= starts[i]) a += Math.max(starts[i] - anchor, delta)
            if (head >= starts[i]) b += Math.max(starts[i] - head, delta)
            lines.push(remove ? line.slice(-delta) : '    ' + line)
        }
        if (!remove || lines.join('\n') !== text.slice(from, to)) replace(from, to, lines.join('\n'), a, b)
    }

    function newline() {
        const prefix = text.slice(starts[rowOf(left())], left())
        const spaces = prefix.match(/^[ \t]*/)[0]
        const opens = /[{[(]\s*$/.test(prefix) ||
            (/\.xml$/i.test(filename) && /<[\w.:-]+(?:\s[^<>]*)?(?<!\/)>(?:\s*)$/.test(prefix))
        const line = '\n' + spaces + (opens ? '    ' : '')
        const close = opens && /^(?:[}\])]|<\/)/.test(text.slice(right(), right() + 2))
        replace(left(), right(), line + (close ? '\n' + spaces : ''), left() + line.length)
    }

    // The native selection may be clipped to the rendered rows.
    let extending = false
    input.addEventListener('selectionchange', () => readSelection(extending))
    scroll.addEventListener('mousedown', event => {
        if (event.target === sheet || (event.target === scroll &&
            event.offsetX < scroll.clientWidth && event.offsetY < scroll.clientHeight)) {
            focus()
            select(text.length)
        }
    })
    input.addEventListener('pointerdown', event => {
        menu.hidden = true
        extending = event.shiftKey
        if (!extending) appliedStart = -1
    })
    for (const type of ['copy', 'cut']) input.addEventListener(type, event => {
        readSelection()
        if (anchor === head) return
        event.preventDefault()
        event.clipboardData.setData('text/plain', text.slice(left(), right()))
        if (type === 'cut') replace(left(), right(), '')
    })
    input.addEventListener('paste', event => {
        event.preventDefault()
        readSelection()
        replace(left(), right(), event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'))
    })
    input.addEventListener('beforeinput', event => {
        readSelection()
        const type = event.inputType
        if (type === 'historyUndo' || type === 'historyRedo') {
            event.preventDefault()
            history(type === 'historyUndo')
        } else if (!event.isComposing && (left() < base || right() > end)) {
            if ((type.startsWith('delete') && anchor !== head) || type === 'insertText') {
                event.preventDefault()
                replace(left(), right(), event.data || '')
            } else reveal()
        }
    })
    input.addEventListener('input', event => {
        // Diff only the mounted page, resolving edits among repeating characters
        // with the native caret. This also covers composition and word deletion.
        const prev = text.slice(base, end), next = input.value
        let start = 0, oldEnd = prev.length, newEnd = next.length
        const max = Math.min(oldEnd, newEnd, input.selectionStart, Math.max(0, left() - base))
        while (start < max && prev[start] === next[start]) start++
        while (oldEnd > start && newEnd > start && prev[oldEnd - 1] === next[newEnd - 1]) {
            oldEnd--
            newEnd--
        }
        replace(base + start, base + oldEnd, next.slice(start, newEnd),
            base + input.selectionStart, base + input.selectionEnd, event.inputType === 'insertText')
    })
    input.addEventListener('keydown', event => {
        if (event.isComposing || event.defaultPrevented) return
        readSelection()
        const mod = event.ctrlKey || event.metaKey
        const key = event.key.toLowerCase()
        extending = event.shiftKey
        if (!menu.hidden && ['arrowup','arrowdown','tab','enter','escape'].includes(key)) {
            if (key === 'escape') menu.hidden = true
            else if (key === 'tab' || key === 'enter') accept()
            else choose(choice + (key === 'arrowup' ? -1 : 1))
        } else if (mod && key === ' ') complete()
        else if (mod && !event.shiftKey && (key === 'f' || key === 'h')) openFind(key === 'h')
        else if (key === 'escape' && !find.hidden) closeFind()
        else if (key === 'f3' && query.value) search(event.shiftKey)
        else if (mod && !event.shiftKey && key === 's') onSave?.()
        else if (mod && key === 'a') select(0, text.length)
        else if (mod && (key === 'z' || key === 'y')) history(key === 'z' && !event.shiftKey)
        else if (mod && (key === 'home' || key === 'end')) {
            const pos = key === 'home' ? 0 : text.length
            select(extending ? anchor : pos, pos)
        } else if (key === 'pageup' || key === 'pagedown') {
            const row = rowOf(head)
            const step = Math.max(1, Math.floor(scroll.clientHeight / ROW) - 1)
            const pos = offsetAt(row + 1 + (key === 'pageup' ? -step : step), head - starts[row] + 1)
            select(extending ? anchor : pos, pos)
        } else if (key === 'tab' && !mod) indent(event.shiftKey)
        else if (key === 'enter' && !mod) newline()
        else {
            if (key.startsWith('arrow') || ['home','end','delete','backspace'].includes(key)) {
                menu.hidden = true
                if (head < base || head > end) reveal()
                cancelAnimationFrame(navigationFrame)
                navigationFrame = requestAnimationFrame(() => {
                    readSelection(extending)
                    reveal()
                })
            }
            return
        }
        event.preventDefault()
    })

    function button(parent, label, title, action) {
        const el = node(parent, 'button', '', label)
        el.type = 'button'
        el.title = title
        el.setAttribute('aria-label', title)
        el.onclick = action
        return el
    }

    function openFind(withReplace) {
        menu.hidden = true
        find.hidden = false
        replaceRow.hidden = !withReplace
        const selection = text.slice(left(), Math.min(right(), left() + 512))
        if (selection && !selection.includes('\n')) query.value = selection
        status.textContent = ''
        query.focus()
        query.select()
        highlight()
    }

    function closeFind() {
        find.hidden = true
        highlight()
        focus()
        reveal()
    }

    function search(previous = false, from = previous ? left() - 1 : right()) {
        const q = query.value
        status.textContent = ''
        if (!q) {
            highlight()
            return false
        }
        let index = previous ? (from < 0 ? -1 : text.lastIndexOf(q, from)) : text.indexOf(q, from)
        if (index < 0) index = previous ? text.lastIndexOf(q) : text.indexOf(q)
        if (index < 0) {
            highlight()
            status.textContent = 'No matches'
            return false
        }
        select(index, index + q.length)
        highlight()
        return true
    }

    function replaceOne() {
        if (!query.value) return
        if (text.slice(left(), right()) !== query.value && !search()) return
        replace(left(), right(), replacement.value)
        search()
    }

    function replaceAll() {
        const q = query.value
        if (!q || !search(false, 0)) return
        // A function keeps replacement strings such as $& literal.
        const result = text.replaceAll(q, () => replacement.value)
        replace(0, text.length, result, left() + replacement.value.length)
        status.textContent = 'Replaced all'
    }

    button(searchRow, '↑', 'Previous match', () => search(true))
    button(searchRow, '↓', 'Next match', () => search())
    button(searchRow, '×', 'Close find', closeFind)
    button(replaceRow, 'Replace', 'Replace once', replaceOne)
    button(replaceRow, 'All', 'Replace all', replaceAll)
    query.oninput = () => search(false, left())
    find.onkeydown = event => {
        if (event.key === 'Escape') closeFind()
        else if (event.key === 'Enter' && event.target === query) search(event.shiftKey)
        else if (event.key === 'Enter' && event.target === replacement) replaceOne()
        else return
        event.preventDefault()
    }

    let choice, prefixStart
    function choose(index) {
        choice = (index + menu.children.length) % menu.children.length
        Array.from(menu.children).forEach((item, i) => item.setAttribute('aria-selected', i === choice))
        menu.children[choice].scrollIntoView({block:'nearest'})
    }

    function accept() {
        menu.hidden = true
        replace(prefixStart, head, menu.children[choice].textContent)
    }

    function complete() {
        menu.hidden = true
        if (head !== anchor) return
        const xml = /\.xml$/i.test(filename)
        const before = text.slice(Math.max(head - 100, starts[rowOf(head)]), head)
        const prefix = before.match(xml ? /[\w:.-]*$/ : /[@\w$]*$/)[0]
        prefixStart = head - prefix.length
        const dictionary = xml ? words.xml : words.android + ' ' + (/\.kts?$/i.test(filename) ? words.kotlin : words.java)
        const nearby = text.slice(Math.max(0, head - 8192), head + 8192)
        const names = nearby.match(xml ? /[\w:-]+/g : /[a-zA-Z_$][\w$]*/g) || []
        const candidates = new Set([...dictionary.split(' '), ...names])
        menu.replaceChildren()
        for (const name of candidates) {
            if (name === prefix || !name.toLowerCase().startsWith(prefix.toLowerCase())) continue
            const el = button(menu, name, name, () => {
                choice = Array.prototype.indexOf.call(menu.children, el)
                accept()
            })
            el.setAttribute('role', 'option')
            el.tabIndex = -1
            if (menu.children.length === 8) break
        }
        if (!menu.children.length) return
        reveal()
        const row = mirror.children[rowOf(head) - first]
        const box = root.getBoundingClientRect()
        if (!row) return
        const rect = row.getBoundingClientRect()
        const x = rect.left - box.left + caretX(row)
        const y = rect.bottom - box.top
        menu.hidden = false
        menu.style.maxHeight = Math.max(y - ROW, box.height - y) - 10 + 'px'
        menu.style.top = (y + menu.offsetHeight > box.height ? y - ROW - menu.offsetHeight : y) + 'px'
        menu.style.left = Math.max(0, Math.min(x, box.width - menu.offsetWidth)) + 'px'
        choose(0)
    }

    menu.onmousedown = event => event.preventDefault()
    input.onblur = () => { menu.hidden = true }

    setText()
    return {
        setText, getText:() => text, setAnalysis, focus, getViewState,
        goTo(line, column = 1, endColumn = column) {
            menu.hidden = true
            focus()
            select(offsetAt(line, column), offsetAt(line, endColumn ?? column))
        }
    }
}
