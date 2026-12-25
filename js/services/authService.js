// Async Auth Service — 100% ONLINE-ONLY & STRICT RAM-ONLY SESSION
// Zero Guest/Offline play, zero persistent login/token/user storage in localStorage/sessionStorage/cookies.

const LEGACY_AUTH_STORAGE_KEYS = [
  'dtdl_session_v1',
  'dtdl_cloud_token_v1',
  'dtdl_cloud_token_owner_v1',
  'dtdl_cloud_mig_hint_v1',
  'dtdl_active_slot_v1',
  'dtdl_users_v1',
];

let _ramSession = null;
const _ramOnlyTestUsers = []; // In-memory only for isolated Node unit tests (NEVER touches localStorage!)

export function purgeLegacyAuthStorage() {
  for (const k of LEGACY_AUTH_STORAGE_KEYS) {
    try { if (typeof localStorage !== 'undefined') localStorage.removeItem(k); } catch {}
    try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(k); } catch {}
  }
}

export function setRamSessionUser(user) {
  if (!user || !user.id) {
    _ramSession = null;
    return;
  }
  _ramSession = {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    isGuest: !!user.isGuest,
    isCloud: !!user.isCloud,
  };
}

// Immediately purge any legacy persisted session/token on module boot
purgeLegacyAuthStorage();

const PBKDF2_ITERATIONS = 120000;

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
  return diff === 0;
}

