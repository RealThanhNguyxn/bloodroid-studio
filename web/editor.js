// The native textarea and its mirror cover a sliding window of complete lines.
// All public positions, selections and Blood ranges refer to the full document.
const ROW = 22
const PAD = 10
const BUFFER = 48
const kinds = ['', 'keyword', 'type', 'string', 'comment', 'number', 'call', 'attribute', 'element']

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
.bs-editor .tok-call { color:#56a8f5; }
.bs-editor .tok-attribute, .bs-editor .tok-annotation { color:#c77dbb; }
.bs-editor .tok-element, .bs-editor .tok-tag { color:#e8bf6a; }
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

    let text = '', starts, tokens, issues
    let first, limit, base, end, anchor, head, current = -1
    let appliedStart, appliedEnd, appliedDirection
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
            let pos = starts[row], e = 0
            while (pos < stop) {
                while (t < tokens.length && tokens[t].end <= pos) t++
                while (errors && e < errors.length && errors[e].offset < pos) e++
                const tok = tokens[t]
                const error = errors?.[e]?.offset
                const kind = tok && tok.start <= pos ? (kinds[tok.kind] || tok.kind) : ''
                const next = Math.min(stop, (kind ? tok.end : tok?.start) ?? stop,
                    error === pos ? pos + (text.codePointAt(pos) > 65535 ? 2 : 1) : error ?? stop)
                const chunk = text.slice(pos, next)
                if (kind || error === pos) {
                    const span = node(line, 'span', kind ? 'tok-' + kind : '', chunk)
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
        const top = Math.floor(scroll.scrollTop / ROW)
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
            input.scrollLeft = 0
            syncSelection()
        }
        nums.style.transform = `translateY(${first * ROW + PAD - scroll.scrollTop}px)`
    }

    function notifyCursor() {
        const row = rowOf(head)
        onCursor?.(row + 1, head - starts[row] + 1)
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
            // A collapsed range measures the caret even after tabs and emoji.
            let remaining = head - starts[row]
            for (const part of line.childNodes) {
                if (remaining <= part.textContent.length) {
                    const range = document.createRange()
                    range.setStart(part.firstChild || part, remaining)
                    range.collapse(true)
                    const x = range.getBoundingClientRect().left - line.getBoundingClientRect().left
                    const width = scroll.clientWidth - gutter.offsetWidth - 24
                    if (x < scroll.scrollLeft || x > scroll.scrollLeft + width)
                        scroll.scrollLeft = Math.max(0, x - width / 2)
                    break
                }
                remaining -= part.textContent.length
            }
            if (!line.firstChild) scroll.scrollLeft = 0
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

    function setText(value, filename = '') {
        text = value.replace(/\r\n?/g, '\n')
        input.setAttribute('aria-label', filename || 'Source editor')
        tokens = []
        issues = new Map()
        anchor = head = scroll.scrollTop = scroll.scrollLeft = 0
        sheet.style.width = ''
        indexLines()
        render(true)
        notifyCursor()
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

    input.addEventListener('selectionchange', () => {
        if (appliedStart === input.selectionStart && appliedEnd === input.selectionEnd &&
            (appliedStart === appliedEnd || appliedDirection === input.selectionDirection)) return
        const backward = input.selectionDirection === 'backward'
        anchor = base + (backward ? input.selectionEnd : input.selectionStart)
        head = base + (backward ? input.selectionStart : input.selectionEnd)
        markLine()
        notifyCursor()
    })
    input.addEventListener('input', () => {
        text = text.slice(0, base) + input.value + text.slice(end)
        anchor = base + input.selectionStart
        head = base + input.selectionEnd
        tokens = []
        issues.clear()
        indexLines()
        render(true)
        reveal()
        onChange?.(text)
    })
    input.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault()
            onSave?.()
        }
    })

    setText('')
    return {
        setText, getText:() => text, setAnalysis, focus,
        goTo(line, column = 1) {
            focus()
            select(offsetAt(line, column))
        }
    }
}
