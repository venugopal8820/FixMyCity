import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.0";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const VALID_ROLES = [
  "citizen",
  "tester",
  "ngo",
  "govt_official",
  "master_admin",
] as const;

type UserRole = (typeof VALID_ROLES)[number];

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

function isValidRole(value: string): value is UserRole {
  return (VALID_ROLES as readonly string[]).includes(value);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Missing Supabase server credentials." }, 500);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return jsonResponse({ error: "Authentication required." }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Strictly verify caller is authenticated AND is master_admin
  const { data: callerAuth, error: callerAuthErr } =
    await adminClient.auth.getUser(token);
  if (callerAuthErr || !callerAuth.user) {
    return jsonResponse({ error: "Invalid or expired session." }, 401);
  }

  const { data: callerProfile, error: profileErr } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", callerAuth.user.id)
    .maybeSingle();

  if (profileErr || callerProfile?.role !== "master_admin") {
    return jsonResponse(
      { error: "Only the Master Admin can add team members or assign roles." },
      403
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const fullName = String(body.full_name ?? "").trim();
  const roleRaw = String(body.role ?? "").trim();
  const mode = String(body.mode ?? "password").trim();
  const password = String(body.password ?? "");
  const organization = String(body.organization ?? "").trim() || null;
  const city = String(body.city ?? "").trim() || null;
  const phone = String(body.phone ?? "").trim() || null;
  const rawTag = String(body.display_tag ?? "").trim();
  const defaultTagMap: Record<UserRole, string | null> = {
    master_admin: "ADMIN",
    govt_official: "GOVT",
    ngo: "NGO",
    tester: "TESTER",
    citizen: null,
  };
  const displayTag = rawTag.length > 0 ? rawTag : defaultTagMap[roleRaw];

  if (displayTag && displayTag.length > 24) {
    return jsonResponse(
      { error: "Display tag must be 24 characters or fewer." },
      400
    );
  }

  if (!isValidEmail(email)) {
    return jsonResponse({ error: "Please enter a valid email address." }, 400);
  }
  if (fullName.length < 2 || fullName.length > 120) {
    return jsonResponse(
      { error: "Full name must be between 2 and 120 characters." },
      400
    );
  }
  if (!isValidRole(roleRaw)) {
    return jsonResponse({ error: "Invalid role selected." }, 400);
  }
  if (mode !== "password" && mode !== "invite") {
    return jsonResponse({ error: "Invalid creation mode." }, 400);
  }
  if (mode === "password" && password.length < 8) {
    return jsonResponse(
      { error: "Temporary password must be at least 8 characters." },
      400
    );
  }
  if (phone && (phone.length < 5 || phone.length > 30)) {
    return jsonResponse(
      { error: "Phone number must be between 5 and 30 characters." },
      400
    );
  }
  if (organization && organization.length > 120) {
    return jsonResponse(
      { error: "Organization must be 120 characters or fewer." },
      400
    );
  }
  if (city && city.length > 100) {
    return jsonResponse(
      { error: "City must be 100 characters or fewer." },
      400
    );
  }

  let newUserId: string;
  if (mode === "invite") {
    const { data, error } = await adminClient.auth.admin.inviteUserByEmail(
      email,
      {
        data: { full_name: fullName },
      }
    );
    if (error || !data.user) {
      const msg = error?.message ?? "Failed to send invitation email.";
      const isConflict = /already|exists|registered/i.test(msg);
      return jsonResponse(
        {
          error: isConflict
            ? "An account with this email already exists. You can change their role directly in the table below."
            : msg,
        },
        isConflict ? 409 : 400
      );
    }
    newUserId = data.user.id;
  } else {
    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error || !data.user) {
      const msg = error?.message ?? "Failed to create team member account.";
      const isConflict = /already|exists|registered/i.test(msg);
      return jsonResponse(
        {
          error: isConflict
            ? "An account with this email already exists. You can change their role directly in the table below."
            : msg,
        },
        isConflict ? 409 : 400
      );
    }
    newUserId = data.user.id;
  }

  // Upsert profile with selected role and optional metadata
  const { data: profile, error: upsertErr } = await adminClient
    .from("profiles")
    .upsert(
      {
        id: newUserId,
        full_name: fullName,
        role: roleRaw,
        display_tag: displayTag,
        organization,
        city,
        phone,
        show_on_leaderboard: roleRaw === "citizen",
      },
      { onConflict: "id" }
    )
    .select()
    .single();

  if (upsertErr) {
    console.error("Profile upsert failed:", upsertErr);
    return jsonResponse(
      {
        error: `Account created, but saving role failed: ${upsertErr.message}`,
      },
      500
    );
  }

  return jsonResponse(
    {
      user: {
        id: newUserId,
        email,
        ...profile,
      },
      mode,
      message:
        mode === "invite"
          ? `Invitation sent to ${email} as ${roleRaw.replace("_", " ")}.`
          : `Created account for ${email} as ${roleRaw.replace("_", " ")}. They can sign in immediately with the temporary password.`,
    },
    201
  );
});
