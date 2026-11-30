// Turn a slide deck, Word file or text file into notes the Quick Add paste step understands.
import JSZip from 'jszip';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const runs = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}(?:\s[^>]*)?>([^<]*)</${tag}>`, 'g'))].map((m) => unxml(m[1])).join('');

/** PowerPoint: each slide's title becomes a lesson, its text lines become bullets. */
export async function pptxToHtml(buf: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml/)![1]) - Number(b.match(/(\d+)\.xml/)![1]));
  let html = '';
  for (const n of slides) {
    const xml = await zip.files[n].async('string');
    const paras = [...xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>|<a:p\s[^>]*>([\s\S]*?)<\/a:p>/g)].map((m) => ({ text: runs(m[1] ?? m[2] ?? '', 'a:t').replace(/\s+/g, ' ').trim(), lvl: Number((m[0].match(/lvl="(\d)"/) ?? [])[1] ?? 0) })).filter((p) => p.text);
    if (!paras.length) continue;
    const [title, ...rest] = paras;
    html += `<h1>${esc(title.text)}</h1>`;
    if (rest.length) html += `<ul>${rest.map((p) => `<li>${esc(p.text)}</li>`).join('')}</ul>`;
  }
  return html;
}

/** Word: headings stay headings, other paragraphs stay paragraphs, list paragraphs become bullets. */
export async function docxToHtml(buf: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const xml = (await zip.file('word/document.xml')?.async('string')) ?? '';
  let html = '';
  let list = false;
  for (const m of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const p = m[0];
    const text = runs(p, 'w:t').replace(/\s+/g, ' ').trim();
    const isList = /<w:numPr>/.test(p);
    if (list && !isList) html += '</ul>';
    if (!text) {
      list = list && isList;
      continue;
    }
    const style = (p.match(/<w:pStyle w:val="([^"]+)"/) ?? [])[1] ?? '';
    const bold = /<w:b\/>|<w:b w:val="(1|true)"/.test(p) && !/<w:b w:val="(0|false)"/.test(p);
    if (/^Heading[12]|^Title/i.test(style)) html += `<h1>${esc(text)}</h1>`;
    else if (/^Heading[3-6]/i.test(style)) html += `<h3>${esc(text)}</h3>`;
    else if (isList) {
      if (!list) html += '<ul>';
      html += `<li>${esc(text)}</li>`;
      list = true;
      continue;
    } else html += `<p>${bold && text.length < 60 ? `<b>${esc(text)}</b>` : esc(text)}</p>`;
    list = false;
  }
  if (list) html += '</ul>';
  return html;
}

export async function fileToNotes(file: File): Promise<{ html?: string; text?: string }> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pptx')) return { html: await pptxToHtml(await file.arrayBuffer()) };
  if (name.endsWith('.docx')) return { html: await docxToHtml(await file.arrayBuffer()) };
  return { text: await file.text() };
}
