// POST /api/auth
// body: { action: 'register' | 'login', phone, password }

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

async function sb(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Prefer': 'return=representation',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  try { return { ok: res.ok, status: res.status, data: JSON.parse(text) }; }
  catch { return { ok: false, status: res.status, data: { error: text } }; }
}

function normalizePhone(phone) {
  if (!phone) return '';
  let digits = String(phone).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) {
    digits = '+' + digits.slice(1).replace(/\D/g, '');
  } else {
    digits = digits.replace(/\D/g, '');
  }
  if (digits.startsWith('8')) return '+7' + digits.slice(1);
  if (digits.startsWith('7')) return '+' + digits;
  return digits;
}

async function sha256hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}

async function hashPassword(password) {
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2,'0')).join('');
  const hash = await sha256hex(salt + password);
  return `${salt}:${hash}`;
}

async function verifyPassword(password, stored) {
  const [salt, storedHash] = stored.split(':');
  if (!salt || !storedHash) return false;
  return (await sha256hex(salt + password)) === storedHash;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { action, phone, password, name } = req.body || {};

  if (!action || !phone || !password)
    return res.status(400).json({ error: 'action, phone and password are required' });

  const cleanPhone = normalizePhone(phone);

  // ── REGISTER ──────────────────────────────────────────────
  if (action === 'register') {
    if (!name || !name.trim())
      return res.status(400).json({ error: 'name is required' });
    // Check if phone already exists
    const check = await sb(`/clients?phone=eq.${encodeURIComponent(cleanPhone)}&select=id`);
    if (check.ok && Array.isArray(check.data) && check.data.length > 0)
      return res.status(409).json({ error: 'phone_exists' });

    const hashed = await hashPassword(password);
    const insert = await sb('/clients', {
      method: 'POST',
      body: JSON.stringify({ phone: cleanPhone, password: hashed, name: name.trim() }),
    });

    if (!insert.ok)
      return res.status(500).json({ error: 'register_failed', detail: insert.data });

    const user = Array.isArray(insert.data) ? insert.data[0] : insert.data;
    return res.status(200).json({ id: user.id, phone: user.phone, name: user.name || null });
  }

  // ── LOGIN ─────────────────────────────────────────────────
  if (action === 'login') {
    let find = await sb(`/clients?phone=eq.${encodeURIComponent(cleanPhone)}&select=*`);
    let user = null;
    if (find.ok && Array.isArray(find.data) && find.data.length > 0) {
      user = find.data[0];
    }

    if (!user) {
      const all = await sb('/clients?select=*');
      if (all.ok && Array.isArray(all.data)) {
        user = all.data.find(u => normalizePhone(u.phone) === cleanPhone);
      }
    }

    if (!user)
      return res.status(401).json({ error: 'invalid_credentials' });

    const valid = await verifyPassword(password, user.password);
    if (!valid)
      return res.status(401).json({ error: 'invalid_credentials' });

    return res.status(200).json({ id: user.id, phone: user.phone, name: user.name || null });
  }

  return res.status(400).json({ error: 'Unknown action' });
}