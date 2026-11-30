import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { DEFAULT_DUCK, HOTSPOT_ADDRESS, normalizeDuckAddress, studioUrl, StudioPage } from "../../src/pages/StudioPage";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe("duck address handling", () => {
  it("accepts names, IPs and pasted URLs and returns a bare host", () => {
    expect(normalizeDuckAddress(" duck-c4ef.local ")).toBe("duck-c4ef.local");
    expect(normalizeDuckAddress("192.168.1.20")).toBe("192.168.1.20");
    expect(normalizeDuckAddress("http://Duck-C4EF.local:8000/#/servos")).toBe("duck-c4ef.local");
    expect(normalizeDuckAddress("10.42.0.1:8000")).toBe("10.42.0.1");
  });

  it("rejects empty, malformed and script-like input", () => {
    for (const bad of ["", "   ", "999.1.1.1", "duck c4ef", "javascript:alert(1)", "-duck.local", "duck..local"]) {
      expect(normalizeDuckAddress(bad)).toBeNull();
    }
  });

  it("points at the Studio port on the duck", () => {
    expect(studioUrl("duck-c4ef.local")).toBe("http://duck-c4ef.local:8000/");
  });
});

describe("Armature Studio launcher", () => {
  it("brands the page and links the default duck and the hotspot without JavaScript help", () => {
    render(<MemoryRouter><StudioPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { level: 1, name: "Armature Studio" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Armature Studio/ })).toHaveAttribute("href", studioUrl(DEFAULT_DUCK));
    expect(screen.getByRole("link", { name: /hotspot/ })).toHaveAttribute("href", studioUrl(HOTSPOT_ADDRESS));
    for (const link of screen.getAllByRole("link", { name: /Open Armature Studio|hotspot/ })) {
      expect(link).toHaveAttribute("rel", "noopener");
      expect(link).toHaveAttribute("target", "_blank");
    }
  });

  it("opens the typed duck in a new tab and remembers it on this browser", () => {
    const opened = vi.fn();
    vi.stubGlobal("open", opened);
    render(<MemoryRouter><StudioPage /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Duck name or IP address"), { target: { value: "192.168.1.20" } });
    expect(screen.getByRole("link", { name: /Open Armature Studio/ })).toHaveAttribute("href", "http://192.168.1.20:8000/");
    fireEvent.click(screen.getByRole("link", { name: /Open Armature Studio/ }));
    expect(opened).toHaveBeenCalledWith("http://192.168.1.20:8000/", "_blank", "noopener");
    expect(JSON.parse(localStorage.getItem("armature-studio-recent") ?? "[]")).toEqual(["192.168.1.20"]);
    expect(screen.getByRole("link", { name: "192.168.1.20" })).toBeInTheDocument();
  });

  it("explains an invalid address instead of opening anything", () => {
    const opened = vi.fn();
    vi.stubGlobal("open", opened);
    render(<MemoryRouter><StudioPage /></MemoryRouter>);
    const input = screen.getByLabelText("Duck name or IP address");
    fireEvent.change(input, { target: { value: "not a duck" } });
    fireEvent.submit(input.closest("form")!);
    expect(opened).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the duck's name");
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  it("ignores tampered saved addresses", () => {
    localStorage.setItem("armature-studio-recent", JSON.stringify(["duck-a.local", "javascript:alert(1)", 42]));
    render(<MemoryRouter><StudioPage /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "duck-a.local" })).toHaveAttribute("href", "http://duck-a.local:8000/");
    expect(screen.queryByText("javascript:alert(1)")).not.toBeInTheDocument();
  });
});
