import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Shell } from "../../src/components/Shell";
import { legalEntity } from "../../src/data/legalEntity";
import { ContactPage, RefundPolicyPage, ShippingPolicyPage, TermsPage } from "../../src/pages/LegalPages";
import { PrivacyPage } from "../../src/pages/PrivacyPage";

vi.mock("../../src/context/AppContext", () => ({
  useApp: () => ({ currentMember: null, isAdmin: false, isStaff: false, mode: "supabase", online: true, notice: null, clearNotice: vi.fn(), signOut: vi.fn() })
}));
vi.mock("../../src/context/ThemeContext", () => ({
  useTheme: () => ({ theme: "light", setTheme: vi.fn() })
}));

const legalName = legalEntity.name;
const labAddress = "1490, 11th Cross, 20th Main Rd, 1st Sector, HSR Layout, Bengaluru, Karnataka 560102";
const policies = [
  { route: "/contact", title: "Contact Us", Page: ContactPage, digest: "1bbdce7926e34097d5f2e0727437b8480d49914278c31f959868d7284d9e6bea" },
  { route: "/terms", title: "Terms and Conditions", Page: TermsPage, digest: "c9ad022aed7a3e557f5936b73585a40f2a78b3a2e76c082d01a38b3db07a85cf" },
  { route: "/refund-policy", title: "Cancellation and Refund Policy", Page: RefundPolicyPage, digest: "32e42f95b18e69ff1e4f5d84b1a87bab28f848d9c96089abb59a8230b6039503" },
  { route: "/shipping-policy", title: "Shipping and Delivery Policy", Page: ShippingPolicyPage, digest: "67163c16f6dbdaf3e3918a7cdecc7974432ee1b32c752b785df19032628badd3" }
];
const footerLinks = [
  ["Contact", "/contact"], ["Terms and Conditions", "/terms"],
  ["Cancellation and Refund Policy", "/refund-policy"],
  ["Shipping and Delivery Policy", "/shipping-policy"], ["Privacy", "/privacy"]
];

afterEach(cleanup);

it("distinguishes signed contract evidence from expiring identity uploads", () => {
  render(<MemoryRouter><PrivacyPage /></MemoryRouter>);
  const records = screen.getByRole("region", { name: "Signed agreements and contract records" });
  expect(records).toHaveTextContent("retained during and after the contract");
  expect(records).toHaveTextContent("PAN and contracting address");
  expect(records).toHaveTextContent("Access is restricted");
  expect(records).toHaveTextContent("not deleted automatically when those uploads expire");
  expect(records).toHaveTextContent("request a retention review");
});

it("asks for masked Aadhaar and keeps PAN or passport as alternatives", () => {
  render(<MemoryRouter><PrivacyPage /></MemoryRouter>);
  expect(screen.getByText(/Aadhaar is optional; PAN and passport are alternatives\. Mask the first eight Aadhaar digits before uploading\. Authorised reviewers must reject unmasked copies\./)).toBeInTheDocument();
});

