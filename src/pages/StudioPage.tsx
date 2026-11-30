import { Check, Copy, ExternalLink, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import { Section } from "../components/Primitives";
import "./StudioPage.css";

export const DEFAULT_DUCK = "duck-c4ef.local";
export const HOTSPOT_ADDRESS = "10.42.0.1";
const RECENT_KEY = "armature-studio-recent";
const STUDIO_REPO = "https://github.com/armature-ai-labs/armature-studio";
const HARDWARE_CHECK_GUIDE = STUDIO_REPO + "/blob/main/docs/HARDWARE_CHECK.md";
const DUCK_GUIDE = "https://github.com/armature-ai-labs/Armature-Duck-2.0";
const HARDWARE_CHECK_COMMAND = "tools/hwcheck-remote.sh radxa@duck-c4ef.local";

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;

/** Accepts "duck-c4ef.local", "192.168.1.20", "http://duck.local:8000/"; returns a bare host or null. */
export function normalizeDuckAddress(raw: string): string | null {
  const host = raw.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").replace(/:\d{1,5}$/, "");
  if (!host) return null;
  if (/^[\d.]+$/.test(host)) return IPV4.test(host) ? host : null;   // digits-only must be a real IPv4
  return HOSTNAME.test(host) ? host.toLowerCase() : null;
}

/** Armature Studio runs on the duck itself, on port 8000. */
export function studioUrl(host: string) {
  return "http://" + host + ":8000/";
}

function readRecent(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === "string" && normalizeDuckAddress(item) === item).slice(0, 3) : [];
  } catch {
    return [];
  }
}

function saveRecent(host: string, current: string[]) {
  const next = [host, ...current.filter((item) => item !== host)].slice(0, 3);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable (private mode); the launcher still works.
  }
  return next;
}

const checks = [
  ["15 servos", "Right leg IDs 10-14, left leg 20-24, head 30-34, each named by joint"],
  ["Bus IMU", "IMU board at bus ID 200, detected by the controller at boot"],
  ["Battery", "2S pack voltage, expected 6.6-8.6 V"],
  ["ToF depth sensor", "One 8x8 depth frame from the sensor service"],
  ["Camera", "IMX219 detected by the kernel, camera service and source setting"],
  ["Gamepad and Wi-Fi", "Paired controllers and network state"]
] as const;

const steps = [
  ["Flash the SD card", <>Write the Armature Duck 2.0 image for the Radxa ZERO 3W. Follow the <a href={DUCK_GUIDE}>Armature Duck 2.0 guide</a>.</>],
  ["Power the duck", <>Insert the card and switch on the battery. The first boot expands the storage and takes about a minute.</>],
  ["Join a network", <>Without Wi-Fi, the duck starts a hotspot named <span className="mono">Microduck-XXXX</span>. Join it, open Studio at {HOTSPOT_ADDRESS}, then add your Wi-Fi under Settings.</>],
  ["Open Armature Studio", <>On the same network as the duck, enter its address above. The default name is printed in Studio and starts with <span className="mono">duck-</span>.</>]
] as const;

