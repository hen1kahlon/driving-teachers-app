/**
 * Sends to our own server from a screen, and never waits for ever: with weak reception the answer may not come at all,
 * and a button would stay on "sending". No answer, for any reason, is `null`.
 * (`AbortSignal.timeout` is missing on older iPhones, so the clock is our own.)
 */
export async function post(path: string, body?: unknown, waitMs = 30_000): Promise<Response | null> {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), waitMs); // not cleared: it also covers reading the answer, and stopping a finished request does nothing
  const form = body instanceof FormData;
  try {
    return await fetch(path, {
      method: "POST", signal: stop.signal,
      headers: { accept: "application/json", ...(form || body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: form ? body : JSON.stringify(body) }),
    });
  } catch {
    return null;
  }
}

/** A photo or a PDF of up to 4 MB on a slow phone connection. */
export const FILE_WAIT_MS = 150_000;
