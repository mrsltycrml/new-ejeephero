import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { handleCorsPreflight, secureJsonResponse } from "../_shared/security.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return handleCorsPreflight(req, "POST, OPTIONS");
  }
  if (req.method !== "POST") {
    return secureJsonResponse(req, { error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) {
      return secureJsonResponse(req, { error: "Missing authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return secureJsonResponse(req, { error: "Server configuration unavailable" }, 500);
    }

    // Verify signed Clerk or Supabase JWT strictly through PostgREST.
    const sessionDb = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });

    const identity = await sessionDb.rpc("current_profile_id");
    const userId = typeof identity.data === "string" && identity.data ? identity.data : null;
    if (identity.error || !userId) {
      return secureJsonResponse(req, { error: "Sign in to delete your account" }, 401);
    }

    const cleanupRes = await sessionDb.rpc("delete_my_account_data");
    if (cleanupRes.error) {
      return secureJsonResponse(req, { error: "Failed to remove account data" }, 500);
    }

    const cleanup = (cleanupRes.data ?? {}) as { deleted?: boolean; clerk_id?: string | null };
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false },
    });

    // Delete Supabase Auth record when present (Clerk users may not have one).
    const authDelete = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (authDelete.error && authDelete.error.status !== 404 && !/not found/i.test(authDelete.error.message || "")) {
      return secureJsonResponse(req, { error: "Account data cleared, but auth record could not be removed" }, 500);
    }

    // Also delete Clerk user server-side when CLERK_SECRET_KEY is configured on this project.
    let clerkDeleted = false;
    const clerkSecret = Deno.env.get("CLERK_SECRET_KEY") ?? "";
    if (typeof cleanup.clerk_id === "string" && cleanup.clerk_id && clerkSecret) {
      const clerkResp = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(cleanup.clerk_id)}`, {
        method: "DELETE",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${clerkSecret}` },
      });
      if (clerkResp.ok || clerkResp.status === 404) {
        clerkDeleted = true;
      }
    }

    return secureJsonResponse(req, { ok: true, userId, deleted: Boolean(cleanup.deleted), clerkDeleted });
  } catch {
    return secureJsonResponse(req, { error: "Unable to complete account deletion" }, 500);
  }
});
