const maxOnboardingPdfBytes = 15_000_000;
export const maxOnboardingFileBytes = 5 * 1024 * 1024;

export function isOnboardingPdf(file: File) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

export async function renderOnboardingPdfPage(file: File, pageNumber: number, password: string, signal: AbortSignal) {
  if (!file.size || file.size > maxOnboardingPdfBytes) throw new Error("Choose a PDF up to 15 MB.");
  if (!Number.isInteger(pageNumber) || pageNumber < 1) throw new Error("Enter a valid PDF page number.");
  if (await file.slice(0, 5).text() !== "%PDF-") throw new Error("This file is not a readable PDF.");
  const [renderer, worker, data] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.min.mjs?url"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
    file.arrayBuffer(),
  ]);
  const pdf: typeof import("pdfjs-dist/legacy/build/pdf.mjs") = await import(/* @vite-ignore */ renderer.default);
  signal.throwIfAborted();
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const loading = pdf.getDocument({
    data,
    password: password || undefined,
    enableXfa: false,
    stopAtErrors: true,
    useWasm: false,
    isImageDecoderSupported: false,
    maxImageSize: 24_000_000,
    canvasMaxAreaInBytes: 24 * 1024 * 1024,
  });
  const canvas = document.createElement("canvas");
  let timedOut = false;
  const stop = () => { void loading.destroy().catch(() => {}); };
  const timeout = window.setTimeout(() => { timedOut = true; stop(); }, 12000);
  signal.addEventListener("abort", stop, { once: true });
  try {
    const document = await loading.promise;
    if (pageNumber > document.numPages) throw new Error(`Choose a page from 1 to ${document.numPages}.`);
    const page = await document.getPage(pageNumber);
    const natural = page.getViewport({ scale: 1 });
    if (!Number.isFinite(natural.width + natural.height) || Math.min(natural.width, natural.height) <= 0) {
      throw new Error("This PDF page cannot be previewed.");
    }
    const viewport = page.getViewport({ scale: 2200 / Math.max(natural.width, natural.height) });
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    await page.render({ canvas, viewport, annotationMode: pdf.AnnotationMode.DISABLE, background: "white" }).promise;
    const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.92));
    signal.throwIfAborted();
    if (!image || image.size > maxOnboardingFileBytes) throw new Error("The selected page could not fit the 5 MiB upload limit.");
    return { image: new File([image], "government-id.jpg", { type: "image/jpeg" }), pageCount: document.numPages };
  } catch (error) {
    if (timedOut) throw new Error("This PDF took too long to preview. Try a smaller PDF or a JPG or PNG.");
    if (error instanceof Error && ["InvalidPDFException", "UnknownErrorException"].includes(error.name)) {
      throw new Error("This PDF could not be rendered. Try a different PDF or upload a JPG or PNG.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener("abort", stop);
    await loading.destroy().catch(() => {});
    canvas.width = canvas.height = 0;
  }
}
