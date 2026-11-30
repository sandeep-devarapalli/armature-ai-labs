import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { JSDOM } from "jsdom";
import ts from "typescript";
import { legalEntity } from "../src/data/legalEntity.ts";

const directory = path.resolve(process.argv[2] ?? "dist");
const origin = "https://armatureailabs.com";
const excluded = /^\/(?:admin|auth|onboarding|dashboard|profile|book|bookings|check-in|financials|kiosk|inventory|lockers|consumables|toolkits|component-requests|members|membership|equipment|procurement)(?:\/|$)|^\/components\/request\//;
const failures = [];
const titles = new Set();
const headings = new Set();
const canonicals = new Set();
const legalPages = {
  "/contact/": "Contact Us",
  "/terms/": "Terms and Conditions",
  "/refund-policy/": "Cancellation and Refund Policy",
  "/shipping-policy/": "Shipping and Delivery Policy",
  "/privacy/": "Your information, handled with care."
};

function requiredMeta(document, selector) {
  const elements = document.head.querySelectorAll(selector);
  assert.equal(elements.length, 1, `Expected exactly one ${selector}`);
  const value = elements[0].getAttribute("content")?.trim();
  assert.ok(value, `Empty ${selector}`);
  return value;
}

function checkBody(document, pathname) {
  const root = document.querySelector("#root");
  const main = root?.querySelector("main");
  assert.ok(main, "No server-rendered main content");
  assert.equal(main.querySelectorAll("h1").length, 1, "Expected one main H1");
  assert.ok(main.querySelector("h1").textContent.trim(), "Empty H1");
  assert.ok(main.textContent.replace(/\s+/g, " ").trim().length > 120, "Main is empty or only a loading shell");
  assert.equal(root.getAttribute("data-prerendered-path"), pathname.replace(/\/+$/, "") || "/");
  const footer = root.querySelector(".app-shell > footer");
  assert.ok(footer, "Missing shared site footer");
  assert.ok(footer.textContent.includes(legalEntity.labAddress.formatted), "Footer is missing the current lab address");
  for (const route of Object.keys(legalPages)) {
    assert.ok(footer.querySelector(`a[href="${route}"], a[href="${route.slice(0, -1)}"]`), `Footer is missing ${route}`);
  }
  if (legalPages[pathname]) {
    assert.equal(main.querySelector("h1").textContent.trim(), legalPages[pathname], "Wrong policy heading");
    assert.ok(main.textContent.includes(legalEntity.name), "Policy is missing the legal entity");
  }
}

function checkPostalAddresses(value) {
  let count = 0;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node["@type"] === "PostalAddress" || Array.isArray(node["@type"]) && node["@type"].includes("PostalAddress")) {
      const address = legalEntity.labAddress;
      const expected = {
        streetAddress: `${address.street}, ${address.locality}`,
        addressLocality: address.city,
        addressRegion: address.state,
        postalCode: address.postalCode,
        addressCountry: address.country
      };
      for (const [field, text] of Object.entries(expected)) {
        assert.equal(node[field], text, `PostalAddress ${field} must match the shared lab address`);
      }
      count += 1;
    }
    Object.values(node).forEach(visit);
  }
  visit(value);
  return count;
}

async function checkAddressText(current) {
  for (const entry of await readdir(current, { withFileTypes: true })) {
    const filename = path.join(current, entry.name);
    if (entry.isDirectory()) await checkAddressText(filename);
    else if (entry.isFile() && /\.(?:html?|[cm]?js|css|json|xml|txt|md|webmanifest|svg)$/i.test(entry.name)) {
      const text = await readFile(filename, "utf8");
      assert.ok(!/560034|20th Main,/.test(text), `Superseded lab address in ${path.relative(directory, filename)}`);
      if (/\.html?$/i.test(entry.name)) {
        for (const script of text.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
          checkPostalAddresses(JSON.parse(script[1]));
        }
      }
    }
  }
}

const sitemap = new JSDOM(await readFile(path.join(directory, "sitemap.xml"), "utf8"), { contentType: "application/xml" });
const urls = [...sitemap.window.document.querySelectorAll("url > loc")].map((node) => node.textContent.trim());
sitemap.window.close();
assert.ok(urls.length >= 13, "Sitemap is missing public pages or catalog entries");
assert.equal(new Set(urls).size, urls.length, "Sitemap contains duplicates");
for (const pathname of ["/", "/about/", "/services/", "/projects/", "/branding/", "/studio/", "/blog/", "/blog/model-hardware-standard/", "/projects/electrofluidic-fiber-muscles/", "/building-vision/", "/ecosystem/", "/components/", "/maker-desk/", "/join/", ...Object.keys(legalPages)]) {
  assert.ok(urls.includes(`${origin}${pathname}`), `Sitemap is missing ${pathname}`);
}

