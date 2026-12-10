import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BookLabPage from "../../src/pages/BookLabPage";

const mock = vi.hoisted(() => ({ basic: false, bronze: false, desk: true, rental: true, event: false, venture: false, signedIn: true, request: vi.fn() }));
vi.mock("../../src/config/release", () => ({ get basicOnboardingAvailable() { return mock.basic; }, get deskCheckoutAvailable() { return mock.desk; }, get bronzePassAvailable() { return mock.bronze; }, get rentalCheckoutAvailable() { return mock.rental; }, get eventCheckoutAvailable() { return mock.event; }, get venturePassAvailable() { return mock.venture; } }));
vi.mock("../../src/components/EventCheckout", () => ({ EventBooking: () => <p>Event checkout</p> }));
vi.mock("../../src/context/AccountContext", () => ({ useAccount: () => ({ account: mock.signedIn ? { user_id: "buyer" } : null, signedIn: mock.signedIn }) }));
vi.mock("../../src/lib/rental-checkout", () => ({ rentalRequest: mock.request }));
vi.mock("../../src/components/DeskCheckout", () => ({ DeskBooking: ({ initialUnit }: { initialUnit?: string }) => <p>{initialUnit === "bronze" ? "Bronze checkout" : "Desk checkout"}</p> }));
vi.mock("../../src/components/RentalCheckout", () => ({ RentalBooking: ({ initialProduct }: { initialProduct?: string }) => <p>Rental checkout: {initialProduct ?? "none"}</p> }));
vi.mock("../../src/lib/booking-map/viewer.js", () => ({ mountViewer: async () => ({ dispose() {}, reset() {}, selectCabin() {} }) }));

const product = (fields: object) => ({ floor: null, billableSeats: null, extraSeats: 0, monthlyRentPaise: null, weekRentPaise: null, monthRentPaise: null,
  dayRentPaise: null, depositPaise: null, availableFrom: null, quantity: 1, status: "available", ...fields });
const products = [
  product({ product: "cabin101", kind: "cabin", name: "Cabin 101", room: "GF-01", status: "occupied" }),
  product({ product: "cabin201", kind: "cabin", name: "Cabin 201", room: "FF-06", status: "available" }),
  product({ product: "cabin203", kind: "cabin", name: "Cabin 203", room: "FF-04" }),
  product({ product: "so101", kind: "equipment", name: "SO-101 arm", weekRentPaise: 80000, monthRentPaise: 250000 }),
  product({ product: "camera", kind: "equipment", name: "USB camera", dayRentPaise: 20000, weekRentPaise: 80000 })
];

