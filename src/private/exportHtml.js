// Private notes: the page that leaves the app (BOOM-70). Pure, no imports, so
// a node test can read exactly what would be printed.
//
// Everything a card holds is text the owner typed. It is escaped before it
// goes anywhere near markup, and the page carries no script, link or image.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
const lines = (s) => esc(s).replace(/\r?\n/g, '<br>')

// "9–10" reads as "age 9–10" when the field is called Age; "around 11"
// already reads on its own. The same rule the lists use.
export function exportOrderLine(label, text) {
  if (!text) return ''
  return label && /^\d/.test(text) ? `${label.toLowerCase()} ${text}` : text
}

// What one card contributes: the line under its title.
export function exportMeta(card, orderLabel) {
  return [exportOrderLine(orderLabel, card.order_text), ...(card.labels || [])].filter(Boolean).join(' · ')
}

const STYLE = [
  'body{font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:12pt;line-height:1.45;color:#000;margin:0}',
  'h1{font-size:18pt;margin:0 0 4pt}',
  '.when{font-size:10pt;color:#555;margin:0 0 16pt}',
  'h2{font-size:13pt;margin:20pt 0 8pt;padding-bottom:3pt;border-bottom:1px solid #999}',
  '.card{margin:0 0 12pt;page-break-inside:avoid}',
  '.t{font-weight:bold}',
  '.m{font-size:10.5pt;color:#444}',
  '.n{margin-top:4pt}',
  '.none{color:#555}',
].join('')

// data is the export route's reply: { name, order_label, sections: [{ name, cards }] }.
export function buildExportHtml(data, { printedOn = '' } = {}) {
  const sections = (data?.sections || []).map(section => {
    const cards = section.cards.map(card => {
      const meta = exportMeta(card, data.order_label)
      return '<div class="card">'
        + `<div class="t">${esc(card.title)}</div>`
        + (meta ? `<div class="m">${esc(meta)}</div>` : '')
        + (card.description ? `<div>${lines(card.description)}</div>` : '')
        + (card.notes ? `<div class="n">${lines(card.notes)}</div>` : '')
        + '</div>'
    }).join('')
    return `<h2>${esc(section.name)}</h2>${cards || '<p class="none">Nothing here.</p>'}`
  }).join('')
  return '<!doctype html><html><head><meta charset="utf-8">'
    + `<style>${STYLE}</style></head><body>`
    + `<h1>${esc(data?.name)}</h1>`
    + (printedOn ? `<p class="when">${esc(printedOn)}</p>` : '')
    + sections
    + '</body></html>'
}
