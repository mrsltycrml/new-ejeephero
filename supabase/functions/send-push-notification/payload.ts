export type ExpoPushMessage = {
  to: string;
  sound: 'default';
  title: string;
  body: string;
  channelId: string;
  data: Record<string, unknown>;
};

export function isValidExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]\s]+\]$/.test(token.trim());
}

function uniqueValidTokens(tokens: unknown[]): string[] {
  const seen = new Set<string>();
  for (const token of tokens) {
    if (isValidExpoPushToken(token)) seen.add(token.trim());
  }
  return [...seen];
}

export function buildServiceNoticePush(
  tokens: unknown[],
  input: { noticeType: string; title: string; body: string; routeId?: string | null },
): ExpoPushMessage[] {
  const typeLabel = input.noticeType.toUpperCase();
  const title = `${typeLabel}: ${input.title.trim()}`.slice(0, 140);
  const body = input.body.trim().slice(0, 400);
  return uniqueValidTokens(tokens).map(to => ({
    to,
    sound: 'default',
    title,
    body,
    channelId: 'service-alerts',
    data: {
      kind: 'service_notice',
      noticeType: input.noticeType,
      routeId: input.routeId ?? null,
    },
  }));
}

export function buildIncidentUpdatePush(
  tokens: unknown[],
  input: { incidentId: string; incidentType?: string | null; status: string },
): ExpoPushMessage[] {
  const ref = input.incidentId.slice(0, 8).toUpperCase();
  const kindLabel = input.incidentType === 'accident' ? 'accident' : 'breakdown';
  return uniqueValidTokens(tokens).map(to => ({
    to,
    sound: 'default',
    title: 'eSAKAY incident update',
    body: `Your ${kindLabel} report #${ref} is now ${input.status}.`,
    channelId: 'service-alerts',
    data: {
      kind: 'incident_update',
      incidentId: input.incidentId,
      status: input.status,
    },
  }));
}

export function chunkPushMessages<T>(messages: T[], size = 100): T[][] {
  if (size <= 0) return [messages];
  const chunks: T[][] = [];
  for (let i = 0; i < messages.length; i += size) {
    chunks.push(messages.slice(i, i + size));
  }
  return chunks;
}
