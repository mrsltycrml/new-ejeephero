import { supabase } from '../lib/supabase.ts';
import {
  activeServiceNotices,
  type ServiceNotice,
  type ServiceNoticeType,
} from './serviceNoticesLogic.ts';

export { activeServiceNotices, type ServiceNotice, type ServiceNoticeType };

export async function loadActiveServiceNotices(): Promise<ServiceNotice[]> {
  const { data, error } = await supabase
    .from('service_notices')
    .select('id,route_id,notice_type,title,body,starts_at,expires_at,cancelled_at,created_at')
    .is('cancelled_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(30);

  if (error || !Array.isArray(data)) {
    throw new Error('Service notices unavailable.');
  }
  return activeServiceNotices(data as ServiceNotice[]);
}

export async function publishServiceNotice(input: {
  routeId: string | null;
  noticeType: ServiceNoticeType;
  title: string;
  body: string;
  durationMinutes: number;
}): Promise<ServiceNotice> {
  const { data, error } = await supabase.rpc('supervisor_publish_service_notice', {
    p_route_id: input.routeId,
    p_notice_type: input.noticeType,
    p_title: input.title.trim(),
    p_body: input.body.trim(),
    p_duration_minutes: input.durationMinutes,
  });
  if (error || !data) {
    throw new Error(error?.message || 'Service notice could not be published.');
  }
  return data as ServiceNotice;
}

export async function cancelServiceNotice(id: string): Promise<void> {
  const { error } = await supabase.rpc('supervisor_cancel_service_notice', {
    p_id: id,
  });
  if (error) {
    throw new Error(error.message || 'Service notice could not be cancelled.');
  }
}
