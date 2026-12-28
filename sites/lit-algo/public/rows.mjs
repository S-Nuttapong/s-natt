export const limit = 5 * 1024 * 1024;

// Preserve physical line numbers even when a quoted value spans lines.
function parse(text, header) {
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows = [];
  let fields = [],
    field = "",
    quoted = false,
    closed = false,
    line = 1,
    start = 1,
    delimiter;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        if (c === "\n") line++;
        field += c;
      }
    } else if (
      c === "\n" ||
      (delimiter ? c === delimiter : ",;\t".includes(c))
    ) {
      fields.push(field.trim().toLowerCase());
      closed = false;
      field = "";
      if (c !== "\n") {
        delimiter = c;
        continue;
      }
      if (fields.length > 1 || fields[0]) {
        if (header) header = false;
        else rows.push({ fields, line: start });
      }
      fields = [];
      start = ++line;
    } else if (c === '"' && !field.trim() && !closed) quoted = true;
    else if (closed && c.trim())
      throw Error(`Unexpected text after a quote on line ${line}.`);
    else field += c;
  }
  if (quoted) throw Error(`Unclosed quote on line ${start}.`);
  if (!rows.length)
    throw Error("Add data rows in both boxes. Check the header option too.");
  return rows;
}

// Intern prefixes and suffixes. A matching pair at the same column means
// every other field agrees. No pairwise scan or ambiguous joined keys.
function index(rows) {
  const exact = new Map(),
    parts = new Map(),
    variants = new Map();
  function id(parent, value, create) {
    const key = parent + ":" + value;
    if (create && !parts.has(key)) parts.set(key, parts.size + 1);
    return parts.get(key);
  }
  function visit({ fields, line }, create) {
    const before = [0];
    for (const value of fields) before.push(id(before.at(-1), value, create));
    const key = before.at(-1);
    if (create) exact.set(key, line);
    else if (exact.has(key)) return { training: exact.get(key), exact: true };
    if (fields.length < 3) return;
    let after = 0;
    for (let i = fields.length - 1; i >= 0; i--) {
      const pair = before[i] + ":" + after;
      if (create) variants.set(pair, line);
      else if (variants.has(pair))
        return { training: variants.get(pair), exact: false };
      after = id(after, fields[i], create);
    }
  }
  for (const row of rows) visit(row, true);
  return (row) => visit(row, false);
}

export async function check({ inputs, header }) {
  const [a, b] = await Promise.all(
    inputs.map(async (input) => {
      const blob = typeof input === "string" ? new Blob([input]) : input;
      if (blob.size > limit)
        throw Error("Each file or paste must be 5 MB or smaller.");
      return parse(await blob.text(), header);
    }),
  );
  const find = index(a);
  let copies = 0,
    near = 0;
  const matches = [];
  for (const row of b) {
    const match = find(row);
    if (!match) continue;
    if (match.exact) copies++;
    else near++;
    if (matches.length < 100)
      matches.push({
        ...match,
        test: row.line,
        text: row.fields.join(", ").slice(0, 240),
      });
  }
  return { copies, near, matches, total: b.length };
}
