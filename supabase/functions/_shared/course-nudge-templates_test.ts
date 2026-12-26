import { deepStrictEqual as assertEquals, match as assertMatch, ok as assert } from "node:assert/strict";
import { courseNudgeTemplate, courseOneClickUnsubscribe, courseUnsubscribePage } from "./course-nudge-templates.ts";

const token = "11111111-2222-4333-8444-555555555555";
const live = { pilot: false, unsubscribeUrl: courseUnsubscribePage(token) };
const base = { firstName: "Asha", courseTitle: "Robot Mechanics I", courseUrl: "https://courses.armatureailabs.com/?version=v-1" };
const lesson = (title: string) => ({ title, url: `https://courses.armatureailabs.com/?version=v-1&lesson=${title.length}` });

Deno.test("every kind renders with its facts and an unsubscribe link", () => {
  const cases: [string, Record<string, unknown>, RegExp][] = [
    ["start_here", { firstLesson: lesson("Frames"), samples: ["Frames", "Joints"] }, /first lesson, "Frames"[\s\S]*"Frames", "Joints"/],
    ["pick_up", { lessonsRead: 4, lessonsTotal: 30, stoppedIn: "Joints", nextLesson: lesson("Links") }, /read 4 of 30 lessons[\s\S]*last in "Joints"[\s\S]*Next up is "Links"/],
    ["nearly_there", { lessonsLeft: 1, assignmentsLeft: 2, labsLeft: 0, finalQuiz: true }, /What is left: 1 lesson to read, 2 assignments to pass, the final quiz\./],
    ["lab_ready", { labTitle: "Build the arm", location: "Armature lab, HSR Layout" }, /before the lab "Build the arm"[\s\S]*happens at Armature lab, HSR Layout/],
    ["course_updated", { version: 2, lessonsUpdated: 1 }, /version 2 of Robot Mechanics I[\s\S]*1 lesson you had read changed, and it is marked/],
    ["finished", {}, /Congratulations on passing the final assessment of Robot Mechanics I\./],
  ];
  for (const [kind, extra, pattern] of cases) {
    const mail = courseNudgeTemplate(kind, 1, { ...base, ...extra }, live);
    assert(mail, kind);
    assertMatch(mail.text, pattern);
    assertMatch(mail.text, /^Hi Asha,/);
    assert(mail.text.includes(`Unsubscribe: https://courses.armatureailabs.com/?unsubscribe=${token}`), kind);
    assert(mail.html.includes(">Unsubscribe</a>"), kind);
    assert(!/[\u2013\u2014]/.test(mail.subject + mail.text + mail.html), `${kind} has no em or en dash`);
  }
});

Deno.test("text is escaped in HTML and only course-site links are used", () => {
  const mail = courseNudgeTemplate("finished", 1, { ...base, courseTitle: '<script>alert("x")</script>' }, live)!;
  assert(!mail.html.includes("<script>"));
  assert(mail.html.includes("&lt;script&gt;"));
  assertEquals(courseNudgeTemplate("finished", 1, { ...base, courseUrl: "https://evil.example/" }, live), null);
  assertEquals(courseNudgeTemplate("pick_up", 1, { ...base, lessonsRead: 1, lessonsTotal: 3, nextLesson: { title: "x", url: "javascript:alert(1)" } }, live), null);
});

Deno.test("missing facts, unknown kinds and versions, and live mail without unsubscribe are refused", () => {
  assertEquals(courseNudgeTemplate("pick_up", 1, base, live), null);
  assertEquals(courseNudgeTemplate("party", 1, base, live), null);
  assertEquals(courseNudgeTemplate("finished", 2, base, live), null);
  assertEquals(courseNudgeTemplate("finished", 1, base, { pilot: false, unsubscribeUrl: null }), null);
  assertEquals(courseNudgeTemplate("nearly_there", 1, { ...base, lessonsLeft: 0, assignmentsLeft: 0, labsLeft: 0, finalQuiz: false }, live), null);
});

Deno.test("pilot previews say whose email they show and carry no unsubscribe link", () => {
  const mail = courseNudgeTemplate("finished", 1, { ...base, pilotFor: "Asha" }, { pilot: true, unsubscribeUrl: null })!;
  assertEquals(mail.subject, "[Pilot] You finished Robot Mechanics I");
  assertMatch(mail.text, /^Pilot preview: this is the email Asha would get\./);
  assert(!mail.text.includes("Unsubscribe"));
});

Deno.test("a missing first name falls back to a plain greeting", () => {
  const mail = courseNudgeTemplate("finished", 1, { ...base, firstName: null }, live)!;
  assertMatch(mail.text, /^Hi there,/);
  assertEquals(courseOneClickUnsubscribe(token), `https://uxfhdfagrmaeyuaipaar.supabase.co/functions/v1/course-email-unsubscribe?t=${token}`);
});
