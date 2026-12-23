import { supabase } from '../lib/supabase';

export type DiagnosticCategory =
  | 'failed_sign_in'
  | 'missing_gps'
  | 'failed_message_delivery';

export type AuditLogEntry = {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

export type DiagnosticEventEntry = {
  id: string;
  user_id: string | null;
  category: DiagnosticCategory;
  code: string;
  detail: Record<string, unknown>;
  created_at: string;
};

export async function recordDiagnosticEvent(
  category: DiagnosticCategory,
  code: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  try {
    await supabase.rpc('log_diagnostic_event', {
      p_category: category,
      p_code: code.slice(0, 80),
      p_detail: detail,
    });
  } catch {
    // Diagnostic telemetry must never interrupt driver, passenger, or auth flows.
  }
}

export async function loadAuditLogs(limit = 40): Promise<AuditLogEntry[]> {
  const { data, error } = await supabase.rpc('get_supervisor_audit_logs', {
    p_limit: limit,
  });
  if (error || !Array.isArray(data)) {
    throw new Error('Audit history is unavailable.');
  }
  return data as AuditLogEntry[];
}

export async function loadDiagnosticEvents(limit = 40): Promise<DiagnosticEventEntry[]> {
  const { data, error } = await supabase.rpc('get_supervisor_diagnostic_events', {
    p_limit: limit,
  });
  if (error || !Array.isArray(data)) {
    throw new Error('Diagnostic reports are unavailable.');
  }
  return data as DiagnosticEventEntry[];
}
