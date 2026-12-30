import * as M from './model.js';

/* ---------- Backups ----------
   One ZIP per workspace (a Kingdom Hall project, or LDC inventory):
     <name>.csv      the same file "Send or receive" makes with "Everything", so any copy of the app can read it
     photos/*.jpg    each item's photo, named by its item number
     report.html     every item with its photo and details, to open on a computer and print
     backup.json     what is inside, so a backup can be restored with its photos
   ZIP entries are stored, not compressed: the photos are JPEGs already, and it keeps this small. */

const enc = new TextEncoder();

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// files: [{ name, data: Uint8Array | string }] -> Uint8Array
export function zip(files) {
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const head = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, time, 2], [12, date, 2], [14, crc, 4],
      [18, data.length, 4], [22, data.length, 4], [26, name.length, 2], [28, 0, 2]]
      .forEach(([o, v, n]) => n === 4 ? head.setUint32(o, v, true) : head.setUint16(o, v, true));
    const cen = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, time, 2], [14, date, 2], [16, crc, 4],
      [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2],
      [38, 0, 4], [42, offset, 4]]
      .forEach(([o, v, n]) => n === 4 ? cen.setUint32(o, v, true) : cen.setUint16(o, v, true));
    parts.push(new Uint8Array(head.buffer), name, data);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cenSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, cenSize, 4], [16, offset, 4], [20, 0, 2]]
    .forEach(([o, v, n]) => n === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true));
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

// Reads a ZIP (stored or deflated entries, so a backup that was re-zipped on a computer still opens).
export async function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let e = bytes.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That is not a backup file from this app.');
  const count = v.getUint16(e + 10, true);
  let p = v.getUint32(e + 16, true);
  const files = {};
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nlen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + size);
    if (method === 0) files[name] = raw;
    else if (method === 8) files[name] = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    p += 46 + nlen + xlen + clen;
  }
  return files;
}

const dataUrlBytes = url => {
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
};
export const bytesBase64 = b => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const photoName = a => `photos/${(a.assetId || a.id).replace(/[^A-Za-z0-9._-]+/g, '-')}.jpg`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Everything in the current workspace, with photos. Returns { name, bytes, items, photos, size }.
export function buildBackup() {
  const h = M.hall(), ex = M.buildExport('everything'), as = M.assets();
  const at = new Date().toISOString();
  const who = (M.S.meta.userName || '').trim();
  const d = new Date(at), two = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}`; // local time, as the coordinator reads it
  const base = ex.name.replace(/_everything_.*\.csv$/, '') + `_backup_${stamp}` + (who ? '_' + who.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '');
  const withPhoto = as.filter(a => a.photo?.startsWith('data:image'));
  const files = [{ name: ex.name, data: ex.text }];
  for (const a of withPhoto) files.push({ name: photoName(a), data: dataUrlBytes(a.photo) });
  files.push({ name: 'report.html', data: report(h, as, at, who) });
  files.push({
    name: 'backup.json',
    data: JSON.stringify({
      app: 'LDC Inventory', format: 1, made: at, by: who, workspace: { id: h.id, name: h.name, kind: h.kind === 'ldc' ? 'ldc' : 'project' },
      csv: ex.name, items: as.length, photos: Object.fromEntries(withPhoto.map(a => [a.id, photoName(a)])),
    }, null, 2),
  });
  const bytes = zip(files);
  return { name: base + '.zip', bytes, items: as.length, photos: withPhoto.length, size: bytes.length };
}

function report(h, as, at, who) {
  const ldc = h.kind === 'ldc';
  const title = ldc ? 'LDC inventory' : h.name;
  const card = a => {
    const st = M.assetState(a), extra = M.readExtra(a.extra);
    const rows = [['Item #', a.assetId], ['Make', a.brand], ['Model #', a.model], ['Serial #', a.serial], ['Quantity', a.qty],
      ['Condition', a.condition], [ldc ? 'Stored in' : 'Room', M.roomName(a.roomId)],
      ['Status', st.out ? `${st.out} out${st.where ? ' · ' + st.where : ''}` : 'Here'], ...extra, ['Notes', a.notes]]
      .filter(([, v]) => v !== '' && v != null);
    return `<article>${a.photo ? `<img src="${photoName(a)}" alt="">` : '<div class="nophoto">No photo</div>'}
      <div><h2>${esc(a.name)}</h2><dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div></article>`;
  };
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · inventory ${new Date(at).toLocaleDateString('en-CA')}</title>
<style>
  body { font: 15px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #1d232b; margin: 0 auto; max-width: 900px; padding: 24px; }
  header { border-bottom: 2px solid #1d232b; margin-bottom: 18px; padding-bottom: 10px; }
  h1 { font-size: 26px; margin: 0; } header p { margin: 4px 0 0; color: #5b6573; }
  article { display: grid; grid-template-columns: 180px 1fr; gap: 18px; padding: 16px 0; border-bottom: 1px solid #d9dde3; break-inside: avoid; }
  img, .nophoto { width: 180px; height: 180px; object-fit: cover; border-radius: 8px; background: #eef0f3; }
  .nophoto { display: grid; place-items: center; color: #8a93a0; font-size: 13px; }
  h2 { font-size: 18px; margin: 0 0 8px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0; }
  dt { color: #5b6573; } dd { margin: 0; overflow-wrap: anywhere; }
  @media (max-width: 560px) { article { grid-template-columns: 1fr; } img, .nophoto { width: 100%; height: 220px; } }
  @media print { body { padding: 0; } }
</style></head><body>
<header><h1>${esc(title)}</h1><p>${as.length} item${as.length === 1 ? '' : 's'} · backed up ${new Date(at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}${who ? ' by ' + esc(who) : ''}</p></header>
${as.map(card).join('\n')}
</body></html>`;
}

// Reads a backup ZIP. Returns the import plan for its CSV plus the photos it holds, without saving anything.
export async function readBackup(bytes) {
  const files = await unzip(bytes);
  const info = files['backup.json'] ? JSON.parse(new TextDecoder().decode(files['backup.json'])) : null;
  const csvName = info?.csv && files[info.csv] ? info.csv : Object.keys(files).find(n => n.toLowerCase().endsWith('.csv') && !n.includes('/'));
  if (!csvName) throw new Error('That backup has no inventory list in it.');
  const plan = M.analyzeImport(new TextDecoder().decode(files[csvName]));
  if (plan.kind !== 'app') throw new Error('That is not a backup file from this app.');
  const photos = {};
  for (const [id, path] of Object.entries(info?.photos || {})) if (files[path]) photos[id] = files[path];
  return { plan, photos, info, csvName };
}

// Adds the backup's list, then gives photos to items that have none here (photos on this device are kept).
export async function applyBackup({ plan, photos }, fileName) {
  const changes = await M.applyImport(plan, fileName);
  let added = 0;
  for (const [id, b] of Object.entries(photos)) {
    const a = M.byId('assets', id);
    if (a && !a.photo) { await M.savePhoto(a, 'data:image/jpeg;base64,' + bytesBase64(b)); added++; }
  }
  return { changes, photos: added };
}

export const lastBackup = () => M.S.meta['backup:' + M.hall()?.id] || null;
export const markBackedUp = b => M.setMeta('backup:' + M.hall().id, { at: new Date().toISOString(), name: b.name, items: b.items, photos: b.photos });
