// Supabase Edge Function "delete-account": löscht das eigene Konto (Profil → „Konto löschen“).
// Ablauf: Nutzer über sein Token bestimmen → prüfen, ob die Datenbank Kaufbelege behält → offene
// Stripe-Bezahlseiten schließen → nicht bezahlte Bestellungen löschen → Konto löschen.
//
// Was danach noch da ist: bezahlte Bestellungen, ihre Kauf-Nachweise und Widerrufe, aber ohne Verweis auf
// das Konto (user_id = null). Belege müssen aufbewahrt werden und zählen als Beweis bei Rückbuchungen.
//
// Voraussetzung: server/supabase.sql (Abschnitt „Konto löschen“) ist ausgeführt. Sonst bricht die Funktion
// mit "setup" ab, denn dann würde das Löschen die Kaufbelege mitreißen.
//
// „Verify JWT“ kann AN bleiben. Secrets: STRIPE_SECRET_KEY, optional ALLOWED_ORIGIN (wie bei "checkout").

const env = (name: string) => Deno.env.get(name) || '';
const SB_URL = env('SUPABASE_URL');
const SERVICE = env('SUPABASE_SERVICE_ROLE_KEY');
const ORIGINS = (env('ALLOWED_ORIGIN') || 'https://fame-app.de,https://www.fame-app.de,https://markus90ms-eng.github.io')
  .split(',').map((o) => o.trim()).filter(Boolean);
const SETTLE_MS = 40 * 60 * 1000; // Bezahlseiten laufen nach 30 Minuten ab

const db = (path: string, init: RequestInit = {}) => fetch(`${SB_URL}/rest/v1/${path}`, {
  ...init,
  headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=minimal', ...(init.headers || {}) },
});
// Lesen mit klarem Fehler: Bei einem Datenbankfehler wird nichts gelöscht
async function rows(path: string) {
  const res = await db(path);
  if (!res.ok) throw new Error(`db ${res.status}`);
  return (await res.json()) as Record<string, any>[];
}
async function must(res: Response) {
  if (!res.ok) throw new Error(`db ${res.status} ${await res.text().catch(() => '')}`);
}
const stripe = (path: string, method = 'GET') => fetch(`https://api.stripe.com/v1/${path}`, {
  method, headers: { Authorization: `Bearer ${env('STRIPE_SECRET_KEY')}` },
});

// Kann zu dieser offenen Bestellung noch Geld eingehen? Die Bezahlseite wird dabei geschlossen.
async function stillPayable(o: Record<string, any>) {
  if (!o.stripe_session) return Date.now() - Date.parse(o.created_at) < SETTLE_MS;
  const id = encodeURIComponent(o.stripe_session);
  if ((await stripe(`checkout/sessions/${id}/expire`, 'POST')).ok) return false;
  const res = await stripe(`checkout/sessions/${id}`);
  if (res.status === 404) return false; // Sitzung aus dem anderen Modus (Test/Live)
  if (!res.ok) return true;
  return (await res.json()).status !== 'expired'; // 'complete': bezahlt oder Zahlung läuft noch (z. B. Klarna)
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') || '';
  const cors = {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'not_found' }, 404);
  if (!env('STRIPE_SECRET_KEY')) return json({ error: 'setup' }, 503);

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const userRes = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } });
  const user = await userRes.json().catch(() => null);
  if (!userRes.ok || !user?.id) return json({ error: 'login' }, 401);
  const input = await req.json().catch(() => null);
  if (input?.confirm !== true) return json({ error: 'bad_request' }, 400);

  try {
    // Bleiben Kaufbelege beim Löschen erhalten?
    const ready = await db('rpc/account_deletion_ready', { method: 'POST', body: '{}' });
    if (!ready.ok || (await ready.json().catch(() => false)) !== true) return json({ error: 'setup' }, 503);

    // Nach einer Rückbuchung gesperrt: nicht per Knopf löschen (sonst wäre die Sperre umgangen), sondern per E-Mail klären
    if ((await rows(`account_flags?user_id=eq.${user.id}&select=blocked`))[0]?.blocked) return json({ error: 'blocked' }, 409);

    for (const o of await rows(`orders?user_id=eq.${user.id}&status=eq.open&select=id,stripe_session,created_at`)) {
      if (await stillPayable(o)) return json({ error: 'payment_pending' }, 409);
    }

    // Nie bezahlte Bestellungen samt Nachweisen (IP-Adresse, Gerät) werden nicht mehr gebraucht
    for (const o of await rows(`orders?user_id=eq.${user.id}&status=neq.paid&select=id`)) {
      await must(await db(`purchase_evidence?order_id=eq.${o.id}`, { method: 'DELETE' }));
      await must(await db(`orders?id=eq.${o.id}&status=neq.paid`, { method: 'DELETE' }));
    }

    // Konto löschen: Profil und Einstellungen verschwinden mit, Belege verlieren nur den Verweis aufs Konto
    const del = await fetch(`${SB_URL}/auth/v1/admin/users/${user.id}`, {
      method: 'DELETE', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    });
    if (!del.ok && del.status !== 404) throw new Error(`auth ${del.status}`);
    return json({ ok: true });
  } catch (e) {
    console.error('Konto löschen:', (e as Error).message);
    return json({ error: 'server' }, 500);
  }
});
