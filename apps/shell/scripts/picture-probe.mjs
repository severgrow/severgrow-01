// page-side: is the picture whole once decoded? (rows whose pixels are empty)
export const decoded = async (gpu) => {
  const url = document.querySelector('.fa-painted-ground').getAttribute('href');
  const i = new Image(); i.src = url; await i.decode();
  const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight });
  const g = c.getContext('2d', { willReadFrequently: !gpu }); g.drawImage(i, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; const rows = [];
  for (let y = 0; y < c.height; y++) { let e = 0; for (let x = 0; x < c.width; x += 4) if (d[(y * c.width + x) * 4 + 3] === 0) e++; if (e) { const l = rows.at(-1); if (l && l[1] === y - 1 && l[2] === e) l[1] = y; else rows.push([y, y, e]); } }
  return { url: url.split('/').pop(), size: `${c.width}x${c.height}`, emptyRows: rows.slice(0, 12) };
};
export const lay = async (how) => {
  document.getElementById('probe-pic')?.remove(); if (!how) return null;
  const url = document.querySelector('.fa-painted-ground').getAttribute('href');
  const i = new Image(); i.src = url; await i.decode(); let e = i;
  if (how === 'canvas') { e = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }); e.getContext('2d', { willReadFrequently: true }).drawImage(i, 0, 0); }
  if (how === 'png') { const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }); c.getContext('2d', { willReadFrequently: true }).drawImage(i, 0, 0); e = new Image(); e.src = URL.createObjectURL(await new Promise((ok) => c.toBlob(ok, 'image/png'))); await e.decode(); }
  if (how === 'half') { const c = Object.assign(document.createElement('canvas'), { width: 550, height: 606 }); c.getContext('2d', { willReadFrequently: true }).drawImage(i, 0, 0, 550, 606); e = new Image(); e.src = URL.createObjectURL(await new Promise((ok) => c.toBlob(ok, 'image/png'))); await e.decode(); }
  e.id = 'probe-pic'; e.style.cssText = 'position:fixed;left:0;top:150px;width:100vw;height:auto;z-index:2147483647'; document.body.append(e);
  const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom];
};
