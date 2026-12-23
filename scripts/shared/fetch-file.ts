const ATTEMPTS = 5;

/**
 * A file's bytes, or null when the server says it is not there (404).
 *
 * An import reads thousands of small files, so now and then one request fails
 * for no lasting reason. Those are tried again, 1 to 8 seconds apart; one that
 * keeps failing throws, since taking it for a missing file would drop data.
 * The address is logged, so a key goes in a header, never in the URL.
 */
export async function fetchFile(url: string, init?: RequestInit): Promise<Buffer | null> {
  for (let attempt = 1; ; attempt++) {
    let problem: string;
    try {
      const response = await fetch(url, init);
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      if (response.status === 404) return null;
      const reason = (await response.text()).replace(/\s+/g, " ").trim().slice(0, 200);
      problem = `HTTP ${response.status} ${reason}`.trim();
    } catch (error) {
      problem = String(error);
    }
    if (attempt === ATTEMPTS) throw new Error(`${url}: ${problem}`);
    console.warn(`retry ${attempt}/${ATTEMPTS - 1}  ${url}: ${problem}`);
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
  }
}
