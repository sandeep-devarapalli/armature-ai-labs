import { basicOnboardingAvailable, deskCheckoutAvailable, publicBookingsAvailable, rentalCheckoutAvailable, venturePassAvailable } from "../config/release";
import { components } from "../data/components";
import { legalEntity } from "../data/legalEntity";

export const SITE_URL = "https://armatureailabs.com";
const SITE_NAME = "Armature AI Labs";
const SOCIAL_IMAGE = `${SITE_URL}/brand/editorial-2026-09/social/linkedin/link-preview-dark-1200x627.png`;

type JsonLd = Record<string, unknown>;
type PageDefinition = { name: string; description: string; parent?: string };

const venturePassPath = "/venture-partner-pass/";

export type PageSeo = {
  title: string;
  description: string;
  indexable: boolean;
  robots: string;
  canonical?: string;
  type: "website" | "article";
  image: string;
  imageAlt: string;
  imageWidth: number;
  imageHeight: number;
  structuredData?: JsonLd;
};

const pages: Record<string, PageDefinition> = {
  "/resources/white-paper/robotic-actuators/feedback/": { name: "Actuator Comments and Corrections", description: "Read reviewed feedback on the robotic actuators white paper and specifications. Basic members can submit comments and suggest corrections for admin review.", parent: "/resources/white-paper/robotic-actuators/" },
  "/resources/": { name: "Resources", description: "Research and engineering references from Armature AI Labs." },
  "/resources/hackathons/": { name: "Hackathons", description: "Physical AI and robotics build challenges run by Armature AI Labs, with each brief, how it was judged and the top submissions.", parent: "/resources/" },
  "/resources/hackathons/humanoid-challenge-2026/": { name: "Humanoid Challenge 2026 Results", description: "160+ participants joined the Humanoid Challenge. Explore six winning builds, including two tied for fifth place.", parent: "/resources/hackathons/" },
  "/resources/white-paper/": { name: "White Paper", description: "Research papers on robotic actuators, innovation and manufacturing in India.", parent: "/resources/" },
  "/resources/white-paper/robotic-actuators/": { name: "Robotic Actuators", description: "Read the robotic actuators white paper and compare 24 actuator entries with specifications, weights and sourcing evidence.", parent: "/resources/white-paper/" },
  "/talent-network/": { name: "Armature Talent Network", description: "Find engineers. Connect with builders. Get things made. Discover engineering talent, view professional profiles and connect through LinkedIn." },
  "/": {
    name: "Physical AI and Robotics Lab in Bengaluru",
    description: "Armature AI Labs is a 3,500 sq ft physical AI and robotics lab in HSR Layout, Bengaluru. Explore membership, projects and workspace access."
  },
  ...(basicOnboardingAvailable ? { "/golden-pass/": {
    name: "Golden Pass",
    description: "Spend a year at Armature AI Labs in Bengaluru. Get daytime lab access every day, priority equipment bookings and members-only gatherings for ₹1,00,000.",
    parent: "/join/"
  } } : {}),
  ...(publicBookingsAvailable ? { "/bookings/": {
    name: "Book the Lab",
    description: "Explore desk passes, guest visits, team cabins and Event Space at Armature AI Labs in HSR Layout, Bengaluru. Check availability and booking options.",
    parent: "/join/"
  } } : {}),
  ...(rentalCheckoutAvailable ? { "/bookings/equipment/": {
    name: "Lab Equipment Rentals",
    description: "Explore robot arms and cameras for use at Armature AI Labs in Bengaluru. See equipment specifications and check current rental options.",
    parent: "/bookings/"
  } } : {}),
  ...(venturePassAvailable ? { [venturePassPath]: {
    name: "Venture Partner Pass",
    description: "An annual partnership for venture firms backing robotics and physical AI. Meet founders early, host demo days and give your portfolio a stage at Armature AI Labs.",
    parent: "/join/"
  } } : {}),
  "/privacy/": {
    name: "Privacy",
    description: "How Armature AI Labs handles website visits, browser storage and enquiries, how to contact us about your information, and how free membership registration and private identity review work."
  },
  "/contact/": {
    name: "Contact Us",
    description: "Contact Armature AI Labs, the physical AI and robotics lab in HSR Layout, Bengaluru. Address, phone, email, hours and grievance contact."
  },
  "/terms/": {
    name: "Terms and Conditions",
    description: "Terms for coworking, equipment rental, hardware sales and workshops at Armature AI Labs, HSR Layout, Bengaluru."
  },
  "/refund-policy/": {
    name: "Cancellation and Refund Policy",
    description: "Cancellation and refund rules for cabins, seats, equipment bookings, workshops and hardware at Armature AI Labs."
  },
  "/shipping-policy/": {
    name: "Shipping and Delivery Policy",
    description: "Pickup and courier delivery for robotics hardware and kits bought from Armature AI Labs, Bengaluru."
  },
  "/about/": {
    name: "Who We Are",
    description: "Armature AI Labs is a makers’ lab for learning, building and sharing physical AI and robotics in Bengaluru."
  },
  "/services/": {
    name: "Engineering Services and Programs",
    description: "Explore robotics, prototyping, physical AI and engineering programs at Armature AI Labs. Contact the lab about services or see current workspace bookings."
  },
  "/projects/": {
    name: "Robotics and Physical AI Projects",
    description: "Browse the Armature AI Labs project library: robotics, embedded systems, fabrication and physical AI, with source links and build-planning context."
  },
  "/branding/": {
    name: "Brand Assets and Guidelines",
    description: "Download Armature AI Labs logos in SVG and PNG, light and dark variants, social assets and approved descriptions, with clear brand-use guidelines."
  },
  "/studio/": {
    name: "Armature Studio",
    description: "Open Armature Studio, the engineering console that runs on the Armature Duck 2.0 robot: servos, IMU, gamepad, camera and ToF views, plus a read-only hardware check."
  },
  "/blog/": {
    name: "The Lab Journal",
    description: "Notes from Armature AI Labs on physical AI, shared hardware interfaces, engineering experiments and the work of building embodied systems."
  },
  "/blog/model-hardware-standard/": {
    name: "MHS could be physical AI’s MCP moment.",
    description: "How Anthropic’s Model Hardware Standard could connect engineering AI to physical tests—and why repeatability, traceable evidence and safety still matter.",
    parent: "/blog/"
  },
  "/projects/electrofluidic-fiber-muscles/": {
    name: "Electrofluidic Fiber Muscles",
    description: "Explore Armature AI Labs’ proposed electrofluidic muscle replication track, with primary research sources, staged experiments and explicit safety gates.",
    parent: "/projects/"
  },
  "/building-vision/": {
    name: "HSR 1490 Building Vision",
    description: "Explore the ground- and first-floor designs for Armature AI Labs HSR 1490, including Blender views, CAD downloads and labelled planning assumptions."
  },
  "/ecosystem/": {
    name: "Builder Atlas: Bengaluru Robotics & Hardware Ecosystem",
    description: "Discover Bengaluru robotics and hardware companies, labs, suppliers, services and city resources. Suggest additions or edits without login, with admin review before publication."
  },
  "/components/": {
    name: "Equipment & Components",
    description: "Explore planned robotics, fabrication and AI equipment, beginner-friendly specifications and interactive hardware studies. Rental prices and lab availability await confirmation."
  },
  "/components/wishlist/": {
    name: "Equipment Wishlist",
    description: "Suggest equipment and support member requests for Armature AI Labs. Community interest guides procurement review; votes are not purchase commitments.",
    parent: "/components/"
  },
  "/maker-desk/": {
    name: "Maker Desk Plans",
    description: "Explore Armature AI Labs’ planned lockers, small-parts and portable-toolkit services. Confirm launch timing and availability with the lab before making plans."
  },
  "/join/": {
    name: "Membership Enquiries",
    description: "Explore membership, workspace passes and team cabin quotes at Armature AI Labs in HSR Layout, Bengaluru."
  }
};

