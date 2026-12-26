// Course emails (version 1 templates). Fixed wording, filled only from the learner's own progress: first name, course and
// lesson titles, and counts. Never scores, lab feedback or assessor comments. No em or en dashes in any text.
export type CourseNudgeKind = "start_here" | "pick_up" | "nearly_there" | "lab_ready" | "course_updated" | "finished";
export interface RenderedCourseEmail { subject: string; text: string; html: string }
type Payload = Record<string, unknown>;

const site = "https://courses.armatureailabs.com/";
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const clean = (value: unknown, max = 160): string | null => {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return text ? (text.length > max ? `${text.slice(0, max - 1)}…` : text) : null;
};
const count = (value: unknown): number | null => typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 100000 ? value : null;
const courseLink = (value: unknown): string | null => typeof value === "string" && value.startsWith(site) && value.length < 300 && /^[\w:/.?=&-]+$/.test(value) ? value : null;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

interface Draft { subject: string; lines: string[]; button?: { label: string; url: string } }

function draft(kind: string, p: Payload): Draft | null {
  const course = clean(p.courseTitle);
  const courseUrl = courseLink(p.courseUrl);
  if (!course || !courseUrl) return null;
  const hello = `Hi ${clean(p.firstName, 40) ?? "there"},`;
  switch (kind) {
    case "start_here": {
      const first = p.firstLesson as Payload | null;
      const title = clean(first?.title); const url = courseLink(first?.url);
      if (!title || !url) return null;
      const samples = Array.isArray(p.samples) ? p.samples.map((s) => clean(s)).filter((s): s is string => Boolean(s)).slice(0, 3) : [];
      return { subject: `Start ${course} with one short lesson`, button: { label: `Open "${title}"`, url }, lines: [hello,
        `You enrolled in ${course}. The easiest way in is the first lesson, "${title}". It is short, and your place is saved as you read.`,
        ...(samples.length > 1 ? [`If you want a feel for the course first, the free sample lessons are ${samples.map((s) => `"${s}"`).join(", ")}.`] : [])] };
    }
    case "pick_up": {
      const read = count(p.lessonsRead); const total = count(p.lessonsTotal);
      const next = p.nextLesson as Payload | null; const title = clean(next?.title); const url = courseLink(next?.url);
      if (read === null || total === null || !title || !url) return null;
      const stopped = clean(p.stoppedIn);
      return { subject: `Pick up ${course} where you left off`, button: { label: `Continue with "${title}"`, url }, lines: [hello,
        `You have read ${read} of ${plural(total, "lesson")} in ${course}.${stopped ? ` You were last in "${stopped}".` : ""}`,
        `Next up is "${title}". Your progress is saved, so you can start right where you stopped.`] };
    }
    case "nearly_there": {
      const lessons = count(p.lessonsLeft); const assignments = count(p.assignmentsLeft); const labs = count(p.labsLeft);
      if (lessons === null || assignments === null || labs === null) return null;
      const left = [lessons ? plural(lessons, "lesson") + " to read" : null, assignments ? plural(assignments, "assignment") + " to pass" : null,
        labs ? plural(labs, "lab checkpoint") + " to complete" : null, p.finalQuiz === true ? "the final quiz" : null].filter((s): s is string => Boolean(s));
      if (!left.length) return null;
      return { subject: `You are close to finishing ${course}`, button: { label: "Open the course", url: courseUrl }, lines: [hello,
        `You have done most of ${course}. What is left: ${left.join(", ")}.`, "A short session or two should get you over the line."] };
    }
    case "lab_ready": {
      const lab = clean(p.labTitle); const location = clean(p.location);
      if (!lab) return null;
      return { subject: `Your ${course} lab is ready when you are`, button: { label: "Open the lab checkpoint", url: courseUrl }, lines: [hello,
        `You have read every lesson before the lab "${lab}" in ${course}.`,
        `${location ? `It happens at ${location}. ` : ""}The lab checkpoint in the course lists what you need. Reply to this email to book a time at the lab.`] };
    }
    case "course_updated": {
      const version = count(p.version); const updated = count(p.lessonsUpdated);
      if (version === null || updated === null) return null;
      return { subject: `${course} has been updated`, button: { label: "Open the course", url: courseUrl }, lines: [hello,
        `We published version ${version} of ${course}, and your reading progress came with you.`,
        updated ? `${plural(updated, "lesson")} you had read changed, and ${updated === 1 ? "it is" : "they are"} marked in the course so you can take another look.` : "None of the lessons you had read changed."] };
    }
    case "finished":
      return { subject: `You finished ${course}`, button: { label: "See what to learn next", url: site }, lines: [hello,
        `Congratulations on passing the final assessment of ${course}.`,
        "When you are ready for the next step, the course list has what to learn next."] };
  }
  return null;
}

export function courseNudgeTemplate(kind: string, version: number, payload: unknown, options: { pilot: boolean; unsubscribeUrl: string | null }): RenderedCourseEmail | null {
  if (version !== 1 || !payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const p = payload as Payload;
  const d = draft(kind, p);
  if (!d) return null;
  if (!options.pilot && (!options.unsubscribeUrl || !options.unsubscribeUrl.startsWith(site))) return null;
  const pilotFor = clean(p.pilotFor, 40) ?? "a learner";
  const pilotNote = options.pilot ? `Pilot preview: this is the email ${pilotFor} would get. Learners get nothing while course emails are in pilot mode.` : null;
  const footer = options.pilot ? "Sent to the pilot address set in the course admin screen."
    : `You get these emails because you chose to hear about your courses on courses.armatureailabs.com. At most one a week. Unsubscribe: ${options.unsubscribeUrl}`;
  const text = [...(pilotNote ? [pilotNote, ""] : []), ...d.lines.flatMap((line) => [line, ""]), ...(d.button ? [`${d.button.label}: ${d.button.url}`, ""] : []),
    "Armature AI Labs, HSR Layout, Bengaluru", footer].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1d1d1b;background:#ffffff">`
    + `<div style="max-width:560px;margin:0 auto">`
    + (pilotNote ? `<p style="padding:10px 12px;border:1px solid #c9c4b8;border-radius:6px;font-size:14px">${escapeHtml(pilotNote)}</p>` : "")
    + d.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")
    + (d.button ? `<p style="margin:24px 0"><a href="${escapeHtml(d.button.url)}" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#1d1d1b;color:#ffffff;text-decoration:none">${escapeHtml(d.button.label)}</a></p>` : "")
    + `<p style="margin-top:32px;font-size:13px;color:#5f5c55">Armature AI Labs, HSR Layout, Bengaluru<br>`
    + (options.pilot ? escapeHtml(footer) : `You get these emails because you chose to hear about your courses on courses.armatureailabs.com. At most one a week. <a href="${escapeHtml(options.unsubscribeUrl!)}" style="color:#5f5c55">Unsubscribe</a>`)
    + `</p></div></body></html>`;
  return { subject: options.pilot ? `[Pilot] ${d.subject}` : d.subject, text, html };
}

export const courseUnsubscribePage = (token: string) => `${site}?unsubscribe=${token}`;
export const courseOneClickUnsubscribe = (token: string) => `https://uxfhdfagrmaeyuaipaar.supabase.co/functions/v1/course-email-unsubscribe?t=${token}`;
