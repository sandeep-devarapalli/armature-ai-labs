import { expect, test } from "@playwright/test";
import { backendOrigin } from "./backend-fixture";

test("basic registration opens independently while paid access remains gated", async ({ page }) => {
  await page.route(`${backendOrigin}/**`, route => route.abort());
  await page.goto("/join");
  await expect(page.getByRole("heading", { name: process.env.VITE_GOLDEN_PASS_CHECKOUT_ENABLED === "true" ? "Membership at the lab" : "Create your basic membership." })).toBeVisible();
  await page.getByRole("link", { name: "Register for free" }).first().click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("heading", { name: "Join Armature AI Labs." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Create your free account" })).toBeVisible();
  await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a secure link" })).toBeVisible();
  await expect(page.getByText("Complete your profile, verify your phone", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  if (page.viewportSize()!.width <= 760) {
    await page.setViewportSize({ width: 375, height: 667 });
    await expect(page.getByRole("button", { name: "Email me a secure link" })).toBeInViewport({ ratio: 1 });
  }
  await page.goto("/bookings?item=desk");
  if (process.env.VITE_DESK_CHECKOUT_ENABLED === "true") {
    await expect(page.getByRole("heading", { name: "Book the lab.", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in and verify", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in to book", exact: true })).toHaveAttribute("href", "/auth?next=%2Fbookings%3Fitem%3Ddesk");
    await expect(page.getByRole("button", { name: "Request agreement", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Pay with Razorpay", exact: true })).toHaveCount(0);
  } else {
    await expect(page.getByRole("heading", { name: "Book the lab.", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Request a Guest Pass", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose a desk pass", exact: true })).toHaveCount(0);
  }
  await page.goto("/bookings/?item=guest#steps");
  await expect(page.getByRole("link", { name: "Sign in by email", exact: true })).toHaveAttribute("href", "/auth?next=%2Fbookings%2F%3Fitem%3Dguest%23steps");
  await expect(page.getByRole("button", { name: "Submit guest request", exact: true })).toHaveCount(0);
  for (const path of ["/book", "/dashboard", "/check-in", "/inventory", "/financials", "/kiosk", "/components/request"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Operational access is opening soon." })).toBeVisible();
  }
  await page.goto("/admin/members");
  await expect(page.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await page.goto("/onboarding-local");
  await expect(page.getByRole("heading", { name: "That bench is not on the floor plan." })).toBeVisible();
});

test("email registration continues in the browser that opens the link", async ({ browser, page }) => {
  const user = {
    id: "10000000-0000-4000-8000-000000000071",
    aud: "authenticated",
    role: "authenticated",
    email: "registration@example.test",
    email_confirmed_at: "2026-09-01T00:00:00Z",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-09-01T00:00:00Z",
  };
  await page.route(`${backendOrigin}/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith("/otp")) {
      expect(request.postDataJSON()).toMatchObject({ email: user.email, create_user: true });
      await route.fulfill({ json: {} });
      return;
    }
    await route.fulfill({ json: [] });
  });
  await page.goto("/onboarding");
  await page.getByLabel("Email address").fill(user.email);
  const otp = page.waitForRequest(request => new URL(request.url()).pathname.endsWith("/otp"));
  await page.getByRole("button", { name: "Email me a secure link" }).click();
  const callback = new URL(new URL((await otp).url()).searchParams.get("redirect_to")!);
  expect(callback.pathname).toBe("/auth/callback");
  expect(callback.searchParams.get("next")).toBe("/onboarding");
  await expect(page.getByText(/Open in Safari or Open in Chrome/)).toBeVisible();

  const mailBrowser = await browser.newContext({ viewport: page.viewportSize(), serviceWorkers: "block" });
  try {
    const openedLink = await mailBrowser.newPage();
    await openedLink.route(`${backendOrigin}/**`, async route => {
      const name = new URL(route.request().url()).pathname.split("/").at(-1);
      const data = name === "user" ? user : name === "get_basic_account_summary" ? {
        user_id: user.id, name: "Synthetic Member", status: "incomplete", role: "member",
      } : [];
      await route.fulfill({ json: data });
    });
    callback.hash = new URLSearchParams({
      access_token: "synthetic-email-token", refresh_token: "synthetic-email-refresh",
      expires_in: "3600", token_type: "bearer", type: "magiclink",
    }).toString();
    await openedLink.goto(callback.href);
    await expect(openedLink).toHaveURL(/\/onboarding$/);
    await expect(openedLink.getByRole("heading", { name: "Complete your membership." })).toBeVisible();
  } finally {
    await mailBrowser.close();
  }
});