for (const url of urls) {
  let dom;
  try {
    const parsed = new URL(url);
    assert.equal(parsed.origin, origin, "Wrong canonical origin");
    assert.equal(parsed.search + parsed.hash, "", "Sitemap includes a query or hash");
    assert.match(parsed.pathname, /^\/(?:[a-z0-9-]+\/)*$/, "Public canonical needs a trailing slash and safe path");
    assert.ok(!excluded.test(parsed.pathname) || ["/bookings/", "/bookings/equipment/"].includes(parsed.pathname),
      "Private, retired or alias URL is in sitemap");
    const filename = path.join(directory, parsed.pathname, "index.html");
    dom = new JSDOM(await readFile(filename, "utf8"));
    const document = dom.window.document;
    checkBody(document, parsed.pathname);
    const heading = document.querySelector("main h1").textContent.trim();
    assert.ok(!headings.has(heading), "Duplicate public H1 suggests a fallback page was copied into this route");
    headings.add(heading);
    assert.equal(document.head.querySelectorAll("title").length, 1, "Expected exactly one title");
    assert.ok(document.title.trim() && !titles.has(document.title), "Missing or duplicate title");
    titles.add(document.title);
    const canonical = document.head.querySelectorAll('link[rel="canonical"]');
    assert.equal(canonical.length, 1, "Expected exactly one canonical");
    assert.equal(canonical[0].getAttribute("href"), url, "Canonical does not match sitemap");
    assert.ok(!canonicals.has(url), "Duplicate canonical");
    canonicals.add(url);
    requiredMeta(document, 'meta[name="description"]');
    assert.doesNotMatch(requiredMeta(document, 'meta[name="robots"]'), /noindex/i);
    for (const key of ["title", "description", "image", "image:alt", "type", "site_name", "url"]) {
      requiredMeta(document, `meta[property="og:${key}"]`);
    }
    assert.equal(requiredMeta(document, 'meta[property="og:url"]'), url);
    for (const key of ["card", "title", "description", "image", "image:alt"]) {
      requiredMeta(document, `meta[name="twitter:${key}"]`);
    }
    const scripts = document.head.querySelectorAll('script[type="application/ld+json"]');
    assert.equal(scripts.length, 1, "Expected one structured-data graph");
    const schema = JSON.parse(scripts[0].textContent);
    assert.equal(schema["@context"], "https://schema.org");
    assert.ok(Array.isArray(schema["@graph"]) && schema["@graph"].length >= 3, "Structured graph is missing identity/page nodes");
    assert.ok(checkPostalAddresses(schema) > 0, "Structured graph is missing the lab PostalAddress");
  } catch (error) {
    failures.push(`${url}: ${error.message}`);
  } finally {
    dom?.window.close();
  }
}

try {
  await checkAddressText(directory);
} catch (error) {
  failures.push(`Lab address text: ${error.message}`);
}

for (const filename of ["app-shell.html", "404.html", "members/index.html", "team/index.html"]) {
  let dom;
  try {
    dom = new JSDOM(await readFile(path.join(directory, filename), "utf8"));
    const document = dom.window.document;
    assert.match(requiredMeta(document, 'meta[name="robots"]'), /noindex/i);
    assert.equal(document.querySelectorAll('link[rel="canonical"]').length, 0, "Nonindexable page has a public canonical");
    assert.equal(document.querySelectorAll('script[type="application/ld+json"]').length, 0, "Nonindexable page has public schema");
    if (filename === "app-shell.html") {
      assert.equal(document.querySelector("#root")?.childNodes.length, 0, "Operational shell contains prerendered private data");
    } else {
      checkBody(document, filename === "404.html" ? "/not-found/" : filename === "team/index.html" ? "/team/" : "/members/");
    }
  } catch (error) {
    failures.push(`${filename}: ${error.message}`);
  } finally {
    dom?.window.close();
  }
}

try {
  const robots = await readFile(path.join(directory, "robots.txt"), "utf8");
  assert.doesNotMatch(robots, /<html|<!doctype/i, "robots.txt is an HTML fallback");
  assert.match(robots, /^User-agent:\s*\*\s*$/im);
  assert.match(robots, /^Sitemap:\s*https:\/\/armatureailabs\.com\/sitemap\.xml\s*$/im);
} catch (error) {
  failures.push(`robots.txt: ${error.message}`);
}

try {
  const serviceWorker = await readFile(path.join(directory, "sw.js"), "utf8");
  const source = ts.createSourceFile("sw.js", serviceWorker, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  assert.equal(source.parseDiagnostics.length, 0, "Invalid service-worker JavaScript");
  const entries = [];
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "precacheAndRoute") {
      const manifest = node.arguments[0];
      assert.ok(manifest && ts.isArrayLiteralExpression(manifest), "Expected a literal precache manifest");
      for (const entry of manifest.elements) {
        assert.ok(ts.isObjectLiteralExpression(entry), "Expected a literal precache entry");
        const fields = {};
        for (const property of entry.properties) {
          assert.ok(ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)), "Expected static precache properties");
          fields[property.name.text] = ts.isStringLiteral(property.initializer) ? property.initializer.text : undefined;
        }
        entries.push(fields);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  for (const filename of ["index.html", "app-shell.html"]) {
    const revision = createHash("md5").update(await readFile(path.join(directory, filename))).digest("hex");
    const precacheUrl = filename === "app-shell.html" ? "app-shell" : filename;
    const matches = entries.filter((entry) => entry.url === precacheUrl);
    assert.equal(matches.length, 1, `Expected exactly one ${filename} precache entry`);
    assert.equal(matches[0].revision, revision, `${filename} precache revision does not match the final HTML`);
  }
  assert.ok(serviceWorker.includes('createHandlerBoundToURL("/app-shell")'), "SPA navigation must not display home-page HTML on other routes");
} catch (error) {
  failures.push(`sw.js: ${error.message}`);
}

if (failures.length) {
  console.error(`SEO artifact check failed (${failures.length}):\n${failures.join("\n")}`);
  process.exitCode = 1;
} else {
  console.log(`SEO artifacts passed: ${urls.length} initial-HTML public pages, unique titles/canonicals, metadata/schema, noindex shells and robots/sitemap.`);
}
