// One-click unsubscribe for course emails (RFC 8058). Mail providers POST "List-Unsubscribe=One-Click" to the URL in the
// List-Unsubscribe header, which carries the learner's secret token. Answers the same whether or not the token matched.
// The link in the email body goes to the course site's unsubscribe page instead.
import { adminClient } from "../_shared/supabase.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const response = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return response({ error: "method_not_allowed" }, 405);
  const token = new URL(request.url).searchParams.get("t") ?? "";
  if (!uuid.test(token)) return response({ error: "invalid_token" }, 400);
  let body = "";
  try {
    const text = await request.text();
    if (text.length > 256) return response({ error: "invalid_payload" }, 400);
    body = text;
  } catch { return response({ error: "invalid_payload" }, 400); }
  if (!new URLSearchParams(body).has("List-Unsubscribe")) return response({ error: "one_click_only" }, 400);
  try {
    const { error } = await adminClient().rpc("unsubscribe_course_emails", { p_token: token, p_one_click: true }).abortSignal(AbortSignal.timeout(5_000));
    if (error) throw new Error("unsubscribe_failed");
    return response({ unsubscribed: true });
  } catch { return response({ error: "unsubscribe_failed" }, 503); }
});
