// 根据 schema 生成参数控件（颜色 / 滑杆 / 下拉 / 开关）
// 版式：标签 + 控件 + 可直接编辑的数值。
import { h, icon, clamp } from './dom.js';

const pct = (v, min, max) => {
  if (!(max > min)) return 0;
  return Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100));
};

function styleRange(input, v, min, max) {
  input.style.setProperty('--p', pct(v, min, max).toFixed(2) + '%');
}

function decimalPlaces(value) {
  const [coefficient, exponent = '0'] = Number(value).toString().toLowerCase().split('e');
  return Math.max(0, (coefficient.split('.')[1]?.length || 0) - Number(exponent));
}

function normalizeNumeric(value, f, step) {
  let x = value;
  if (f.type === 'int') x = Math.round(x);
  else if (step > 0) {
    const steps = Math.round((x - f.min) / step + 1e-9);
    const places = Math.min(12, Math.max(decimalPlaces(f.min), decimalPlaces(step)) + 2);
    x = Number((f.min + steps * step).toFixed(places));
  }
  return clamp(x, f.min, f.max);
}

/**
 * @param root     容器
 * @param schema   [{ key, label, type, min, max, step, options, hint }]
 * @param values   当前值
 * @param onChange (key, value, live) => void，live 为连续拖动的颜色或滑杆
 * @param defaults 用于比较和逐项恢复的原始参数
 * @returns { set(key, value) } 供"重置 / 随机"时回写控件
 */
export function buildControls(root, schema, values, onChange, defaults = values) {
  const refs = new Map();
  root.replaceChildren();

  function set(key, val) {
    const r = refs.get(key);
    if (!r) return;
    r.current = val;
    r.mark(val);
    const { f, a, b } = r;
    if (f.type === 'bool') { a.querySelector('input').checked = !!val; return; }
    a.value = val;
    if (b && key !== 'seed') b.value = val;
    if (a.type === 'range') styleRange(a, val, f.min, f.max);
  }

  for (const f of schema) {
    const v = values[f.key];
    const initial = defaults[f.key];
    const fallback = f.type === 'bool' ? (initial ? '开启' : '关闭')
      : f.type === 'select' ? f.options.find(([value]) => value === initial)?.[1] : initial;
    const row = h('div', { class: `ctl ctl-${f.type}` });
    const undo = `将${f.label}恢复为${fallback}`;
    const label = h('button', { class: 'ctl-label', type: 'button' }, f.label, icon('reset'));
    row.append(label);
    let changed;
    const mark = value => {
      const edited = f.type === 'color' ? String(value).toLowerCase() !== initial.toLowerCase() : value !== initial;
      if (edited === changed) return;
      changed = edited;
      row.classList.toggle('modified', edited);
      label.disabled = !edited;
      label.title = edited ? [f.hint, undo].filter(Boolean).join('；') : f.hint || f.label;
      label.setAttribute('aria-label', edited ? undo : f.label + '（默认）');
    };
    mark(v);
    const ref = { f, a: null, b: null, current: v, mark };
    const emit = (val, live = false) => { ref.current = val; mark(val); onChange(f.key, val, live); };
    let a, b;
    label.addEventListener('click', () => {
      set(f.key, initial);
      onChange(f.key, initial, false);
      (f.type === 'bool' ? a.querySelector('input') : a).focus({ preventScroll: true });
    });

    if (f.type === 'color') {
      a = h('input', { type: 'color', value: v, 'aria-label': f.label });
      b = h('input', { type: 'text', class: 'ctl-num', value: v, spellcheck: false, maxLength: 7, 'aria-label': f.label + ' 十六进制' });
      a.addEventListener('input', () => { b.value = a.value; emit(a.value, true); });
      b.addEventListener('change', () => {
        let s = b.value.trim();
        if (!s.startsWith('#')) s = '#' + s;
        if (/^#[0-9a-f]{6}$/i.test(s)) { a.value = s.toLowerCase(); b.value = a.value; emit(a.value); }
        else b.value = a.value;
      });
      b.addEventListener('focus', () => b.select());
      row.append(a, b);
    } else if (f.type === 'range' || f.type === 'int') {
      const step = f.step ?? (f.type === 'int' ? 1 : 0.01);
      if (f.key === 'seed') {
        // 种子：数字框 + 掷骰子
        a = h('input', { type: 'number', class: 'ctl-num', min: f.min, max: f.max, step: 1, value: v, 'aria-label': f.label });
        b = h('button', { class: 'dice', type: 'button', title: '随机种子', text: '随机' });
        a.addEventListener('change', () => {
          const raw = a.value.trim();
          const input = raw ? Number(raw) : NaN;
          const x = clamp(Math.round(Number.isFinite(input) ? input : ref.current), f.min, f.max);
          a.value = x;
          emit(x);
        });
        b.addEventListener('click', () => {
          const x = Math.floor(Math.random() * (f.max - f.min + 1)) + f.min;
          a.value = x;
          emit(x);
        });
        row.append(a, b);
      } else {
        a = h('input', { type: 'range', min: f.min, max: f.max, step, value: v, 'aria-label': f.label });
        b = h('input', { type: 'number', class: 'ctl-num', min: f.min, max: f.max, step, value: v, 'aria-label': f.label + ' 数值' });
        styleRange(a, v, f.min, f.max);
        a.addEventListener('input', () => {
          const x = normalizeNumeric(Number(a.value), f, step);
          a.value = x;
          b.value = x;
          styleRange(a, x, f.min, f.max);
          emit(x, true);
        });
        b.addEventListener('change', () => {
          const raw = b.value.trim();
          let x = raw ? Number(raw) : NaN;
          if (!Number.isFinite(x)) x = ref.current;
          x = normalizeNumeric(x, f, step);
          b.value = x;
          a.value = x;
          styleRange(a, x, f.min, f.max);
          emit(x);
        });
        b.addEventListener('focus', () => b.select());
        row.append(a, b);
      }
    } else if (f.type === 'select') {
      a = h('select', { 'aria-label': f.label }, ...f.options.map(([val, label]) => h('option', { value: val, selected: val === v }, label)));
      a.addEventListener('change', () => emit(a.value));
      row.append(a);
    } else if (f.type === 'bool') {
      const box = h('input', { type: 'checkbox', checked: !!v, 'aria-label': f.label });
      box.addEventListener('change', () => emit(box.checked));
      a = h('label', { class: 'switch' }, box, h('span', { class: 'switch-track', 'aria-hidden': 'true' }));
      row.append(a);
    }
    ref.a = a; ref.b = b;
    refs.set(f.key, ref);
    root.append(row);
  }

  return { set };
}