for (const component of components) {
  pages[`/components/${component.slug}/`] = {
    name: `${component.name} | Component Reference`,
    description: `${component.name}: project-linked ${component.category.toLowerCase()} reference, validation notes and dated sourcing information—not a live stock listing.`,
    parent: "/components/"
  };
}

export const publicSeoPaths = Object.keys(pages);

const organization: JsonLd = {
  "@type": "Organization",
  "@id": `${SITE_URL}/#organization`,
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  description: pages["/"].description,
  logo: `${SITE_URL}/brand/editorial-2026-09/logos/icon-light-512.png`,
  email: legalEntity.email,
  telephone: legalEntity.phone.replace(/\s/g, ""),
  address: {
    "@type": "PostalAddress",
    streetAddress: `${legalEntity.labAddress.street}, ${legalEntity.labAddress.locality}`,
    addressLocality: legalEntity.labAddress.city,
    addressRegion: legalEntity.labAddress.state,
    postalCode: legalEntity.labAddress.postalCode,
    addressCountry: legalEntity.labAddress.country
  },
  sameAs: ["https://www.linkedin.com/company/armature-ai-labs/"]
};

const operationalNames: Record<string, string> = {
  onboarding: "Basic Membership", auth: "Sign In", dashboard: "Member Dashboard", profile: "Member Profile",
  book: "Resource Booking", bookings: "Bookings", "golden-pass": "Golden Pass", "check-in": "Check In",
  "component-requests": "Component Requests", inventory: "Inventory",
  team: "Meet the Team",
  lockers: "Lockers", consumables: "Small Parts", toolkits: "Toolkits",
  admin: "Administration", kiosk: "Check-In Kiosk", financials: "Financial Planning",
  members: "Member Directory", "directory-profile": "My Public Profile"
};

