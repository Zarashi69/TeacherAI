// POST /api/lessons         { action:'save', userId, subject, audience, topic, content_html }
// POST /api/lessons         { action:'list', userId }
// POST /api/lessons         { action:'delete', userId, lessonId }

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

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { action, userId, subject, audience, topic, content_html, lessonId } = req.body || {};

  if (!action || !userId)
    return res.status(400).json({ error: 'action and userId are required' });

  // ── SAVE ──────────────────────────────────────────────────
  if (action === 'save') {
    if (!subject || !topic || !content_html)
      return res.status(400).json({ error: 'subject, topic and content_html are required' });

    const insert = await sb('/lessons', {
      method: 'POST',
      body: JSON.stringify({
        user_id: userId,
        subject,
        audience: audience || '',
        topic,
        content_html,
      }),
    });

    if (!insert.ok)
      return res.status(500).json({ error: 'save_failed', detail: insert.data });

    const lesson = Array.isArray(insert.data) ? insert.data[0] : insert.data;
    return res.status(200).json(lesson);
  }

  // ── LIST ──────────────────────────────────────────────────
  if (action === 'list') {
    const find = await sb(
      `/lessons?user_id=eq.${userId}&select=id,subject,audience,topic,created_at&order=created_at.desc&limit=50`
    );
    if (!find.ok)
      return res.status(500).json({ error: 'list_failed', detail: find.data });

    return res.status(200).json(Array.isArray(find.data) ? find.data : []);
  }

  // ── GET SINGLE (for loading content_html) ─────────────────
  if (action === 'get') {
    if (!lessonId)
      return res.status(400).json({ error: 'lessonId required' });

    const find = await sb(
      `/lessons?id=eq.${lessonId}&user_id=eq.${userId}&select=*`
    );
    if (!find.ok || !Array.isArray(find.data) || find.data.length === 0)
      return res.status(404).json({ error: 'not_found' });

    return res.status(200).json(find.data[0]);
  }

  // ── DELETE ────────────────────────────────────────────────
  if (action === 'delete') {
    if (!lessonId)
      return res.status(400).json({ error: 'lessonId required' });

    const del = await sb(
      `/lessons?id=eq.${lessonId}&user_id=eq.${userId}`,
      { method: 'DELETE', headers: { 'Prefer': 'return=minimal' } }
    );

    if (!del.ok)
      return res.status(500).json({ error: 'delete_failed', detail: del.data });

    return res.status(200).json({ deleted: true });
  }

  // ── UPDATE USER NAME ──────────────────────────────────────
  if (action === 'updateUserName') {
    const { name } = req.body || {};
    if (!name || !name.trim())
      return res.status(400).json({ error: 'name is required' });

    const update = await sb(
      `/clients?id=eq.${userId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
      }
    );

    if (!update.ok)
      return res.status(500).json({ error: 'update_failed', detail: update.data });

    return res.status(200).json({ success: true, name: name.trim() });
  }

  return res.status(400).json({ error: 'Unknown action' });
}