/** No byte moved for this long: the connection is gone, even if the phone did not say so. */
const STALL_MS = 60_000;
/** Everything was sent, and the storage is putting a large file together. */
const CLOSING_MS = 300_000;

/** Sends a video straight to the storage, with its progress. `fetch` cannot report how much was sent. */
export function sendFile(url: string, file: File, onPercent: (percent: number) => void, headers: Record<string, string> = {}): Promise<boolean> {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => x.abort(), ms); };
    const end = (ok: boolean) => { clearTimeout(timer); resolve(ok); };
    x.upload.onprogress = (e) => {
      const done = e.total > 0 && e.loaded >= e.total;
      watch(done ? CLOSING_MS : STALL_MS);
      if (e.total > 0) onPercent(Math.min(99, Math.floor((e.loaded / e.total) * 100))); // 100 is said only when it was saved
    };
    x.onload = () => end(x.status >= 200 && x.status < 300);
    x.onerror = x.onabort = () => end(false);
    x.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    watch(STALL_MS);
    x.send(file);
  });
}
