// The owner's service log. Kept in this browser only: nothing is sent anywhere or stored in the repository.
const KEY = 'v50.servicelog.v1';
export const FIELDS = [['changed', 'Last changed', 'date'], ['cost', 'Cost (£)', 'text'], ['number', 'Part number', 'text'], ['due', 'Next due', 'date'], ['notes', 'Notes', 'area']];

const clean = (o) => {
  const out = {};
  if (!o || typeof o !== 'object') return out;
  for (const [id, e] of Object.entries(o)) {
    if (!e || typeof e !== 'object') continue;
    const x = {};
    for (const [k, , type] of FIELDS) {
      const v = typeof e[k] === 'string' ? e[k].slice(0, 500) : '';
      if (v && (type !== 'date' || /^\d{4}-\d{2}-\d{2}$/.test(v))) x[k] = v;
    }
    if (Object.keys(x).length) out[id] = x;
  }
  return out;
};

let data = {};
try { data = clean(JSON.parse(localStorage.getItem(KEY))); } catch { /* storage blocked or damaged */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; } };

export const entry = (id) => data[id] || {};
export const entries = () => Object.entries(data);
export function set(id, key, value) {
  const e = { ...data[id], [key]: value };
  if (!value) delete e[key];
  if (Object.keys(e).length) data[id] = e; else delete data[id];
  return save();
}

const day = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
export const nice = (iso) => iso ? new Date(iso + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
// 'over', 'soon' (within 30 days) or ''
export function dueState(iso) {
  if (!iso) return '';
  const left = (Date.parse(iso) - Date.parse(day())) / 864e5;
  return left < 0 ? 'over' : left <= 30 ? 'soon' : '';
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export const backup = () => download('v50-service-log-' + day() + '.json', JSON.stringify({ app: 'v50-service-log', entries: data }, null, 1), 'application/json');
// Restored entries replace those for the same part; other entries are kept.
export async function restore(file) {
  const o = JSON.parse(await file.text());
  if (o?.app !== 'v50-service-log') throw new Error('not a log backup');
  const add = clean(o.entries);
  Object.assign(data, add);
  if (!save()) throw new Error('storage blocked');
  return Object.keys(add).length;
}
// parts: [{id, system, name, specs, desc}]
export function downloadList(parts) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = [['System', 'Part', ...FIELDS.map((f) => f[1]), 'Specs', 'What it does']];
  for (const p of parts) {
    const e = entry(p.id);
    rows.push([p.system, p.name, ...FIELDS.map(([k]) => e[k]), Object.entries(p.specs || {}).map(([k, v]) => k + ': ' + v).join('; '), p.desc]);
  }
  download('v50-parts-list.csv', '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
}