async function legacyHashPassword(password) {
  const text = `dtdl_salt_2026::${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return bytesToHex(new Uint8Array(buf));
  }
  return null;
}

export async function hashPassword(password) {
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof crypto.getRandomValues !== 'function' || typeof TextEncoder === 'undefined') {
    throw new Error('Môi trường không hỗ trợ WebCrypto PBKDF2 an toàn.');
  }
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(password)),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifyPasswordHash(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return { ok: false, needsRehash: false };
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return { ok: false, needsRehash: false };
    const iters = Math.max(10000, parseInt(parts[1], 10) || PBKDF2_ITERATIONS);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!saltHex || !expectedHex || typeof crypto === 'undefined' || !crypto.subtle) {
      return { ok: false, needsRehash: false };
    }
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(String(password)),
      { name: 'PBKDF2' },
      false,
      ['deriveBits'],
    );
    const derived = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: iters, hash: 'SHA-256' },
      keyMaterial,
      256,
    );
    const ok = timingSafeEqualStr(bytesToHex(new Uint8Array(derived)), expectedHex);
    return { ok, needsRehash: ok && iters < PBKDF2_ITERATIONS };
  }

  // Legacy SHA-256 single-pass migration check
  const legSha = await legacyHashPassword(password);
  if (legSha && timingSafeEqualStr(legSha, storedHash)) {
    return { ok: true, needsRehash: true };
  }
  return { ok: false, needsRehash: false };
}

function readUsers() {
  return _ramOnlyTestUsers;
}

function writeUsers(_list) {
  // Never persist accounts to localStorage; Supabase DB is the sole source of truth.
}

function readSession() {
  return _ramSession ? { ..._ramSession } : null;
}

function writeSession(user) {
  setRamSessionUser(user);
  // Guarantee zero persistence across new tabs / reloads
  purgeLegacyAuthStorage();
}

function clearSession() {
  _ramSession = null;
  purgeLegacyAuthStorage();
}

export const LocalStorageAuthAdapter = {
  async register({ username, password, confirmPassword, displayName }) {
    const u = (username || '').trim();
    const dn = (displayName || '').trim() || u;
    if (!/^[a-zA-Z0-9_]{4,20}$/.test(u)) {
      return { ok: false, field: 'username', error: 'Tên đăng nhập gồm 4–20 ký tự không dấu (a-z, 0-9, _).' };
    }
    if (!password || password.length < 6) {
      return { ok: false, field: 'password', error: 'Mật khẩu tối thiểu 6 ký tự.' };
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return { ok: false, field: 'confirm', error: 'Mật khẩu xác nhận không khớp.' };
    }

    const users = readUsers();
    if (users.some((x) => x.username.toLowerCase() === u.toLowerCase())) {
      return { ok: false, field: 'username', error: 'Tên đăng nhập này đã có người sử dụng.' };
    }

    let passwordHash;
    try {
      passwordHash = await hashPassword(password);
    } catch {
      return { ok: false, field: 'password', error: 'Trình duyệt/thiết bị không hỗ trợ mã hóa mật khẩu PBKDF2 an toàn.' };
    }
    const user = {
      id: `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      username: u,
      passwordHash,
      displayName: dn.slice(0, 24),
      isGuest: false,
      createdAt: Date.now(),
      lastLoginAt: Date.now(),
    };
    users.push(user);
    writeUsers(users);
    writeSession(user);
    return { ok: true, user: { id: user.id, username: user.username, displayName: user.displayName, isGuest: false } };
  },

  async login({ username, password }) {
    const u = (username || '').trim();
    if (!u) return { ok: false, field: 'username', error: 'Vui lòng nhập tên đăng nhập.' };
    if (!password) return { ok: false, field: 'password', error: 'Vui lòng nhập mật khẩu.' };

    const users = readUsers();
    const found = users.find((x) => x.username.toLowerCase() === u.toLowerCase());
    if (!found) {
      return { ok: false, field: 'username', error: 'Tài khoản không tồn tại.' };
    }
    const vRes = await verifyPasswordHash(password, found.passwordHash);
    if (!vRes.ok) {
      return { ok: false, field: 'password', error: 'Mật khẩu không chính xác.' };
    }
    if (vRes.needsRehash) {
      try { found.passwordHash = await hashPassword(password); } catch { /* ignore */ }
    }
    found.lastLoginAt = Date.now();
    writeUsers(users);
    writeSession(found);
    return { ok: true, user: { id: found.id, username: found.username, displayName: found.displayName, isGuest: false } };
  },

  async loginGuest() {
    // Guest / Offline mode is permanently disabled (100% Online NRO architecture)
    return { ok: false, error: 'Chế độ Khách / Offline đã bị tắt. Vui lòng Đăng Nhập hoặc Tạo Tài Khoản.' };
  },

  async logout() {
    clearSession();
    return { ok: true };
  },

  async changePassword({ currentPassword, newPassword, confirmPassword } = {}) {
    const cur = String(currentPassword || '');
    const next = String(newPassword || '');
    const conf = confirmPassword !== undefined ? String(confirmPassword) : next;
    if (!cur) return { ok: false, field: 'currentPassword', error: 'MISSING_CURRENT_PASSWORD', message: 'Vui lòng nhập mật khẩu hiện tại.' };
    if (next.length < 6) return { ok: false, field: 'newPassword', error: 'WEAK_NEW_PASSWORD', message: 'Mật khẩu mới cần tối thiểu 6 ký tự.' };
    if (next !== conf) return { ok: false, field: 'confirmPassword', error: 'PASSWORD_MISMATCH', message: 'Xác nhận mật khẩu mới không khớp.' };
    if (next === cur) return { ok: false, field: 'newPassword', error: 'SAME_PASSWORD', message: 'Mật khẩu mới không được trùng mật khẩu hiện tại.' };
    const sess = readSession();
    if (!sess) return { ok: false, error: 'AUTH_REQUIRED', message: 'Vui lòng đăng nhập lại.' };
    const users = readUsers();
    const found = users.find((x) => x.id === sess.id);
    if (!found) return { ok: false, error: 'ACCOUNT_NOT_FOUND', message: 'Không tìm thấy tài khoản.' };
    const vRes = await verifyPasswordHash(cur, found.passwordHash);
    if (!vRes.ok) return { ok: false, field: 'currentPassword', error: 'WRONG_CURRENT_PASSWORD', message: 'Mật khẩu hiện tại không đúng.' };
    found.passwordHash = await hashPassword(next);
    writeUsers(users);
    return { ok: true, message: 'Đổi mật khẩu thành công.' };
  },

  async getCurrentUser() {
    return readSession();
  },
};

let activeAdapter = LocalStorageAuthAdapter;

export function setAuthAdapter(adapter) {
  activeAdapter = adapter;
}

export const authService = {
  register: (payload) => activeAdapter.register(payload),
  login: (payload) => activeAdapter.login(payload),
  loginGuest: () => activeAdapter.loginGuest(),
  logout: () => activeAdapter.logout(),
  changePassword: (payload) => (typeof activeAdapter.changePassword === 'function'
    ? activeAdapter.changePassword(payload)
    : Promise.resolve({ ok: false, error: 'UNSUPPORTED', message: 'Chưa hỗ trợ đổi mật khẩu.' })),
  getCurrentUser: () => activeAdapter.getCurrentUser(),
};