function Where() { const { pathname, search } = useLocation(); return <output aria-label="Location">{pathname + search}</output>; }
const show = (path = "/bookings") => render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/bookings" element={<><BookLabPage /><Where /></>} /></Routes></MemoryRouter>);
beforeEach(() => { mock.bronze = false; mock.basic = false; mock.desk = true; mock.rental = true; mock.event = false; mock.venture = false; mock.signedIn = true; mock.request.mockReset().mockResolvedValue({ products }); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(cleanup);

it("compares desk, cabins, equipment and events, with live equipment prices", async () => {
  show();
  expect(screen.getByRole("heading", { name: "Book the lab." })).toBeInTheDocument();
  expect(screen.getAllByRole("row").map(r => r.querySelector("strong")?.textContent).filter(Boolean)).toEqual(["Desk pass", "Team cabins", "Equipment", "Event space"]);
  expect(screen.getByText("Cabin 201 · ₹1,20,000 / month")).toBeInTheDocument();
  expect(screen.getByText("Cabin 202 · ₹80,000 / month")).toBeInTheDocument();
  expect(await screen.findByText("From ₹200 / day")).toBeInTheDocument();
  expect(screen.getByText("101 occupied · 201 quote · 202 quote")).toBeInTheDocument();
});

it("shows only the available access options", () => {
  mock.rental = false;
  show();
  expect(screen.getByRole("button", { name: "Choose a desk pass" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "View cabin quotes" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Browse equipment" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Venture Partner Pass" })).not.toBeInTheDocument();
  expect(mock.request).not.toHaveBeenCalled();
});

it("keeps the chosen row in the address and opens its checkout below", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Choose a desk pass" }));
  expect(screen.getByLabelText("Location").textContent).toBe("/bookings?item=desk");
  expect(screen.getByText("Desk checkout")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Event enquiries" }));
  expect(screen.getByText(/Event bookings open soon/)).toBeInTheDocument();
  expect(screen.queryByText("Desk checkout")).not.toBeInTheDocument();
});

it("offers negotiable cabin quotes and keeps the occupied cabin unavailable", async () => {
  show("/bookings?item=cabin&cabin=C01");
  expect(screen.getByRole("button", { name: "Cabin 101 is occupied" })).toBeDisabled();
  expect(screen.queryByText(/Rental checkout/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Cabin 201/ }));
  expect(await screen.findByRole("link", { name: "Request a quote for Cabin 201" })).toHaveAttribute("href", "mailto:hello@armatureailabs.com?subject=Quote%20request%20for%20Cabin%20201");
  expect(screen.queryByText(/Rental checkout|Cabin 203/)).not.toBeInTheDocument();
});

it("passes the picked equipment item to the rental checkout", async () => {
  show("/bookings?item=kit");
  expect(screen.getByText("Rental checkout: none")).toBeInTheDocument();
  expect(await screen.findByRole("link", { name: "Compare specs, photos and what's in the box" })).toHaveAttribute("href", "/bookings/equipment");
  fireEvent.click(await screen.findByRole("button", { name: /USB camera/ }));
  await waitFor(() => expect(screen.getByText("Rental checkout: camera")).toBeInTheDocument());
  expect(screen.getByLabelText("Location").textContent).toBe("/bookings?item=kit&product=camera");
  expect(screen.getByRole("link", { name: /Specs, photos and what's in the box for USB camera/ })).toHaveAttribute("href", "/bookings/equipment/camera");
});

it("shows the cabins' published statuses to visitors who are not signed in", () => {
  mock.signedIn = false;
  show("/bookings?item=cabin");
  expect(mock.request).not.toHaveBeenCalled();
  expect(screen.getByText("101 occupied · 201 quote · 202 quote")).toBeInTheDocument();
  expect(screen.getByText(/open to negotiation/)).toBeInTheDocument();
});

it("opens the event checkout and shows the hourly rate when events are on", () => {
  mock.event = true;
  show("/bookings?item=event");
  expect(screen.getByText("₹2,500 / hour")).toBeInTheDocument();
  expect(screen.getByText("Event checkout")).toBeInTheDocument();
  expect(screen.queryByText(/Event bookings open soon/)).not.toBeInTheDocument();
});

it("offers passes and the annual partnership to signed-out visitors", () => {
  mock.basic = true;
  mock.venture = true;
  mock.signedIn = false;
  show("/bookings?item=guest");
  const passes = screen.getByRole("region", { name: "Annual passes" });
  const bookings = screen.getByRole("table", { name: "Book as you go" });
  expect(passes.compareDocumentPosition(bookings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(passes).getByRole("heading", { name: "Golden Pass" })).toBeInTheDocument();
  expect(within(passes).getByRole("heading", { name: "Venture Partner Pass" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Explore Golden Pass" })).toHaveAttribute("href", "/golden-pass");
  expect(screen.getByRole("rowheader", { name: /guest pass/i })).toBeInTheDocument();
  expect(screen.getByText("Free")).toBeInTheDocument();
  expect(within(passes).getByText("₹5,00,000")).toBeInTheDocument();
  expect(within(passes).getByText("per firm per year")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Explore Venture Partner Pass" })).toHaveAttribute("href", "/venture-partner-pass");
  expect(screen.getByRole("link", { name: /sign in by email/i })).toHaveAttribute("href", "/auth?next=%2Fbookings%2F%3Fitem%3Dguest%23steps");
});

it("opens Bronze checkout from the desk table and keeps Venture separate", () => {
  mock.basic = true;
  mock.bronze = true;
  mock.venture = true;
  show();
  const table = screen.getByRole("table", { name: "Compare access" });
  expect(within(table).getByText("₹31,000 for 3 months")).toBeInTheDocument();
  expect(within(table).getByRole("link", { name: "Explore Golden Pass" })).toBeInTheDocument();
  expect(within(table).queryByRole("link", { name: "Explore Venture Partner Pass" })).toBeNull();
  fireEvent.click(within(table).getByRole("button", { name: "Choose Bronze Pass" }));
  expect(screen.getByText("Bronze checkout")).toBeInTheDocument();
});