describe("approved legal policies", () => {
  it.each(policies)("preserves every approved word and table cell on $route", ({ Page, title, digest }) => {
    const { container } = render(<MemoryRouter><Page /></MemoryRouter>);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    const content = container.querySelector(".privacy-content")!.textContent!;
    // Baseline includes owner-approved booking and complaint rules reconciled on 8 November 2026, the 22 November event space update, and Saturday desk reservations approved on 9 December 2026.
    const approvedBody = content.replace(/\s+/g, "")
      .replaceAll(legalName.replace(/\s+/g, ""), "[LEGAL_ENTITY_NAME]")
      .replaceAll(legalEntity.labAddress.formatted.replace(/\s+/g, ""), "[LAB_ADDRESS]");
    expect(createHash("sha256").update(approvedBody).digest("hex")).toBe(digest);
    expect(content).toContain(legalName);
    expect(content).not.toContain("\u2014");
    expect(container).not.toHaveTextContent("[date of publishing]");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it.each([...policies, { route: "/privacy", title: "Your information, handled with care.", Page: PrivacyPage }])(
    "exposes the five legal footer links and operator on $route", ({ Page, route, title }) => {
      render(<MemoryRouter initialEntries={[route]}><Shell><Page /></Shell></MemoryRouter>);
      expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getByRole("main")).toHaveTextContent(legalName);
      const footerElement = screen.getByRole("contentinfo");
      expect(within(footerElement).getByText(labAddress, { exact: true })).toBeInTheDocument();
      expect(footerElement).not.toHaveTextContent("560034");
      const footer = within(footerElement);
      for (const [name, href] of footerLinks) {
        expect(footer.getByRole("link", { name })).toHaveAttribute("href", href);
      }
    }
  );

  it("shows the new registered office separately from the lab visitors’ address", () => {
    expect(legalEntity.labAddress).toMatchObject({
      street: "1490, 11th Cross, 20th Main Rd, 1st Sector",
      locality: "HSR Layout", city: "Bengaluru", state: "Karnataka", postalCode: "560102", country: "IN"
    });
    expect(legalEntity.labAddress.formatted).toBe(labAddress);
    expect(legalEntity.name).toBe("Armature Lab Spaces LLP");
    expect(legalEntity.llpin).toBe("ACB-2865");
    expect(legalEntity.registeredOfficeAddress).toEqual([
      "677, 1st Floor, 27th Main Road, 13th Cross Road, Sector 1",
      "HSR Layout, HSR Layout Police Station, Bangalore South, Bangalore 560102, Karnataka, India"
    ]);
    const { container } = render(<MemoryRouter><ContactPage /></MemoryRouter>);
    expect(container.querySelector(".privacy-content")).toHaveTextContent(labAddress);
    expect(container).toHaveTextContent(legalEntity.registeredOfficeAddress.join(" "));
  });

  it("keeps the refund schedule a semantic table and contact channels actionable", () => {
    const { unmount } = render(<MemoryRouter><RefundPolicyPage /></MemoryRouter>);
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Service", "Cancel or return", "Refund"]);
    expect(within(table).getAllByRole("row")).toHaveLength(19);
    expect(within(table).getByRole("cell", { name: "48 hours or more before the slot" })).toBeInTheDocument();
    unmount();
    render(<MemoryRouter><ContactPage /></MemoryRouter>);
    for (const email of ["hello@armatureailabs.com", "privacy@armatureailabs.com"]) {
      const links = screen.getAllByRole("link", { name: email });
      for (const link of links) expect(link).toHaveAttribute("href", `mailto:${email}`);
    }
    expect(screen.getByRole("link", { name: "+91 97484 85583" })).toHaveAttribute("href", "tel:+919748485583");
  });

  it("places the approved payment notice between identity review and equipment requests", () => {
    const { container } = render(<MemoryRouter><PrivacyPage /></MemoryRouter>);
    const headings = [...container.querySelectorAll("h2")].map((heading) => heading.textContent);
    expect(headings.indexOf("Payments")).toBe(headings.indexOf("Basic membership and identity review") + 1);
    expect(headings.indexOf("Equipment requests and votes")).toBe(headings.indexOf("Payments") + 1);
    expect(container).toHaveTextContent("Razorpay Payments Private Limited and its partner banks");
    expect(container).toHaveTextContent("security deposits are paid separately by bank transfer");
    expect(container).toHaveTextContent("restricted accounting and contract records");
    expect(container).toHaveTextContent("refund account-holder name, bank name, account number and IFSC");
    expect(container).toHaveTextContent("available only to you and authorised staff using MFA");
    expect(container).toHaveTextContent("any change requires renewed review");
    expect(container).toHaveTextContent("Saving these details does not initiate an automatic payout");
    expect(container).toHaveTextContent(labAddress);
    expect(container).not.toHaveTextContent("560034");
    expect(container).toHaveTextContent("We keep invoices and payment records for as long as Indian tax and accounting laws require, even if you close your account.");
    expect(container).toHaveTextContent("Payments are covered in the Payments section above, and in our Terms and Conditions and Cancellation and Refund Policy.");
  });

  it("does not ship the superseded operator spelling in source or public text assets", () => {
    const oldSpelling = ["Nagesh", "wara"].join("");
    function textFiles(directory: string): string[] {
      return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const filename = path.join(directory, entry.name);
        return entry.isDirectory() ? textFiles(filename) : /\.(?:[cm]?[jt]sx?|css|html?|json|md|txt|xml|svg|webmanifest)$/.test(filename) ? [filename] : [];
      });
    }
    const matches = ["src", "public"].flatMap(textFiles).filter((filename) => readFileSync(filename, "utf8").includes(oldSpelling));
    expect(matches).toEqual([]);
  });
});


