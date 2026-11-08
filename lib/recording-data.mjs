/** Record structure and visible labels, never form values or URL credentials. */
export function scrubText(value) {
  return String(value ?? '')
    .replace(/https?:\/\/[^\s"'<>]+/g, raw => { try { const url = new URL(raw); return url.origin + url.pathname; } catch { return '[url]'; } })
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/(?:\+7|\b[78])[\s().-]*\d{3}[\s().-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}\b/g, '[phone]')
    .replace(/\b(?:Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redacted]')
    .replace(/\b(?:sk-proj-|ghp_|github_pat_)[A-Za-z0-9_-]+/g, '[token]');
}
export function safeUrl(value) {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? scrubText(url.origin + url.pathname) : url.protocol === 'about:' ? 'about:blank' : '[non-http-url]'; }
  catch { return '[invalid-url]'; }
}
export function scrubStructure(value, depth = 0) {
  if (depth > 12) return '[depth-limit]';
  if (typeof value === 'string') return scrubText(value).slice(0, 30000);
  if (typeof value === 'boolean' || typeof value === 'number' || value === null) return value;
  if (Array.isArray(value)) return value.slice(0, 300).map(v => scrubStructure(v, depth + 1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([k]) => !/^(value|password|token|cookie|authorization|headers|body)$/i.test(k)).map(([k, v]) => [k, /url|href/i.test(k) && typeof v === 'string' ? safeUrl(v) : scrubStructure(v, depth + 1)]));
  return null;
}
