// Only create known HTML elements. Project markup stays in a detached XML document.
const css = `
.br-preview {
  display:flex; flex-direction:column; width:100%; height:100%; min-height:240px;
  font:12px/1.35 system-ui,sans-serif; color:inherit; overflow:hidden;
}
.br-preview .bp-stage {
  container-type:size; position:relative; flex:1; min-height:0; overflow:hidden;
}
.br-preview .bp-phone {
  position:absolute; left:50%; top:50%; padding:7px; border-radius:32px;
  background:#15171e; box-shadow:0 0 0 1px #626779,0 6px 16px #0004;
  transform:translate(-50%,-50%) scale(min(1,
    calc((100cqw - 20px) / (var(--w) + 14px)),
    calc((100cqh - 24px) / (var(--h) + 62px))));
}
.br-preview .bp-display {
  width:var(--w); color:#191b23; background:white; border-radius:25px;
  overflow:hidden; text-align:left; font:14px/1.25 Roboto,Arial,sans-serif;
}
.br-preview .bp-status, .br-preview .bp-nav {
  height:24px; display:flex; align-items:center; justify-content:center;
}
.br-preview .bp-status {
  justify-content:space-between; padding:0 20px; position:relative; font:bold 12px Arial;
}
.br-preview .bp-status::before {
  content:""; position:absolute; left:50%; transform:translateX(-50%);
  width:10px; height:10px; border-radius:50%; background:#15171e;
}
.br-preview .bp-nav::after {
  content:""; width:100px; height:4px; border-radius:4px; background:currentColor;
}
.br-preview .bp-screen { height:var(--h); overflow:hidden; position:relative }
.br-preview .bp-view {
  box-sizing:border-box; position:relative; display:flex; flex:none; min-width:0;
  min-height:0; overflow:hidden; white-space:pre-wrap; overflow-wrap:anywhere;
  font:14px/1.25 Roboto,Arial,sans-serif; color:#202124; text-align:start;
}
.br-preview .bp-frame {
  display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr);
}
.br-preview .bp-frame > .bp-view { grid-area:1/1 }
.br-preview .bp-button {
  min-width:64px; min-height:40px; padding:0 16px; justify-content:center;
  align-items:center; text-align:center; font-weight:500; text-transform:uppercase;
  border-radius:20px; color:white; background:#6750a4;
}
.br-preview .bp-input {
  align-items:center; min-height:48px; min-width:96px; background:#f1eef6;
  padding:8px 12px; border-bottom:1px solid #79747e; border-radius:4px 4px 0 0;
  font-size:16px;
}
.br-preview .bp-choice { align-items:center; gap:12px; min-height:44px }
.br-preview .bp-mark {
  display:grid; place-items:center; flex:none; box-sizing:border-box;
  width:18px; height:18px; border:2px solid #66636c; border-radius:3px;
  color:white; font:700 13px/1 Arial;
}
.br-preview .bp-radio { border-radius:50% }
.br-preview .bp-on { border-color:var(--accent); background:var(--accent) }
.br-preview .bp-radio.bp-on { box-shadow:inset 0 0 0 2px white }
.br-preview .bp-switch {
  width:44px; height:26px; border-radius:13px; padding:2px;
  justify-content:start; margin-left:auto; background:#e7e3ed;
}
.br-preview .bp-switch::after {
  content:""; width:16px; height:16px; background:#79747e; border-radius:50%;
}
.br-preview .bp-switch.bp-on { background:var(--accent); justify-content:end }
.br-preview .bp-switch.bp-on::after { width:18px; height:18px; background:white }
.br-preview .bp-bar {
  position:relative; height:5px; width:100%; border-radius:3px;
  background:linear-gradient(to right,var(--accent) var(--progress),#e4dff0 var(--progress));
}
.br-preview .bp-seek::after {
  content:""; position:absolute; top:50%; left:clamp(8px,var(--progress),100% - 8px);
  transform:translate(-50%,-50%); width:16px; height:16px; border-radius:50%;
  background:var(--accent);
}
.br-preview .bp-spinner {
  width:30px; height:30px; border:3px solid var(--accent);
  border-right-color:transparent; border-radius:50%;
}
.br-preview .bp-image {
  align-items:center; justify-content:center; gap:5px; flex-direction:column;
  background:#eae7f2; color:#706688; min-width:40px; min-height:40px; font-size:11px;
}
.br-preview .bp-photo {
  width:22px; height:17px; border:2px solid currentColor; border-radius:3px;
  background:radial-gradient(circle at 72% 28%,currentColor 2px,transparent 2px),
    linear-gradient(135deg,transparent 54%,currentColor 55%) left bottom / 55% 65% no-repeat,
    linear-gradient(45deg,currentColor 48%,transparent 49%) right bottom / 48% 65% no-repeat;
}
.br-preview .bp-card { background:white; border-radius:12px; box-shadow:0 2px 6px #0003 }
.br-preview .bp-item {
  min-height:48px; display:flex; align-items:center; padding:0 16px;
  border-bottom:1px solid #85809233; color:#656170;
}
.br-preview .bp-unknown {
  background:#8796ac1c; border:1px dashed #8796ac; padding:6px; color:#697589;
}
.br-preview .bp-tools {
  display:flex; justify-content:center; align-items:center; gap:6px; padding:4px 6px 8px;
}
.br-preview .bp-tools > * {
  box-sizing:border-box; font:inherit; cursor:pointer; color:inherit; border-radius:6px;
  background:var(--surface, Canvas); border:1px solid var(--border,#9996);
  height:26px; padding:2px 7px; min-width:0;
}
.br-preview .bp-tools > :hover { border-color:currentColor }
.br-preview .bp-note {
  margin:6px 10px; font-size:12px; opacity:.85; overflow-wrap:anywhere;
  overflow:auto; max-height:4em;
}
`;