const unlistedPages: Record<string, PageDefinition> = {
  "/members/": { name: "Member Directory", description: "Meet the builders, learners and researchers who share their profiles at Armature AI Labs in Bengaluru." },
  "/team/": { name: "Meet the Team", description: "Meet the people behind Armature AI Labs, the physical AI and robotics lab in HSR Layout, Bengaluru." }
};

// Product availability stays in the live catalogue. These pages only carry share metadata.
const equipmentSharePages: Record<string, PageDefinition> = rentalCheckoutAvailable ? {
  "/bookings/equipment/hiwonder/": { name: "LeRobot SO-101 Advanced Kit", description: "Explore the Hiwonder leader and follower kit for teleoperation and imitation learning at Armature AI Labs." },
  "/bookings/equipment/thinkrobotics-so101/": { name: "LeRobot SO-101 6-Axis Robotic Arm", description: "Explore the ThinkRobotics SO-101 leader and follower pair for use at Armature AI Labs." },
  "/bookings/equipment/waveshare-ov5693/": { name: "OV5693 5MP USB Camera (A)", description: "Explore the Waveshare USB camera for recording robotics experiments at Armature AI Labs." }
} : {};
export const equipmentSharePaths = Object.keys(equipmentSharePages);

export function getPageSeo(pathname: string): PageSeo {
  const cleanPath = pathname.split(/[?#]/, 1)[0];
  const path = cleanPath === "/" ? "/" : `${cleanPath.replace(/\/+$/, "")}/`;
  const page = path === "/join/" && basicOnboardingAvailable
    ? { name: "Membership", description: import.meta.env.VITE_GOLDEN_PASS_CHECKOUT_ENABLED === "true"
        ? "Explore free membership, lab access and the annual Golden Pass at Armature AI Labs in HSR Layout, Bengaluru."
        : deskCheckoutAvailable
          ? "Explore free membership and desk passes at Armature AI Labs in HSR Layout, Bengaluru."
          : "Explore free membership and private identity review at Armature AI Labs in HSR Layout, Bengaluru." }
    : Object.hasOwn(pages, path) ? pages[path] : undefined;
  if (!page) {
    const segment = path.split("/")[1];
    const unlisted = unlistedPages[path] ?? equipmentSharePages[path];
    const name = unlisted?.name ?? (path === "/components/request/" ? "Component Request"
      : Object.hasOwn(operationalNames, segment) ? operationalNames[segment] : "Page Not Found");
    return {
      title: `${name} | ${SITE_NAME}`,
      description: unlisted?.description ?? "This page is not part of the public search index. Explore the public lab website or contact hello@armatureailabs.com for information.",
      indexable: false,
      robots: "noindex, follow",
      type: "website",
      image: SOCIAL_IMAGE,
      imageAlt: "Armature AI Labs — The Physical AI and Robotics Lab, HSR Layout, Bengaluru",
      imageWidth: 1200, imageHeight: 627
    };
  }

  const canonical = `${SITE_URL}${path}`;
  const venture = path === venturePassPath;
  const golden = path === "/golden-pass/";
  const article = path === "/blog/model-hardware-standard/";
  const image = article ? `${SITE_URL}/blog-covers/mhs-common-interface.png`
    : path === "/about/" ? `${SITE_URL}/about/who-we-are-social.png`
      : venture ? `${SITE_URL}/brand/editorial-2026-09/social/venture-partner-pass-1200x630.png`
        : golden ? `${SITE_URL}/brand/editorial-2026-09/social/golden-pass-1200x630.png` : SOCIAL_IMAGE;
  const imageAlt = article ? "Abstract instruments aligned around a shared connector"
    : path === "/about/" ? "Concept illustration of a shared physical AI lab"
      : venture ? "Venture Partner Pass from Armature AI Labs, with a diagram linking founder discovery, previews and showcases"
        : golden ? "Brushed metal Golden Pass annual membership card by Armature AI Labs"
          : "Armature AI Labs — The Physical AI and Robotics Lab, HSR Layout, Bengaluru";
  const imageWidth = article ? 1672 : 1200;
  const imageHeight = article ? 941 : path === "/about/" || venture || golden ? 630 : 627;
  const graph: JsonLd[] = [organization, {
    "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: `${SITE_URL}/`,
    name: SITE_NAME, publisher: { "@id": organization["@id"] }, inLanguage: "en"
  }, {
    "@type": "WebPage", "@id": `${canonical}#webpage`, url: canonical,
    name: page.name, description: page.description,
    isPartOf: { "@id": `${SITE_URL}/#website` }, about: { "@id": organization["@id"] }, inLanguage: "en"
  }];
  if (path !== "/") {
    const ancestors = ["/", ...(page.parent ? [page.parent] : []), path];
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: ancestors.map((item, index) => ({
        "@type": "ListItem", position: index + 1,
        name: item === "/" ? "Home" : pages[item].name, item: `${SITE_URL}${item}`
      }))
    });
  }
  if (article) graph.push({
    "@type": "BlogPosting", "@id": `${canonical}#article`,
    headline: page.name, description: page.description,
    image: { "@type": "ImageObject", url: image, width: imageWidth, height: imageHeight },
    mainEntityOfPage: { "@id": `${canonical}#webpage` },
    author: { "@id": organization["@id"] }, publisher: { "@id": organization["@id"] },
    datePublished: "2026-09-13", dateModified: "2026-09-17", inLanguage: "en"
  });
  return {
    title: `${page.name} | ${SITE_NAME}`, description: page.description,
    canonical, indexable: true, robots: "index, follow, max-image-preview:large",
    type: article ? "article" : "website", image,
    imageAlt, imageWidth, imageHeight,
    structuredData: { "@context": "https://schema.org", "@graph": graph }
  };
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]!);

