import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EventBooking } from "../../src/components/EventCheckout";

const mock = vi.hoisted(() => ({ request: vi.fn(), refresh: vi.fn(), verified: true, signedIn: true, checkout: vi.fn(), open: vi.fn(),
  viewer: { dispose: vi.fn(), reset: vi.fn(), focusEvent: vi.fn() }, mount: vi.fn() }));
vi.mock("../../src/lib/booking-map/viewer.js", () => ({ mountViewer: mock.mount }));
vi.mock("../../src/context/AccountContext", () => ({ accountMembershipLevelsEnabled: () => true,
  useAccount: () => ({ account: { user_id: "host", membership_level: mock.verified ? "verified" : "basic" }, signedIn: mock.signedIn, refresh: mock.refresh }) }));
vi.mock("../../src/lib/event-checkout", () => ({ eventMode: "test", eventRequest: mock.request }));
vi.mock("../../src/lib/razorpay-checkout", () => ({ loadRazorpayCheckout: async () => class {
  constructor(options: unknown) { mock.checkout(options); }
  on() {} close() {} open() { mock.open(); }
} }));

const slots = { date: "2027-03-13", ratePaise: 250000, opens: "08:00", closes: "23:00", bufferMinutes: 20, maxAttendees: 35, closed: false,
  busy: [{ start: "14:00", end: "16:00" }] };
const quote = { quoteId: "e0000000-0000-4000-8000-000000000001", date: "2027-03-13", startTime: "10:00", hours: 2, attendees: 20,
  purpose: "Robotics meetup with demos", startsAt: "", endsAt: "", rentPaise: 500000, amountPaise: 500000, agreementHash: "a".repeat(64),
  policyVersion: "event-v1", approvedAt: null, hasAgreement: false, hasOrder: false, orderPending: false, refundDuePaise: null, declineReason: null, status: "awaiting_staff" };