function element(name, className, text) {
  const node = document.createElement(name);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function parse(xml) {
  if (typeof xml !== 'string' || !xml.trim()) throw Error('Open a layout XML file to preview it.');
  if (xml.length > 256 * 1024) throw Error('Layout is too large to preview.');
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml)) {
    throw Error('Document types, entities and stylesheets are disabled in preview.');
  }
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const error = doc.querySelector('parsererror');
  if (error) throw Error('Invalid XML · ' + error.textContent.slice(0, 200));
  return doc.documentElement;
}

const clamp = (n, max = 1) => Math.min(max, Math.max(0, Number(n) || 0));
const dim = value => {
  const match = /^(-?(?:\d+(?:\.\d*)?|\.\d+))(?:dp|dip|sp|px)?$/.exec(value);
  return match ? Math.max(-4096, Math.min(4096, Number(match[1]))) : 0;
};
const px = n => n + 'px';
const system = {
  '@android:color/transparent': '#00000000', '@android:color/white': '#fff',
  '@android:color/black': '#000', '@android:string/ok': 'OK', '@android:string/cancel': 'Cancel',
};

function color(value) {
  if (!/^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(value)) return '';
  // Android puts alpha first, CSS puts it last.
  if (value.length === 9) return '#' + value.slice(3) + value.slice(1, 3);
  if (value.length === 5) return '#' + value.slice(2) + value[1];
  return value;
}

