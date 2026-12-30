// Only create known HTML elements. Project markup stays in a detached XML document.
const css = `
.br-preview {
  display:flex; flex-direction:column; width:100%; height:100%; min-height:240px;
  font:12px/1.35 system-ui,sans-serif; color:inherit; overflow:hidden;
}
.br-preview .bp-stage {
  container-type:size; position:relative; flex:1; min-height:200px;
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
.br-preview .bp-unknown {
  background:#8796ac1c; border:1px dashed #8796ac; padding:6px; color:#697589;
}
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
  const match = /^(-?(?:\d+\.?\d*|\.\d+))(?:dp|dip|sp|px)?$/.exec(value);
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
  const attrs = readStyle(xml.getAttribute('style'), context);
  const tools = Object.create(null);
  for (const attr of xml.attributes) {
    if (attr.prefix === 'xmlns' || attr.name === 'xmlns') continue;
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

function build(xml, context, depth = 0) {
  if (++context.count > 500 || depth > 40) throw Error('Too many views or levels to preview.');
  const type = xml.localName.split('.').pop();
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
  if (a.alpha != null) s.opacity = clamp(a.alpha);
  background(s, a.background, a.backgroundTint, context);
  for (const attr of ['minWidth', 'minHeight', 'maxWidth', 'maxHeight']) {
    if (a[attr]) s[attr] = px(dim(a[attr]));
  }
  if (a.elevation) {
    const z = clamp(dim(a.elevation), 24);
    s.boxShadow = `0 ${z / 2}px ${z * 1.5}px #0003`;
  }

  const linear = type === 'LinearLayout';
  const frame = type === 'FrameLayout' || type === 'merge';
  if (linear || frame) {
    const vertical = a.orientation === 'vertical';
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
  } else if (['Button', 'TextView', 'EditText'].includes(type)) {
    if (type === 'Button') view.classList.add('bp-button');
    view.textContent = a.text || a.hint || '';
    if (a.textSize) s.fontSize = px(clamp(dim(a.textSize), 256));
    if (color(a.textColor)) s.color = color(a.textColor);
    if (a.textStyle?.includes('bold')) s.fontWeight = 'bold';
    if (a.textStyle?.includes('italic')) s.fontStyle = 'italic';
    if (a.textAllCaps) s.textTransform = a.textAllCaps === 'true' ? 'uppercase' : 'none';
    const horizontal = alignment(a.gravity, false);
    if (horizontal) s.textAlign = s.justifyContent = horizontal;
    s.alignItems = alignment(a.gravity, true) || '';
  } else {
    view.classList.add('bp-unknown');
    view.textContent = type;
    context.notes.add('Unsupported view · ' + type);
  }
  return {view, a};
}

export function renderPreview(container, xml, resources = {}) {
  const root = element('div', 'br-preview');
  const stage = element('div', 'bp-stage');
  stage.style.setProperty('--w', '360px');
  stage.style.setProperty('--h', '720px');
  const context = {resources: resources || {}, count: 0, notes: new Set(), shapes: new Map(), drawableBytes: 0};
  root.append(element('style', '', css));
  try {
    const {view} = build(parse(xml), context);
    const phone = element('div', 'bp-phone');
    const display = element('div', 'bp-display');
    const status = element('div', 'bp-status', '9:41');
    status.append(element('span', '', '◢  ▰'));
    const screen = element('div', 'bp-screen');
    screen.append(view);
    display.append(status, screen, element('div', 'bp-nav'));
    phone.append(display);
    stage.append(phone);
    root.append(stage);
  } catch (error) {
    context.notes.clear();
    context.notes.add(error.message);
  }
  if (context.notes.size) root.append(element('div', 'bp-note', [...context.notes].slice(0, 4).join(' · ')));
  container.replaceChildren(root);
}