export function StudioPage() {
  const [address, setAddress] = useState(DEFAULT_DUCK);
  const [recent, setRecent] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  useEffect(() => setRecent(readRecent()), []);

  const host = normalizeDuckAddress(address);

  function open(target: string | null, event?: { preventDefault(): void }) {
    event?.preventDefault();
    if (!target) {
      setError("Enter the duck's name, such as duck-c4ef.local, or its IP address, such as 192.168.1.20.");
      return;
    }
    setError("");
    setRecent((current) => saveRecent(target, current));
    window.open(studioUrl(target), "_blank", "noopener");
  }

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(HARDWARE_CHECK_COMMAND);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="studio-page">
      <header className="studio-hero">
        <div className="wrap studio-hero-grid">
          <div className="studio-hero-copy">
            <span className="studio-kicker mono">Robot console · runs on your duck</span>
            <h1>Armature Studio</h1>
            <p className="hero-copy">
              The engineering console for the Armature Duck 2.0. It runs on the robot and opens in any browser on the same network:
              servo setup and calibration, IMU orientation, gamepad pairing, camera and ToF depth views, actions, models and logs.
            </p>
            <p className="studio-note">
              Armature Studio talks to the duck directly on your local network, so this page opens it rather than hosting it.
              Your browser connects to the duck, not to armatureailabs.com.
            </p>
          </div>

          <form className="studio-launcher" onSubmit={(event) => open(host, event)} noValidate>
            <h2>Open your duck</h2>
            <label htmlFor="studio-address" className="mono">Duck name or IP address</label>
            <div className="studio-address-row">
              <input
                id="studio-address"
                name="address"
                value={address}
                onChange={(event) => { setAddress(event.target.value); setError(""); }}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                inputMode="url"
                aria-invalid={Boolean(error)}
                aria-describedby="studio-address-help studio-address-error"
              />
              <span className="studio-port mono" aria-hidden="true">:8000</span>
            </div>
            <p id="studio-address-help" className="studio-help">Use the same Wi-Fi as the duck. If nothing loads, check the network and that the duck has finished booting.</p>
            <p id="studio-address-error" className="studio-error" role="alert">{error}</p>
            <div className="studio-actions">
              <a
                className="button button-primary"
                href={studioUrl(host ?? DEFAULT_DUCK)}
                target="_blank"
                rel="noopener"
                onClick={(event) => open(host, event)}
              >
                Open Armature Studio <ExternalLink aria-hidden="true" />
              </a>
              <a
                className="button button-quiet"
                href={studioUrl(HOTSPOT_ADDRESS)}
                target="_blank"
                rel="noopener"
                onClick={(event) => open(HOTSPOT_ADDRESS, event)}
              >
                <Wifi aria-hidden="true" /> On the duck's hotspot
              </a>
            </div>
            {recent.length > 0 && (
              <div className="studio-recent">
                <span className="mono">Recent on this browser</span>
                <ul>
                  {recent.map((item) => (
                    <li key={item}>
                      <a href={studioUrl(item)} target="_blank" rel="noopener" onClick={(event) => open(item, event)}>{item}</a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>
        </div>
      </header>

      <Section number="01" title="Before you open it" lede="Studio is installed with the duck's firmware image. Four steps from a blank card to the console.">
        <ol className="studio-steps">
          {steps.map(([title, body], index) => (
            <li key={title}>
              <span className="studio-step-number mono">{String(index + 1).padStart(2, "0")}</span>
              <div><h3>{title}</h3><p>{body}</p></div>
            </li>
          ))}
        </ol>
      </Section>

      <Section number="02" title="Check the electronics" lede="A read-only hardware check confirms the duck recognizes each part. It never enables torque, moves a joint or writes to a servo.">
        <ul className="studio-checks">
          {checks.map(([part, detail]) => (
            <li key={part}><h3>{part}</h3><p>{detail}</p></li>
          ))}
        </ul>
        <div className="studio-command">
          <code>{HARDWARE_CHECK_COMMAND}</code>
          <button type="button" onClick={() => void copyCommand()} aria-label="Copy hardware check command">
            {copied === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied === "copied" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy"}
          </button>
        </div>
        <p className="studio-status" role="status" aria-live="polite">
          {copied === "failed" ? "The command could not be copied. Select it and copy it manually." : ""}
        </p>
        <p className="studio-links">
          Run it from a checkout of <a href={STUDIO_REPO}>armature-studio</a>. The <a href={HARDWARE_CHECK_GUIDE}>hardware check guide</a> explains
          each result and a part-by-part bring-up order.
        </p>
      </Section>

      <Section number="03" title="Source and licences" lede="Armature Studio is open source and maintained by Armature AI Labs.">
        <div className="studio-source">
          <p>
            Source, issues and releases: <a href={STUDIO_REPO}>github.com/armature-ai-labs/armature-studio</a>.
            Based on Microduck Studio from the <a href="https://github.com/fanhao375/microduck-replica">microduck-replica</a> project,
            which builds on Pollen Robotics' Microduck.
          </p>
          <p>
            The code is Apache-2.0. The 3D duck model shown in Studio is CC BY-NC-SA 4.0 (non-commercial, share-alike).
            Not affiliated with or endorsed by Pollen Robotics.
          </p>
        </div>
      </Section>
    </div>
  );
}