function resolve(value, context) {
  // A single oversized string or alias must not multiply across hundreds of views.
  for (let i = 0; i < 12 && /^[@?]/.test(value); i++) {
    if (/^@(?:\+?id|style)\//.test(value)) break;
    if (value === '@null') return '#00000000';
    const next = context.resources[value] ?? system[value];
    if (next == null) {
      if (!value.startsWith('@{')) context.notes.add('Unresolved ' + value.slice(0, 64));
      break;
    }
    if (typeof next === 'object' || (value.startsWith('@drawable/') && String(next).trimStart().startsWith('<'))) break;
    value = String(next);
    if (value.length > 8192) {
      context.notes.add('Long resource truncated');
      value = value.slice(0, 8192);
      break;
    }
    if (i === 11 && /^[@?]/.test(value)) context.notes.add('Resource alias cycle or chain too long');
  }
  return value;
}

function readStyle(name, context, seen = new Set()) {
  const attrs = Object.create(null);
  if (!name) return attrs;
  const key = name.startsWith('@') ? name : '@style/' + name;
  const style = context.resources[key];
  if (!style || typeof style !== 'object' || seen.has(key) || seen.size >= 12) {
    context.notes.add('Unavailable style ' + key.slice(0, 64));
    return attrs;
  }
  seen.add(key);
  const parent = style.parent ?? (key.includes('.') ? key.slice(0, key.lastIndexOf('.')) : '');
  Object.assign(attrs, readStyle(String(parent), context, seen));
  for (const [attr, value] of Object.entries(style.items ?? style)) {
    if (attr !== 'parent') attrs[attr.split(':').pop()] = resolve(String(value), context);
  }
  return attrs;
}

function attributes(xml, context) {
  const style = xml.getAttribute('style');
  const attrs = readStyle(style?.startsWith('?android:attr/progressBarStyle') ? null : style, context);
  const tools = Object.create(null);
  for (const attr of xml.attributes) {
    if (attr.prefix === 'xmlns' || attr.name === 'xmlns') continue;
    if (attr.localName === 'style') {
      attrs.style = attr.value;
      continue;
    }
    const target = attr.prefix === 'tools' ? tools : attrs;
    target[attr.localName] = resolve(attr.value, context);
  }
  return Object.assign(readStyle(attrs.textAppearance, context), attrs, tools);
}

// Decode color and geometry only. Never assign a project URL or raw CSS.
function drawable(key, context) {
  if (context.shapes.has(key)) return context.shapes.get(key);
  const source = context.resources[key];
  const shape = {};
  context.shapes.set(key, shape);
  if (source && typeof source === 'object') {
    shape.color = resolve(String(source.color ?? source.solid ?? ''), context);
    shape.radius = resolve(String(source.radius ?? ''), context);
  } else if (typeof source === 'string') {
    context.drawableBytes += source.length;
    if (context.drawableBytes > 256 * 1024) throw Error('Drawable resources are too large to preview.');
    try {
      const xml = parse(source);
      if (xml.localName !== 'shape') throw Error();
      shape.oval = attributes(xml, context).shape === 'oval';
      for (const child of xml.children) {
        const a = attributes(child, context);
        if (child.localName === 'solid') shape.color = a.color;
        if (child.localName === 'corners') shape.radius = a.radius;
        if (child.localName === 'stroke') shape.stroke = a;
        if (child.localName === 'gradient') shape.gradient = a;
      }
    } catch {
      context.notes.add('Unsupported drawable ' + key.slice(0, 64));
    }
  }
  return shape;
}

function background(s, value, tint, context) {
  const shape = value?.startsWith('@drawable/') ? drawable(value, context) : {};
  const fill = color(tint) || color(shape.color) || color(value);
  if (fill) s.backgroundColor = fill;
  if (shape.oval) s.borderRadius = '50%';
  else if (shape.radius) s.borderRadius = px(dim(shape.radius));
  const stroke = shape.stroke;
  if (color(stroke?.color)) s.border = px(dim(stroke.width)) + ' solid ' + color(stroke.color);
  const g = shape.gradient;
  if (!color(tint) && color(g?.startColor) && color(g.endColor)) {
    s.backgroundImage = `linear-gradient(${90 - dim(g.angle)}deg, ${color(g.startColor)}, ${color(g.endColor)})`;
  }
}

function edges(attrs, key) {
  const side = (name, axis, alias) =>
    dim(attrs[key + name] ?? (alias && attrs[key + alias]) ?? attrs[key + axis] ?? attrs[key]);
  return [
    side('Top', 'Vertical'), side('End', 'Horizontal', 'Right'),
    side('Bottom', 'Vertical'), side('Start', 'Horizontal', 'Left')
  ];
}

function alignment(gravity = '', vertical) {
  const tokens = gravity.split('|');
  if (tokens.includes('center') || tokens.includes(vertical ? 'center_vertical' : 'center_horizontal')) return 'center';
  if (vertical ? tokens.includes('bottom') : tokens.includes('right') || tokens.includes('end')) return 'end';
  if (vertical ? tokens.includes('top') : tokens.includes('left') || tokens.includes('start')) return 'start';
}

function size(value, margin) {
  if (value === 'match_parent' || value === 'fill_parent') return `calc(100% - ${margin}px)`;
  if (!value || value === 'wrap_content') return 'fit-content';
  return px(dim(value));
}

// Resolve one axis at a time, independent of XML declaration order. Read all
// sizes before writing positions. Width comes first so wrapped text reflows.
function positionAxis(group, vertical, context) {
  const {view, children, ids, padding, constraint} = group;
  const [first, last] = vertical ? [0, 2] : [3, 1];
  const axis = vertical ? 'Vertical' : 'Horizontal';
  const sizeKey = vertical ? 'height' : 'width';
  const position = vertical ? 'top' : 'left';
  const extent = vertical ? view.clientHeight : view.clientWidth;
  const start = padding[first], end = extent - padding[last];
  const sides = vertical ? [['Top'], ['Bottom']] : [['Start', 'Left'], ['End', 'Right']];
  const beside = vertical ? [['below'], ['above']] : [['toEndOf', 'toRightOf'], ['toStartOf', 'toLeftOf']];
  const results = new Map();
  const visiting = new Set();

  function target(ref, edge) {
    if (ref === 'parent') return edge ? end : start;
    const sibling = ids.get(ref.replace(/^@\+?id\//, ''));
    if (!sibling || visiting.has(sibling)) {
      context.notes.add(sibling ? 'Cyclic constraints approximated' : 'Missing target ' + ref.slice(0, 64));
      return;
    }
    return solve(sibling)[edge];
  }

  function anchor(a, edge) {
    if (!constraint) {
      if (a.layout_centerInParent === 'true' || a['layout_center' + axis] === 'true') {
        return target('parent', edge);
      }
      for (const name of sides[edge]) {
        if (a['layout_alignParent' + name] === 'true') return target('parent', edge);
        const align = a['layout_align' + name];
        if (align) return target(align, edge);
      }
      for (const name of beside[edge]) {
        if (a['layout_' + name]) return target(a['layout_' + name], 1 - edge);
      }
      return;
    }
    for (const from of sides[edge]) {
      for (const to of [0, 1]) {
        for (const name of sides[to]) {
          const ref = a[`layout_constraint${from}_to${name}Of`];
          if (ref) return target(ref, to);
        }
      }
    }
  }

  function solve(child) {
    if (results.has(child)) return results.get(child);
    visiting.add(child);
    const {view: node, a, m} = child;
    const value = a['layout_' + sizeKey];
    let length = vertical ? node.offsetHeight : node.offsetWidth;
    let low = anchor(a, 0), high = anchor(a, 1);
    const min = (low ?? start) + m[first], max = (high ?? end) - m[last];
    const stretch = constraint && /^0(?:dp|dip|px)?$/.test(value) && low != null && high != null;
    if (stretch || value === 'match_parent' || value === 'fill_parent') length = Math.max(0, max - min);
    const bias = clamp(a['layout_constraint' + axis + '_bias'] ?? 0.5);
    let offset = min;
    if (high != null) offset = low == null ? max - length : min + (max - min - length) * bias;
    if (node.dataset.view === 'Guideline') {
      length = 0;
      if ((a.orientation === 'vertical') !== vertical) {
        offset = a.layout_constraintGuide_end != null ? end - dim(a.layout_constraintGuide_end)
          : start + (dim(a.layout_constraintGuide_begin) || (end - start) * clamp(a.layout_constraintGuide_percent));
      }
    }
    visiting.delete(child);
    const bounds = [offset, offset + length];
    results.set(child, bounds);
    return bounds;
  }

  for (const child of children) solve(child);
  return () => {
    let wrap = start;
    for (const [{view: node, m, a}, [lo, hi]] of results) {
      node.style[position] = px(lo);
      node.style[sizeKey] = px(hi - lo);
      if (a.visibility !== 'gone') wrap = Math.max(wrap, hi + m[last]);
    }
    if (group.a['layout_' + sizeKey] === 'wrap_content') view.style[sizeKey] = px(wrap + padding[last]);
  };
}

function anchoredGroup(xml, view, a, context, depth) {
  const group = {
    view, a, padding: edges(a, 'padding'), constraint: view.dataset.view === 'ConstraintLayout',
    children: [], ids: new Map()
  };
  (context.groups[depth] ??= []).push(group);
  if (view.style.width === 'fit-content') view.style.width = '100%';
  for (const child of xml.children) {
    const entry = build(child, context, depth + 1);
    entry.view.style.position = 'absolute';
    entry.view.style.margin = '0';
    group.children.push(entry);
    if (entry.view.dataset.id) group.ids.set(entry.view.dataset.id, entry);
    view.append(entry.view);
  }
}

function widget(view, type, a, context) {
  const s = view.style;
  const checked = a.checked === 'true';
  const label = a.text || a.hint || a.title || '';
  const accent = color(a.buttonTint || a.progressTint || a.thumbTint || a.tint) || '#6750a4';
  s.setProperty('--accent', accent);
  switch (type) {
    case 'View':
    case 'Space':
    case 'Guideline':
      return;
    case 'Button':
    case 'ToggleButton':
      view.classList.add('bp-button');
      view.textContent = label || (checked ? a.textOn : a.textOff) || '';
      break;
    case 'EditText':
    case 'AutoCompleteTextView':
    case 'Spinner':
      view.classList.add('bp-input');
      view.textContent = label;
      if (!a.text) s.color = color(a.textColorHint) || '#716d79';
      if (type === 'Spinner') {
        s.justifyContent = 'space-between';
        view.append(element('span', '', '▾'));
      }
      break;
    case 'TextView':
      view.textContent = label;
      break;
    case 'Toolbar':
      s.alignItems = 'center';
      s.fontSize = '22px';
      s.minHeight = '56px';
      s.paddingInlineStart = a.padding ? '' : '16px';
      view.textContent = label;
      break;
    case 'CheckBox':
    case 'RadioButton':
    case 'Switch':
    case 'SwitchCompat': {
      const toggle = type.startsWith('Switch');
      const mark = element('span', 'bp-mark');
      view.classList.add('bp-choice');
      if (checked) mark.classList.add('bp-on');
      if (toggle) {
        mark.classList.add('bp-switch');
        view.append(label, mark);
      } else {
        if (type === 'RadioButton') mark.classList.add('bp-radio');
        else if (checked) mark.textContent = '✓';
        view.append(mark, label);
      }
      break;
    }
    case 'ProgressBar':
    case 'SeekBar': {
      s.alignItems = s.justifyContent = 'center';
      if (type === 'ProgressBar' && !a.style?.toLowerCase().includes('horizontal') &&
          (a.progress == null || a.indeterminate === 'true')) {
        view.append(element('div', 'bp-spinner'));
      } else {
        const progress = clamp(Number(a.progress ?? 40) / (Number(a.max) || 100));
        s.setProperty('--progress', progress * 100 + '%');
        s.minWidth = '48px';
        s.minHeight = type === 'SeekBar' ? '24px' : '5px';
        view.append(element('div', type === 'SeekBar' ? 'bp-bar bp-seek' : 'bp-bar'));
      }
      return;
    }
    case 'ImageView':
    case 'ImageButton':
    case 'FloatingActionButton': {
      const src = a.srcCompat || a.src;
      view.classList.add('bp-image');
      if (type === 'FloatingActionButton') {
        s.borderRadius = '16px';
        s.fontSize = '24px';
        if (!a.background && !a.backgroundTint) s.backgroundColor = '#eaddff';
        view.textContent = '+';
      } else if (src && (color(src) || context.resources[src] != null)) {
        background(s, src, a.tint, context);
      } else {
        view.append(element('div', 'bp-photo'));
        if (a.contentDescription) view.append(element('span', '', a.contentDescription));
      }
      return;
    }
    case 'RecyclerView':
    case 'ListView':
      s.flexDirection = 'column';
      s.overflowY = 'auto';
      for (let i = 1; i <= clamp(a.itemCount ?? 3, 12); i++) {
        view.append(element('div', 'bp-item', 'Item ' + i));
      }
      context.notes.add(type + ' uses sample rows');
      return;
    default:
      view.classList.add('bp-unknown');
      view.textContent = type;
      context.notes.add('Unsupported view · ' + type);
      return;
  }
  if (a.textSize) s.fontSize = px(clamp(dim(a.textSize), 256));
  if (color(a.textColor ?? a.titleTextColor) && (a.text || !a.hint)) s.color = color(a.textColor ?? a.titleTextColor);
  if (a.textStyle?.includes('bold')) s.fontWeight = 'bold';
  if (a.textStyle?.includes('italic')) s.fontStyle = 'italic';
  if (a.textAllCaps) s.textTransform = a.textAllCaps === 'true' ? 'uppercase' : 'none';
  if (a.singleLine === 'true' || a.maxLines === '1') s.whiteSpace = 'nowrap';
  if (a.fontFamily === 'monospace' || a.fontFamily === 'serif') s.fontFamily = a.fontFamily;
  const horizontal = alignment(a.textAlignment, false) || alignment(a.gravity, false);
  if (horizontal) s.textAlign = s.justifyContent = horizontal;
  const vertical = alignment(a.gravity, true);
  if (vertical) s.alignItems = vertical;
}

function build(xml, context, depth = 0) {
  if (++context.count > 500 || depth > 40) throw Error('Too many views or levels to preview.');
  const type = xml.localName.split('.').pop().replace(/^(AppCompat|Material)(?=[A-Z])/, '');
  const a = attributes(xml, context);
  const view = element('div', 'bp-view');
  const s = view.style;
  const m = edges(a, 'layout_margin');
  view.dataset.view = type;
  if (a.id) view.dataset.id = a.id.replace(/^@\+?id\//, '');
  s.margin = m.map(px).join(' ');
  s.width = size(a.layout_width, m[1] + m[3]);
  s.height = size(a.layout_height, m[0] + m[2]);
  if (Object.keys(a).some(k => k.startsWith('padding'))) s.padding = edges(a, 'padding').map(px).join(' ');
  if (a.visibility === 'gone') s.display = 'none';
  if (a.visibility === 'invisible') s.visibility = 'hidden';
  if (a.alpha != null || a.enabled === 'false') s.opacity = clamp(a.alpha ?? 1) * (a.enabled === 'false' ? 0.4 : 1);
  background(s, a.background, a.backgroundTint, context);
  for (const attr of ['minWidth', 'minHeight', 'maxWidth', 'maxHeight']) {
    if (a[attr]) s[attr] = px(dim(a[attr]));
  }
  if (a.elevation) {
    const z = clamp(dim(a.elevation), 24);
    s.boxShadow = `0 ${z / 2}px ${z * 1.5}px #0003`;
  }

  const scroll = ['ScrollView', 'HorizontalScrollView', 'NestedScrollView'].includes(type);
  const linear = type === 'LinearLayout' || type === 'RadioGroup' || scroll;
  const frame = ['FrameLayout', 'merge', 'CardView'].includes(type);
  if (type === 'merge') s.width = s.height = '100%';
  if (type === 'CardView') {
    view.classList.add('bp-card');
    if (a.cardCornerRadius) s.borderRadius = px(dim(a.cardCornerRadius));
    if (color(a.cardBackgroundColor)) s.backgroundColor = color(a.cardBackgroundColor);
  }
  if (scroll) s[type === 'HorizontalScrollView' ? 'overflowX' : 'overflowY'] = 'auto';
  if (type === 'RelativeLayout' || type === 'ConstraintLayout') {
    anchoredGroup(xml, view, a, context, depth);
  } else if (linear || frame) {
    const vertical = a.orientation === 'vertical' || (scroll && type !== 'HorizontalScrollView') ||
      (type === 'RadioGroup' && !a.orientation);
    if (frame) view.classList.add('bp-frame');
    else {
      s.flexDirection = vertical ? 'column' : 'row';
      s.justifyContent = alignment(a.gravity, !vertical) || 'start';
      s.alignItems = alignment(a.gravity, vertical) || 'start';
    }
    for (const child of xml.children) {
      const {view: node, a: attrs} = build(child, context, depth + 1);
      if (frame) {
        node.style.justifySelf = alignment(attrs.layout_gravity, false) || 'start';
        node.style.alignSelf = alignment(attrs.layout_gravity, true) || 'start';
      } else {
        node.style.flexGrow = clamp(attrs.layout_weight, 1000);
        node.style.alignSelf = alignment(attrs.layout_gravity, vertical) || 'auto';
      }
      view.append(node);
    }
  } else {
    widget(view, type, a, context);
  }
  return {view, a, m};
}

const devices = [[320, 568], [360, 720], [412, 892], [600, 960]];
const settings = new WeakMap();

function phoneControls(state, update) {
  const tools = element('div', 'bp-tools');
  const sizes = element('select', 'bp-size');
  sizes.setAttribute('aria-label', 'Preview dimensions in dp');
  for (const [width, height] of devices) {
    const label = state.landscape ? [height, width] : [width, height];
    sizes.append(element('option', '', label.join(' × ') + ' dp'));
  }
  sizes.selectedIndex = state.index;
  sizes.onchange = () => {
    state.index = sizes.selectedIndex;
    update('.bp-size');
  };
  const rotate = element('button', 'bp-rotate', 'Rotate');
  rotate.type = 'button';
  rotate.title = 'Rotate preview';
  rotate.onclick = () => {
    state.landscape = !state.landscape;
    update('.bp-rotate');
  };
  tools.append(sizes, rotate);
  return tools;
}

export function renderPreview(container, xml, resources = {}) {
  const root = element('div', 'br-preview');
  const stage = element('div', 'bp-stage');
  const state = settings.get(container) || {index: 1, landscape: false};
  settings.set(container, state);
  const [width, height] = devices[state.index];
  stage.style.setProperty('--w', px(state.landscape ? height : width));
  stage.style.setProperty('--h', px(state.landscape ? width : height));
  const context = {resources: resources || {}, count: 0, groups: [], notes: new Set(), shapes: new Map(), drawableBytes: 0};
  root.append(element('style', '', css));
  try {
    let layout = parse(xml);
    if (layout.localName === 'layout') layout = [...layout.children].find(node => node.localName !== 'data');
    if (!layout) throw Error('Add a root view to the layout.');
    if (['resources', 'manifest', 'shape', 'selector', 'vector', 'menu'].includes(layout.localName)) {
      throw Error('Open a layout XML file from res/layout to preview it.');
    }
    const {view} = build(layout, context);
    const phone = element('div', 'bp-phone');
    const display = element('div', 'bp-display');
    const status = element('div', 'bp-status', '9:41');
    status.append(element('span', '', '◢  ▰'));
    const screen = element('div', 'bp-screen');
    screen.append(view);
    display.append(status, screen, element('div', 'bp-nav'));
    phone.append(display);
    stage.append(phone);
    root.append(stage, phoneControls(state, focus => {
      renderPreview(container, xml, resources);
      container.querySelector(focus)?.focus({preventScroll: true});
    }));
    container.replaceChildren(root);
    context.groups.forEach(groups => {
      for (const vertical of [false, true]) {
        const writes = groups.map(group => positionAxis(group, vertical, context));
        for (const apply of writes) apply();
      }
    });
  } catch (error) {
    root.replaceChildren(root.firstChild);
    container.replaceChildren(root);
    context.notes.clear();
    context.notes.add(error.message);
  }
  if (context.notes.size) root.append(element('div', 'bp-note', [...context.notes].slice(0, 4).join(' · ')));
}
