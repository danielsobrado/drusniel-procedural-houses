const GAP = 6;
const RATIO = 1.6;

const escape = (text) => text.replace(/[&<>"]/gu, (sign) => `&#${sign.charCodeAt(0)};`);

/**
 * One picture made of several.
 *
 * @param {{ data: Buffer, label?: string }[][]} rows pictures side by side, row under row
 * @param {number} width
 */
export function sheetHtml(rows, width) {
  const body = rows.map((row) => {
    const each = (width - GAP * (row.length - 1)) / row.length;
    return `<div>${row.map(({ data, label }) => `<figure style="width:${each}px;height:${Math.round(each / RATIO)}px">
      <img src="data:image/jpeg;base64,${data.toString('base64')}">${label ? `<figcaption>${escape(label)}</figcaption>` : ''}</figure>`).join('')}</div>`;
  }).join('');
  return `<!doctype html><style>
    body{margin:0;background:#0d0d0f;display:grid;gap:${GAP}px;width:${width}px}div{display:flex;gap:${GAP}px}
    figure{margin:0;position:relative;overflow:hidden;flex:none}img{width:100%;height:100%;object-fit:cover;display:block}
    figcaption{position:absolute;left:10px;bottom:10px;padding:4px 10px;border-radius:4px;background:#000a;color:#fff;font:600 15px system-ui}
  </style>${body}`;
}
