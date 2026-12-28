export async function readDocument(file) {
  if (!file?.size || file.size > 5_000_000) throw Error('Choose a file of up to 5 MB.');
  let text;
  if (/\.docx$/i.test(file.name)) {
    const { unzipSync, strFromU8 } = await import('fflate');
    const entry = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: part => part.name === 'word/document.xml' && part.originalSize < 3_000_000,
    })['word/document.xml'];
    if (!entry) throw Error('Cannot read the document.');
    const xml = new DOMParser().parseFromString(strFromU8(entry), 'application/xml');
    text = Array.from(xml.getElementsByTagName('w:p'), p =>
      Array.from(p.getElementsByTagName('w:t'), t => t.textContent).join('')).join('\n');
  } else if (/\.(txt|md)$/i.test(file.name)) text = await file.text();
  if (!text?.trim() || /[\0\uFFFD]/.test(text) || text.length > 100_000) throw Error('Use DOCX or plain text.');
  return text.trim();
}

export function points(text) {
  return text.split(/\n+|[•●]|(?<=[.!?;])\s+/)
    .map(line => line.trim().replace(/^[-*]\s+/, ''))
    .filter(line => line && !line.endsWith(':'));
}

// Keep the input within the small model's context. All excerpts are original lines.
export function relevantLines(text, point) {
  const words = new Set(point.toLowerCase().match(/[\p{L}\d+#]{3,}/gu) ?? []);
  const lines = text.split(/\n+|(?<=[.!?;])\s+/).map(line => line.trim()).filter(Boolean);
  return lines.map((line, i) => ({
    line: line.slice(0, 400), i,
    score: (line.toLowerCase().match(/[\p{L}\d+#]{3,}/gu) ?? []).filter(word => words.has(word)).length,
  })).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, 14).map(x => x.line).join('\n').slice(0, 2400);
}