const current = () => screen.queryByRole("listitem", { current: "step" })?.textContent;
const show = (path = "/") => render(<StrictMode><MemoryRouter initialEntries={[path]}><EventBooking /></MemoryRouter></StrictMode>);
async function open(fields: object) {
  mock.request.mockImplementation(async body => body.action === "list_own" ? { quotes: [{ ...quote, ...fields }] } : { ...quote, ...fields });
  show();
  fireEvent.click(screen.getByRole("button", { name: "Find my event requests" }));
  fireEvent.click(await screen.findByRole("button", { name: /13 Mar 2027 · 10:00/ }));
  await screen.findByRole("button", { name: "Copy full reference" });
}
// The form refuses past days: a fixed today keeps the March 2027 dates bookable.
beforeEach(() => { vi.setSystemTime("2027-03-01T06:00:00Z"); vi.clearAllMocks(); mock.verified = true; mock.signedIn = true; mock.mount.mockResolvedValue(mock.viewer);
  mock.request.mockImplementation(async body => body.action === "availability" ? slots : quote); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("shows the event space in 3D, framed on GF-09 and GF-10", async () => {
  render(<MemoryRouter><EventBooking /></MemoryRouter>);
  await waitFor(() => expect(mock.viewer.focusEvent).toHaveBeenCalled());
  expect(mock.mount.mock.calls[0][1]).toMatchObject({ kind: "ground-seats", bookingType: "event" });
  expect(screen.getByText("Event space · GF-09 lounge and presentation hall + GF-10 commons")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Whole floor" })).not.toBeInTheDocument();
  mock.viewer.focusEvent.mockClear();
  fireEvent.click(screen.getByRole("button", { name: /^Event space$/ }));
  expect(mock.viewer.focusEvent).toHaveBeenCalledOnce();
});

it("asks signed-out visitors to sign in", () => {
  mock.signedIn = false; show();
  expect(screen.getByRole("link", { name: "Sign in to book the event space" })).toHaveAttribute("href", "/auth?next=%2F");
});

it("shows the day's bookings, then requests the chosen slot", async () => {
  mock.request.mockImplementation(async body => body.action === "availability" ? slots : { ...quote, directCheckout: true });
  show();
  expect(current()).toBe("1Choose date, time and guests");
  expect(screen.getByRole("button", { name: "Request the event space" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Event date"), { target: { value: "2027-03-13" } });
  expect(await screen.findByLabelText(/Already booked: 14:00–16:00/)).toBeInTheDocument();
  expect(mock.request).toHaveBeenCalledWith({ action: "availability", date: "2027-03-13" }, "host");
  fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "10:00" } });
  fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "2" } });
  expect(screen.getByRole("option", { name: "2 hours · ₹5,000.00" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Guests"), { target: { value: "20" } });
  fireEvent.change(screen.getByLabelText("What is the event?"), { target: { value: "Robotics meetup with demos" } });
  fireEvent.click(screen.getByRole("button", { name: "Request the event space" }));
  await screen.findByText("Awaiting Armature review");
  expect(mock.request).toHaveBeenLastCalledWith({ action: "quote", date: "2027-03-13", startTime: "10:00", hours: 2, attendees: 20, purpose: "Robotics meetup with demos" }, "host");
  expect(current()).toBe("2Armature approves the date and setup");
});

it("offers weekday starts from 17:00 only", async () => {
  mock.request.mockImplementation(async body => body.action === "availability" ? { ...slots, date: "2027-03-12", opens: "17:00", busy: [] } : quote);
  show();
  fireEvent.change(screen.getByLabelText("Event date"), { target: { value: "2027-03-12" } });
  expect(await screen.findByText(/Open 17:00 to 23:00/)).toBeInTheDocument();
  expect(screen.getByLabelText("Start time")).toHaveValue("17:00");
  expect(screen.queryByRole("option", { name: "16:00" })).not.toBeInTheDocument();
  expect(screen.getAllByRole("option", { name: /hour/ })).toHaveLength(6);
});

it("needs Verified membership to request", async () => {
  mock.verified = false; show();
  fireEvent.change(screen.getByLabelText("Event date"), { target: { value: "2027-03-13" } });
  await screen.findByText("Already booked");
  expect(screen.getByRole("button", { name: "Request the event space" })).toBeDisabled();
});

it.each([["awaiting_signatures", "3You sign, then Armature countersigns"], ["approved", "4Pay through Razorpay and receive confirmation"], ["confirmed", undefined]])(
  "marks the %s step", async (status, step) => {
    await open({ status });
    expect(current()).toBe(step);
  });

it("pays only an order that matches the approved amount", async () => {
  await open({ status: "approved", approvedAt: "2027-03-01T10:00:00Z", directCheckout: true, hasAgreement: false });
  expect(screen.getByText(/Armature approved your date and setup/)).toBeInTheDocument();
  expect(screen.queryByText(/PandaDoc/)).not.toBeInTheDocument();
  const pay = screen.getByRole("button", { name: "Pay with Razorpay Test Mode" });
  expect(pay).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  mock.request.mockResolvedValueOnce({ keyId: "rzp_test_abc", orderId: "order_1", amountPaise: 400000, currency: "INR" });
  fireEvent.click(pay);
  expect(await screen.findByRole("alert")).toHaveTextContent("Payment order does not match");
  expect(mock.open).not.toHaveBeenCalled();
  mock.request.mockResolvedValueOnce({ keyId: "rzp_test_abc", orderId: "order_1", amountPaise: 500000, currency: "INR" });
  fireEvent.click(pay);
  await waitFor(() => expect(mock.open).toHaveBeenCalled());
  expect(mock.checkout).toHaveBeenCalledWith(expect.objectContaining({ amount: 500000, order_id: "order_1", redirect: true,
    callback_url: window.location.origin + "/api/event-payment-return?booking=" + quote.quoteId }));
});

it("automatically restores the confirmed receipt on return from Razorpay", async () => {
  mock.request.mockResolvedValue({ ...quote, directCheckout: true, status: "confirmed" });
  show("/bookings/?item=event&paymentReturn=" + quote.quoteId + "#steps");
  expect(await screen.findByRole("link", { name: "My Bookings" })).toBeVisible();
  expect(mock.request).toHaveBeenCalledWith({ action: "status", quoteId: quote.quoteId }, "host");
  expect(mock.request.mock.calls.every(([body]) => body.action === "status")).toBe(true);
  expect(mock.open).not.toHaveBeenCalled();
});

it("updates the request list after recovering a captured payment", async () => {
  const pending = { ...quote, directCheckout: true, status: "awaiting_payment", hasOrder: true };
  mock.request.mockImplementation(async body => body.action === "list_own"
    ? { quotes: [pending] } : { ...pending, status: "confirmed" });
  show();
  fireEvent.click(screen.getByRole("button", { name: "Find my event requests" }));
  fireEvent.click(await screen.findByRole("button", { name: /13 Mar 2027 .* Payment pending/ }));
  expect(await screen.findByRole("button", { name: /13 Mar 2027 .* Confirmed/ })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "My Bookings" })).toHaveAttribute("href", "/my-bookings");
});

it("explains the refund before cancelling a confirmed event", async () => {
  await open({ status: "confirmed", hasOrder: true });
  fireEvent.click(screen.getByText("Cancel this event"));
  expect(screen.getByText(/48 hours or more before the event refunds 50%/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "The speakers cannot travel" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel event" }));
  await waitFor(() => expect(mock.request).toHaveBeenLastCalledWith({ action: "cancel", quoteId: quote.quoteId, confirmed: true, reason: "The speakers cannot travel" }, "host"));
});
