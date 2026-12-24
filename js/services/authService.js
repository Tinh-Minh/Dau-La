// Async Auth Service with LocalStorageAdapter (ready to swap to ApiDatabaseAdapter)

const USERS_KEY = 'dtdl_users_v1';
const SESSION_KEY = 'dtdl_session_v1';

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
  try {
    const raw = localStorage.getItem(USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeUsers(list) {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(list));
  } catch {
    // ignore quota error
  }
}

function readSession() {
  try {
    // 1) Tab-isolated sessionStorage ALWAYS takes precedence so 2 tabs with 2 different accounts NEVER clobber each other
    const tabRaw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(SESSION_KEY) : null;
    if (tabRaw) return JSON.parse(tabRaw);
    // 2) First-time open of a brand-new tab: copy remembered account from localStorage into this tab's own sessionStorage
    const rememberedRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(SESSION_KEY) : null;
    if (rememberedRaw) {
      try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SESSION_KEY, rememberedRaw); } catch {}
      return JSON.parse(rememberedRaw);
    }
    return null;
  } catch {
    return null;
  }
}

function writeSession(user, remember = true) {
  const payload = JSON.stringify({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    isGuest: !!user.isGuest,
  });
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SESSION_KEY, payload);
    if (typeof localStorage !== 'undefined') {
      if (remember) localStorage.setItem(SESSION_KEY, payload);
      else {
        // Only clear localStorage hint if it belonged to the same account (never erase another tab's remembered nick)
        try {
          const cur = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
          if (cur && cur.id === user.id) localStorage.removeItem(SESSION_KEY);
        } catch {}
      }
    }
  } catch {
    // ignore
  }
}

function clearSession() {
  try {
    let tabUserId = null;
    if (typeof sessionStorage !== 'undefined') {
      try { tabUserId = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null')?.id || null; } catch {}
      sessionStorage.removeItem(SESSION_KEY);
    }
    if (typeof localStorage !== 'undefined') {
      if (!tabUserId) {
        localStorage.removeItem(SESSION_KEY);
      } else {
        try {
          const remembered = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
          if (!remembered || remembered.id === tabUserId) {
            localStorage.removeItem(SESSION_KEY);
          }
        } catch {
          localStorage.removeItem(SESSION_KEY);
        }
      }
    }
  } catch {
    // ignore
  }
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
    writeSession(user, true);
    return { ok: true, user: { id: user.id, username: user.username, displayName: user.displayName, isGuest: false } };
  },

  async login({ username, password, remember = true }) {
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
    writeSession(found, remember);
    return { ok: true, user: { id: found.id, username: found.username, displayName: found.displayName, isGuest: false } };
  },

  async loginGuest() {
    const guest = {
      id: 'guest_offline',
      username: 'khach',
      displayName: 'Tán Tu Vô Danh',
      isGuest: true,
    };
    writeSession(guest, true);
    return { ok: true, user: guest };
  },

  async logout() {
    clearSession();
    return { ok: true };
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
  getCurrentUser: () => activeAdapter.getCurrentUser(),
};