export function renderSeoHead(page: PageSeo): string {
  const meta = (attribute: "name" | "property", key: string, value: string) =>
    `<meta data-seo ${attribute}="${key}" content="${escapeHtml(value)}">`;
  return [
    `<title data-seo>${escapeHtml(page.title)}</title>`,
    meta("name", "description", page.description), meta("name", "robots", page.robots),
    ...(page.canonical ? [`<link data-seo rel="canonical" href="${escapeHtml(page.canonical)}">`] : []),
    meta("property", "og:title", page.title), meta("property", "og:description", page.description),
    meta("property", "og:type", page.type), meta("property", "og:site_name", SITE_NAME),
    ...(page.canonical ? [meta("property", "og:url", page.canonical)] : []),
    meta("property", "og:image", page.image), meta("property", "og:image:width", String(page.imageWidth)),
    meta("property", "og:image:height", String(page.imageHeight)), meta("property", "og:image:alt", page.imageAlt),
    meta("name", "twitter:card", "summary_large_image"), meta("name", "twitter:title", page.title),
    meta("name", "twitter:description", page.description), meta("name", "twitter:image", page.image),
    meta("name", "twitter:image:alt", page.imageAlt),
    ...(page.structuredData ? [`<script data-seo type="application/ld+json">${JSON.stringify(page.structuredData).replace(/</g, "\\u003c")}</script>`] : [])
  ].join("\n");
}
