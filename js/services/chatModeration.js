// Chat Moderation, Anti-Spam, Anti-Impersonation & Content Filter
import { checkRateLimit, recordViolation } from './antiCheat.js';

const BLOCKED_LINK_RE = /(https?:\/\/|www\.|discord\.gg|t\.me\/|bit\.ly|tinyurl\.com|napthe|hack\s*vang|lua\s*dao)/i;
const PROFANITY_RE = /\b(dm|đm|dcm|đcm|vcl|vl|cc|cl|cmm|ngu\s*loz|oc\s*cho|chó\s*đẻ|fuck|shit|bitch|asshole|scam)\b/giu;
const RESERVED_SYSTEM_NAMES = new Set(['admin', 'gm', 'mod', 'moderator', 'thiên đạo', 'thien dao', 'hệ thống', 'he thong', 'system']);

const lastMessagesByUser = new Map();

export function sanitizeSenderName(senderName, senderId = '') {
  if (senderId === 'system') return String(senderName || 'Thiên Đạo').slice(0, 40);
  const clean = String(senderName || 'Tu Sĩ')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, 32) || 'Tu Sĩ';
  if (RESERVED_SYSTEM_NAMES.has(clean.toLowerCase())) {
    recordViolation(senderId || clean, 'chat_impersonation', clean);
    return `Tu Sĩ_${String(senderId || '0000').slice(-4)}`;
  }
  return clean;
}

export function moderateChatMessage({
  senderId = 'guest',
  senderName = 'Tu Sĩ',
  channel = 'world',
  text = '',
  hasItemCard = false,
  skipRateLimit = false,
}) {
  const isSystem = senderId === 'system';
  const safeSender = sanitizeSenderName(senderName, senderId);
  const safeChannel = isSystem
    ? (['world', 'trade', 'system', 'rumor'].includes(channel) ? channel : 'system')
    : (['world', 'trade'].includes(channel) ? channel : 'world');

  let clean = String(text || '')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/(.)\1{5,}/gu, '$1$1$1')
    .trim()
    .slice(0, 200);

  if (!clean && !hasItemCard) {
    return { ok: false, error: 'Nội dung tin nhắn không được để trống.' };
  }

  if (!isSystem && clean && BLOCKED_LINK_RE.test(clean)) {
    recordViolation(senderId, 'chat_blocked_link', clean.slice(0, 80));
    return { ok: false, error: 'Không được phép gửi đường dẫn lạ hoặc nội dung quảng cáo/lừa đảo.' };
  }

  if (!isSystem && !skipRateLimit) {
    if (!checkRateLimit(`chat_post:${senderId}`, 1, 1800)) {
      return { ok: false, error: 'Bạn nhắn quá nhanh — vui lòng đợi ~2 giây giữa mỗi tin.' };
    }
    const prev = lastMessagesByUser.get(senderId);
    const now = Date.now();
    if (prev && prev.text === clean && clean && now - prev.ts < 20000) {
      return { ok: false, error: 'Không gửi lặp lại cùng một tin nhắn liên tiếp.' };
    }
    lastMessagesByUser.set(senderId, { text: clean, ts: now });
  }

  if (!isSystem && clean) {
    clean = clean.replace(PROFANITY_RE, '***');
  }

  return {
    ok: true,
    channel: safeChannel,
    sender: safeSender,
    text: clean,
  };
}

export function resetChatModerationState() {
  lastMessagesByUser.clear();
}
