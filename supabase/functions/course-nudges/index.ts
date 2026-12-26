// Course emails sender. Woken once a day by pg_cron (signed with the member notification wake-up key, message prefix
// course-nudges) or by an operator with the worker token. Queues the day's emails in the database, then claims, renders
// and sends them through Resend, recording each outcome. The database decides who gets what (consent, limits, mode).
import { adminClient } from "../_shared/supabase.ts";
import { courseNudgeTemplate, courseOneClickUnsubscribe, courseUnsubscribePage } from "../_shared/course-nudge-templates.ts";

type Claimed = { id: string; leaseToken: string; kind: string; templateVersion: number; recipient: string; pilot: boolean; payload: unknown;
  firstAttemptAt: string; sender: string; replyTo: string; unsubscribeToken: string | null };
type Outcome = "accepted" | "retry" | "failed" | "unknown";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const response = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

async function boundedText(body: ReadableStream<Uint8Array> | null, limit: number): Promise<string> {
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("body_limit");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

async function authorised(request: Request): Promise<boolean> {
  const secret = Deno.env.get("MEMBER_NOTIFICATIONS_WORKER_TOKEN") ?? "";
  const supplied = request.headers.get("x-armature-job-secret") ?? "";
  if (secret.length >= 32 && secret.length <= 256 && supplied) {
    let difference = secret.length ^ supplied.length;
    for (let i = 0; i < secret.length; i++) difference |= secret.charCodeAt(i) ^ (supplied.charCodeAt(i) || 0);
    if (difference === 0) return true;
  }
  const signingKey = Deno.env.get("MEMBER_NOTIFICATIONS_WAKEUP_KEY") ?? "";
  const stamp = request.headers.get("x-armature-wakeup-time") ?? "";
  const signature = request.headers.get("x-armature-wakeup-signature") ?? "";
  const age = Math.floor(Date.now() / 1000) - Number(stamp);
  if (signingKey.length < 32 || signingKey.length > 256 || !/^\d{10}$/.test(stamp) || age < -5 || age > 30 || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(signingKey), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const bytes = Uint8Array.from(signature.match(/../g)!, (pair) => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", key, bytes, encoder.encode(`course-nudges:${stamp}`));
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return response({ error: "method_not_allowed" }, 405);
  if (!await authorised(request)) return response({ error: "unauthorised" }, 401);
  const key = Deno.env.get("MEMBER_NOTIFICATIONS_RESEND_KEY") ?? "";
  if (!/^re_[A-Za-z0-9_-]{16,}$/.test(key)) return response({ error: "sender_unconfigured" }, 503);
  try {
    const raw = await boundedText(request.body, 512);
    if (raw && raw.trim() !== "{}") return response({ error: "unexpected_payload" }, 400);
  } catch { return response({ error: "invalid_payload" }, 400); }

  const counts = { queued: 0, claimed: 0, accepted: 0, retry: 0, failed: 0, unknown: 0 };
  const deadline = Date.now() + 90_000;
  try {
    const client = adminClient();
    const rpc = (name: string, args: Record<string, unknown>) => client.rpc(name, args).abortSignal(AbortSignal.timeout(20_000));
    const queued = await rpc("course_email_enqueue", {});
    if (queued.error) throw new Error("enqueue_failed");
    counts.queued = Number((queued.data as { queued?: number })?.queued ?? 0);
    while (Date.now() < deadline - 15_000) {
      const claimed = await rpc("claim_course_emails", { p_limit: 10 });
      if (claimed.error || !Array.isArray(claimed.data) || claimed.data.length > 10) throw new Error("claim_failed");
      if (!claimed.data.length) break;
      counts.claimed += claimed.data.length;
      for (const email of claimed.data as Claimed[]) {
        if (!uuid.test(email.id) || !uuid.test(email.leaseToken)) throw new Error("invalid_claim");
        let outcome: Outcome = "failed";
        let providerId: string | null = null;
        const token = email.unsubscribeToken && uuid.test(email.unsubscribeToken) ? email.unsubscribeToken : null;
        const rendered = courseNudgeTemplate(email.kind, email.templateVersion, email.payload, { pilot: email.pilot, unsubscribeUrl: token ? courseUnsubscribePage(token) : null });
        const age = Date.now() - Date.parse(email.firstAttemptAt);
        const addressOk = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email.recipient);
        if (!Number.isFinite(age) || age < 0 || age >= 23 * 60 * 60_000) outcome = "unknown";
        else if (rendered && addressOk && (email.pilot || token)) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8_000);
          try {
            const headers: Record<string, string> = token ? { "List-Unsubscribe": `<${courseOneClickUnsubscribe(token)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {};
            const sent = await fetch("https://api.resend.com/emails", {
              method: "POST", redirect: "error", signal: controller.signal,
              headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `course-${email.id}-v${email.templateVersion}` },
              body: JSON.stringify({ from: email.sender, to: [email.recipient], reply_to: email.replyTo, subject: rendered.subject, text: rendered.text, html: rendered.html, headers }),
            });
            if (sent.status === 429 || sent.status >= 500) { outcome = "retry"; await sent.body?.cancel(); }
            else if (sent.status === 409) {
              outcome = "unknown";
              const conflict = JSON.parse(await boundedText(sent.body, 4096));
              outcome = conflict.name === "concurrent_idempotent_requests" ? "retry" : "failed";
            } else if (!sent.ok) {
              outcome = "failed";
              console.warn(JSON.stringify({ event: "course_email_rejected", status: sent.status, kind: email.kind }));
              await sent.body?.cancel();
            } else {
              outcome = "unknown";
              const body = JSON.parse(await boundedText(sent.body, 4096));
              if (typeof body.id === "string" && uuid.test(body.id)) { providerId = body.id; outcome = "accepted"; }
            }
          } catch { if (outcome !== "unknown") outcome = "retry"; }
          finally { clearTimeout(timer); }
        }
        const finished = await rpc("finish_course_email", { p_id: email.id, p_lease_token: email.leaseToken, p_outcome: outcome, p_provider_id: providerId });
        if (finished.error || finished.data !== true) throw new Error("finish_failed");
        counts[outcome]++;
      }
    }
    return response(counts);
  } catch (error) {
    console.error(JSON.stringify({ event: "course_email_run_failed", reason: error instanceof Error ? error.message : "unknown" }));
    return response({ ...counts, error: "course_email_run_failed" }, 503);
  }
});
