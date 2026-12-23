import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.1';
import { createRemoteJWKSet, jwtVerify } from 'https://deno.land/x/jose@v5.9.6/index.ts';
import {
  buildIncidentUpdatePush,
  buildServiceNoticePush,
  chunkPushMessages,
  type ExpoPushMessage,
} from './payload.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

const issuer = Deno.env.get('CLERK_ISSUER_URL')?.replace(/\/$/, '');
const clerkKeys = issuer?.startsWith('https://')
  ? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))
  : null;

async function sendExpoPush(messages: ExpoPushMessage[]): Promise<number> {
  if (!messages.length) return 0;
  let sent = 0;
  for (const batch of chunkPushMessages(messages, 100)) {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(batch),
    });
    if (res.ok) sent += batch.length;
  }
  return sent;
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || '';
    if (!url || !serviceKey || !token) return json({ error: 'Sign in required.' }, 401);

    const db = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let userId: string | null = null;
    const { data: auth } = await db.auth.getUser(token);
    if (auth.user) userId = auth.user.id;
    if (!userId && issuer && clerkKeys) {
      try {
        const { payload } = await jwtVerify(token, clerkKeys, {
          issuer,
          algorithms: ['RS256'],
          requiredClaims: ['sub', 'exp', 'iat'],
        });
        if (payload.email_verified !== true && payload.email_verified !== 'true') {
          return json({ error: 'Email verification required.' }, 403);
        }
        const { data: profile } = await db
          .from('profiles')
          .select('id')
          .eq('clerk_id', payload.sub!)
          .single();
        userId = profile?.id ?? null;
      } catch {
        return json({ error: 'Invalid session.' }, 401);
      }
    }
    if (!userId) return json({ error: 'Invalid session.' }, 401);

    const { data: actor } = await db
      .from('profiles')
      .select('status, is_admin, role')
      .eq('id', userId)
      .single();

    const isSupervisor =
      actor?.status === 'approved' &&
      (actor.is_admin === true || actor.role === 'admin' || actor.role === 'supervisor');
    if (!isSupervisor) return json({ error: 'Supervisor access required.' }, 403);

    const body = await request.json();
    if (body.action === 'service_notice') {
      const { data: tokenRows } = await db.from('push_tokens').select('expo_push_token').limit(1000);
      const messages = buildServiceNoticePush(
        (tokenRows ?? []).map(r => r.expo_push_token),
        {
          noticeType: String(body.noticeType || 'delay'),
          title: String(body.title || ''),
          body: String(body.body || ''),
          routeId: typeof body.routeId === 'string' ? body.routeId : null,
        },
      );
      const sent = await sendExpoPush(messages);
      return json({ ok: true, sent, total: messages.length });
    }

    if (body.action === 'incident_update' && typeof body.incidentId === 'string') {
      const { data: incident } = await db
        .from('sos_events')
        .select('id, user_id, incident_type, status')
        .eq('id', body.incidentId)
        .not('incident_type', 'is', null)
        .maybeSingle();
      if (!incident?.user_id) return json({ ok: true, sent: 0, total: 0 });

      const { data: tokenRows } = await db
        .from('push_tokens')
        .select('expo_push_token')
        .eq('user_id', incident.user_id)
        .limit(20);
      const messages = buildIncidentUpdatePush(
        (tokenRows ?? []).map(r => r.expo_push_token),
        {
          incidentId: incident.id,
          incidentType: incident.incident_type,
          status: String(body.status || incident.status || 'updated'),
        },
      );
      const sent = await sendExpoPush(messages);
      return json({ ok: true, sent, total: messages.length });
    }

    return json({ error: 'Unsupported action.' }, 400);
  } catch {
    return json({ error: 'Push delivery failed.' }, 500);
  }
});
