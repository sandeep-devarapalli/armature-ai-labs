import { expect, test } from "@playwright/test";
import { backendOrigin, authStorageKey } from "./backend-fixture";

function twoPagePdf(color = "0.2 0.3 0.4") {
  const drawing = `${color} rg 20 20 160 90 re f`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 130] /Resources <<>> /Contents 5 0 R >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 130] /Resources <<>> /Contents 5 0 R >>",
    `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset.toString().padStart(10, "0") + " 00000 n \n";
  });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}
const cases = [
  { theme: "light", idType: "aadhaar", usePdf: true },
  { theme: "dark", idType: "passport", usePdf: true },
  { theme: "dark", idType: "passport", usePdf: false },
];
for (const { theme, idType, usePdf } of cases) test(`${idType} ${usePdf ? "PDF" : "PNG"} and final submission in ${theme}`, async ({ page }, info) => {
  const user = { id: "10000000-0000-4000-8000-000000000005", aud: "authenticated", role: "authenticated", email: "synthetic@example.test", email_confirmed_at: "2026-09-01T00:00:00Z", app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-09-01T00:00:00Z" };
  const app = { user_id: user.id, full_name: "Synthetic Member", email: user.email, phone: "9999999999", linkedin_url: "https://linkedin.com/in/synthetic", date_of_birth: "1990-01-01", status: "pending", revision: 1, submitted_revision: null as number | null, submitted_at: null as string | null };
  const docs: { id: string; kind: string; uploaded_at: string | null; expires_at: string; deleted_at: null }[] = [];
  let reservations = 0, uploads = 0, submits = 0, idConsents = 0;
  let allowFirstUpload!: () => void;
  const holdFirstUpload = new Promise<void>(resolve => { allowFirstUpload = resolve; });
  await page.addInitScript(({ user, key, theme }) => { localStorage.setItem(key, JSON.stringify({ access_token: "synthetic-token", refresh_token: "synthetic-refresh", expires_at: Math.floor(Date.now()/1000)+36000, token_type: "bearer", user })); localStorage.setItem("armature-theme", theme); }, { user, key: authStorageKey, theme });
  page.on("pageerror", error => { throw error; });
  await page.route(`${backendOrigin}/**`, async route => {
    const url = new URL(route.request().url()), name = url.pathname.split("/").at(-1), body = route.request().postDataJSON?.bind(route.request());
    let data: unknown = [];
    if (name === "onboarding-document") {
      uploads++;
      expect(route.request().headers()["content-type"]).toBe(url.searchParams.get("id") === "photo" || !usePdf ? "image/png" : "image/jpeg");
      if (uploads === 1) {
        await holdFirstUpload;
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Synthetic scan interruption. Retry this upload." }) });
        return;
      }
      docs.find(doc => doc.id === url.searchParams.get("id"))!.uploaded_at = new Date().toISOString(); data = { uploaded: true };
    } else if (name === "get_basic_account_summary") data = { user_id: user.id, name: app.full_name, email: user.email, status: app.submitted_at ? "pending" : "incomplete", role: "member", revision: 1 };
    else if (name === "basic_onboarding_applications") data = [app];
    else if (name === "onboarding_documents") data = docs;
    else if (name === "user") data = user;
    else if (name === "reserve_onboarding_document") { reservations++; const { p_kind: kind, p_id_type: type } = body!(); expect(type).toBe(kind === "photo" ? null : idType); const doc = { id: kind, kind, uploaded_at: null, expires_at: "2035-01-01T00:00:00Z", deleted_at: null }; docs.push(doc); data = doc; }
    else if (name === "accept_government_id_retention") { expect(body!().p_notice_version).toBe("2026-10-14-equipment-id-v1"); idConsents++; data = null; }
    else if (name === "submit_basic_application_for_review") { submits++; expect(body!().p_expected_revision).toBe(1); app.submitted_revision = 1; app.submitted_at = new Date().toISOString(); data = app; }
    else if (name === "member-avatar") { await route.fulfill({ status: 404, contentType: "application/json", body: '{"error":"No avatar"}' }); return; }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
  });
  await page.goto("/onboarding");
  await expect(page.getByRole("heading", { name: "Complete your membership.", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Registration steps" }).getByRole("button", { name: /Private documents/ }).click();
  const photo = page.getByLabel("photo image", { exact: true });
  const image = {
    name: "synthetic.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=", "base64"),
  };
  await photo.setInputFiles({ ...image, mimeType: "application/octet-stream" }); expect(uploads).toBe(0);
  const submitPhoto = page.getByRole("button", { name: "Submit photo", exact: true });
  await submitPhoto.click();
  await expect.poll(() => uploads).toBe(1);
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText("Uploading and scanning photo", { exact: false })).toBeVisible();
    await expect(submitPhoto).toBeDisabled();
  } finally {
    allowFirstUpload();
  }
  await expect(page.locator("#upload-error-photo")).toBeFocused();
  await expect(page.getByText("Photo Uploaded", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Submit photo", exact: true }).click();
  await expect(page.getByText("Photo Uploaded", { exact: true })).toBeVisible(); expect(reservations).toBe(1);
  const idFile = page.getByLabel("government ID image", { exact: true });
  await expect(idFile).not.toHaveAttribute("accept", /pdf/);
  await page.getByRole("combobox", { name: "ID type" }).selectOption(idType);
  await expect(idFile).toHaveAttribute("accept", /application\/pdf/);
  if (usePdf) {
    const selectPdf = (content: Buffer, size = content.length) => idFile.evaluate((input: HTMLInputElement, { bytes, size, trailer }) => {
      const pdf = Uint8Array.from(bytes);
      const padding = new Uint8Array(size - pdf.length).fill(32);
      const file = new File([pdf.subarray(0, trailer), padding, pdf.subarray(trailer)], "synthetic-id.pdf", { type: "application/pdf", lastModified: 1000 });
      const selection = new DataTransfer();
      selection.items.add(file);
      input.files = selection.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, { bytes: [...content], size, trailer: content.lastIndexOf("startxref") });
    await expect(page.getByText("PDF up to 15 MB. JPG or PNG up to 5 MiB.", { exact: true })).toBeVisible();
    if (idType === "aadhaar") {
      await selectPdf(twoPagePdf(), 15_000_001);
      await page.getByRole("button", { name: "Preview PDF page" }).click();
      await expect(page.getByRole("alert")).toHaveText("Choose a PDF up to 15 MB.");
      expect(reservations).toBe(1);
    }
    const limit = idType === "aadhaar" ? 15_000_000 : undefined;
    await selectPdf(twoPagePdf(), limit);
    await expect(page.getByRole("button", { name: "Submit government ID" })).toBeDisabled();
    await page.getByLabel("PDF page number").fill("3");
    await page.getByRole("button", { name: "Preview PDF page" }).click();
    await expect(page.getByRole("alert")).toContainText("Choose a page from 1 to 2.");
    expect(reservations).toBe(1);
    await page.getByLabel("PDF page number").fill("2");
    await page.getByRole("button", { name: "Preview PDF page" }).click();
    await expect(page.getByRole("img", { name: "Selected government ID page preview" })).toBeVisible();
    await expect(page.getByText(/Previewing page 2 of 2/)).toBeVisible();
    if (idType === "aadhaar") {
      await selectPdf(twoPagePdf("0.4 0.3 0.2"), limit);
      await expect(page.getByRole("img", { name: "Selected government ID page preview" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Submit government ID" })).toBeDisabled();
      await page.getByRole("button", { name: "Preview PDF page" }).click();
      await expect(page.getByText(/Previewing page 1 of 2/)).toBeVisible();
    }
    await page.getByRole("checkbox", { name: /I checked that the preview shows a readable ID/ }).check();
    expect(reservations).toBe(1);
  } else {
    await idFile.setInputFiles(image);
  }
  const beforeIdUpload = uploads;
  await page.getByRole("button", { name: "Submit government ID", exact: true }).click();
  expect(uploads).toBe(beforeIdUpload); expect(idConsents).toBe(0);
  await page.getByRole("checkbox", { name: /I agree to retain my government ID privately/ }).check();
  await page.getByRole("button", { name: "Submit government ID", exact: true }).click();
  await expect(page.getByText("Government ID Uploaded", { exact: true })).toBeVisible(); expect(idConsents).toBe(1); expect(submits).toBe(0);
  await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo({ top: 0, behavior: "instant" }); });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({ path: process.env.CI ? info.outputPath(`onboarding-top-${theme}.png`) : `/tmp/onboarding-top-${theme}-${info.project.name}.png` });
  await page.screenshot({ path: process.env.CI ? info.outputPath(`onboarding-documents-${theme}.png`) : `/tmp/onboarding-documents-${theme}-${info.project.name}.png`, fullPage: true });
  for (const notice of await page.locator(".analytics-consent-banner, .pwa-update").all()) {
    await expect(notice).not.toHaveCSS("position", "fixed");
    await expect(notice).not.toHaveCSS("position", "absolute");
  }
  await page.getByRole("button", { name: "Review application", exact: true }).click();
  await page.getByRole("button", { name: "Submit application", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Your details have been received" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeFocused(); expect(submits).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: process.env.CI ? info.outputPath(`onboarding-${theme}.png`) : `/tmp/onboarding-${theme}-${info.project.name}.png` });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your application is in review.", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit application", exact: true })).toHaveCount(0);
});
