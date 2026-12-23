export type ServiceNoticeType = 'delay' | 'detour' | 'closure';

export type ServiceNotice = {
  id: string;
  route_id: string | null;
  notice_type: ServiceNoticeType;
  title: string;
  body: string;
  starts_at: string;
  expires_at: string;
  cancelled_at: string | null;
  created_at: string;
};

export function activeServiceNotices(
  notices: ServiceNotice[],
  now = Date.now(),
  routeId?: string | null,
): ServiceNotice[] {
  return notices
    .filter(notice => {
      if (notice.cancelled_at) return false;
      const expiresMs = Date.parse(notice.expires_at);
      if (!Number.isFinite(expiresMs) || expiresMs <= now) return false;
      const startsMs = Date.parse(notice.starts_at);
      if (Number.isFinite(startsMs) && startsMs > now) return false;
      if (routeId && notice.route_id && notice.route_id !== routeId) return false;
      return true;
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}