it("publishes the approved rental and complaint commitments without adding GST", () => {
  const terms = render(<MemoryRouter><TermsPage /></MemoryRouter>);
  expect(terms.container).toHaveTextContent("not currently GST-registered and do not add GST");
  expect(terms.container).toHaveTextContent("Desks can be reserved Monday to Saturday, 9 am to 5 pm IST, subject to disclosed closures.");
  expect(terms.container).toHaveTextContent("Sunday visits are welcome when the lab is open, without a reserved desk.");
  expect(terms.container).toHaveTextContent("3 months' agreed rent above that amount");
  terms.unmount();
  const contact = render(<MemoryRouter><ContactPage /></MemoryRouter>);
  expect(contact.container).toHaveTextContent("D+4 business days");
  expect(contact.container).not.toHaveTextContent("resolve them within 30 days");
  contact.unmount();
  const shipping = render(<MemoryRouter><ShippingPolicyPage /></MemoryRouter>);
  expect(shipping.container).toHaveTextContent("within 3 calendar days");
  expect(shipping.container).toHaveTextContent("reasonable opening and testing");
});

it("applies the new whole-month cabin notice rules without rewriting existing agreements", () => {
  const terms = render(<MemoryRouter><TermsPage /></MemoryRouter>);
  expect(terms.container).toHaveTextContent("There is no three-month minimum");
  expect(terms.container).toHaveTextContent("Daily proration is not offered");
  expect(terms.container).toHaveTextContent("Existing signed agreements retain their terms");
  expect(terms.container).toHaveTextContent("at least 30 days' written notice");
  terms.unmount();
  const refunds = render(<MemoryRouter><RefundPolicyPage /></MemoryRouter>);
  const rows = within(refunds.container).getAllByRole("row").filter(row => row.textContent?.includes("Cabin"));
  expect(rows.map(row => row.textContent).join(" ")).toContain("30 or more days before the start date");
  expect(rows.map(row => row.textContent).join(" ")).not.toContain("3-month minimum");
  expect(rows.map(row => row.textContent).join(" ")).not.toContain("7 days before");
});


it("separates bank deposits from Razorpay rent and requires verified receipt", () => {
  const terms = render(<MemoryRouter><TermsPage /></MemoryRouter>);
  expect(terms.container).toHaveTextContent("security deposits are collected separately by bank transfer");
  expect(terms.container).toHaveTextContent("refundable liabilities");
  expect(terms.container).toHaveTextContent("a transfer reference or screenshot alone is not sufficient");
  expect(terms.container).toHaveTextContent("approved signed agreement, captured rent and a verified deposit");
  terms.unmount();
  const refunds = render(<MemoryRouter><RefundPolicyPage /></MemoryRouter>);
  expect(refunds.container).toHaveTextContent("security deposits are paid and refunded by bank transfer");
  expect(refunds.container).toHaveTextContent("Cabin deposits are returned within 7 working days of move-out");
  expect(refunds.container).toHaveTextContent("Equipment security deposits are returned within 7 working days of return");
});
