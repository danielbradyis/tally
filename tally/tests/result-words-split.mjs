// "Lead (scientific line)." as the Result page now writes it: "Lead. Scientific line." (job result-words, 2 Dec 2026; Daniel,
// 30 Nov 2026: a plain summary sentence first, then the scientific answer). Used by the tests whose expected text was a
// mockup's or an older page's blended sentence. MIT License, Copyright (c) 2026 Daniel Brady.
export function split(text) {
  const s = String(text), at = s.indexOf(' (');
  if (at < 0) return s;
  let depth = 0, end = -1;
  for (let i = at + 1; i < s.length; i++) { if (s[i] === '(') depth++; else if (s[i] === ')') { depth--; if (depth === 0) { end = i; break; } } }
  if (end < 0 || s[end + 1] !== '.') return s;
  const inner = s.slice(at + 2, end);
  return `${s.slice(0, at)}. ${inner.charAt(0).toUpperCase()}${inner.slice(1)}.${s.slice(end + 2)}`;
}
