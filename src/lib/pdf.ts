/**
 * PDF.js for the server. It normally loads its worker by a path it works out at
 * run time, so the build does not see that file and leaves it out of the
 * deployed bundle. Importing the worker here by name puts it in the bundle, and
 * PDF.js uses the loaded copy. `npm run check:bundle` verifies this after a build.
 */
export async function loadPdfJs() {
  await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  return import("pdfjs-dist/legacy/build/pdf.mjs");
}