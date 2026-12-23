// Canonical HTML Escaping & User-Input XSS Sanitizer for Đấu Tu Đại Lục
// Always escape ALL user-entered strings (character name, sect name/slogan, chat, market) before innerHTML!

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(input) {
  if (input == null) return '';
  return String(input).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}

export function sanitizeUserText(input, maxLen = 160) {
  if (input == null) return '';
  let clean = String(input)
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    .replace(/(javascript|vbscript|data)\s*:/gi, '')
    .trim();
  const cap = Math.max(1, Number(maxLen) || 160);
  if (clean.length > cap) clean = clean.slice(0, cap);
  return clean;
}

export function sanitizeEntityName(input, fallback = 'Tu Sĩ', maxLen = 36) {
  const clean = sanitizeUserText(input, maxLen);
  return clean || fallback;
}
