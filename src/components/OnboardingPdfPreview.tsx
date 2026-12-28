import { useEffect, useRef, useState } from "react";
import { renderOnboardingPdfPage } from "../lib/onboardingPdf";

export function OnboardingPdfPreview({ file, onReady }: { file: File; onReady: (image: File | null) => void }) {
  const [page, setPage] = useState("1");
  const [preview, setPreview] = useState<{ url: string; pageCount: number } | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  async function prepare() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setWorking(true);
    setPreview(null);
    setError("");
    onReady(null);
    try {
      const { image, pageCount } = await renderOnboardingPdfPage(file, Number(page), password, controller.signal);
      if (controller.signal.aborted) return;
      setNeedsPassword(false);
      setPassword("");
      setPreview({ url: URL.createObjectURL(image), pageCount });
      onReady(image);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof Error && failure.name === "PasswordException") {
        setNeedsPassword(true);
        setPassword("");
        setError(password ? "That password did not open the PDF. Try again." : "Enter the password to open this PDF on your device.");
      } else {
        setError(failure instanceof Error ? failure.message : "This PDF could not be previewed.");
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setWorking(false);
    }
  }

  return (
    <div className="ol-pdf-preview">
      <label>PDF page number
        <input type="number" min={1} step={1} inputMode="numeric" value={page} disabled={working}
          onChange={event => { setPage(event.target.value); setPreview(null); setError(""); onReady(null); }} />
      </label>
      <p>Choose the page that shows your ID. Only the image of that page is submitted.</p>
      {needsPassword && <label>PDF password
        <input type="password" autoComplete="off" value={password} disabled={working} onChange={event => setPassword(event.target.value)} />
      </label>}
      <button className="button secondary" type="button" disabled={working || (needsPassword && !password)} onClick={() => void prepare()}>
        {working ? "Preparing PDF page…" : "Preview PDF page"}
      </button>
      {error && <p role="alert">{error}</p>}
      {preview && <>
        <p role="status">Previewing page {page} of {preview.pageCount}. Check that your ID is readable before submitting.</p>
        <img src={preview.url} alt="Selected government ID page preview" />
      </>}
    </div>
  );
}
