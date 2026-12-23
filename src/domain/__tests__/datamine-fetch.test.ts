import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchFile } from "../../../scripts/shared/fetch-file";

const URL = "https://example.test/file.blkx";

/** Answers each request with the next of these: a status, or a connection that drops. */
function answering(...answers: (number | "drops")[]) {
  const fetch = vi.fn(async () => {
    const answer = answers.shift();
    if (answer === "drops" || answer === undefined) throw new TypeError("fetch failed");
    return new Response(answer === 200 ? "body" : "", { status: answer });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("fetchFile", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("tries again after a server error, a rate limit and a dropped connection", async () => {
    const fetch = answering(503, 429, "drops", 200);
    const file = fetchFile(URL);
    await vi.runAllTimersAsync();
    expect((await file)?.toString()).toBe("body");
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("takes a 404 for an answer: the file is not there", async () => {
    const fetch = answering(404);
    expect(await fetchFile(URL)).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up with the status, rather than passing the file off as missing", async () => {
    const fetch = answering(503, 503, 503, 503, 503, 200);
    const failure = expect(fetchFile(URL)).rejects.toThrow(`${URL}: HTTP 503`);
    await vi.runAllTimersAsync();
    await failure;
    expect(fetch).toHaveBeenCalledTimes(5);
  });
});
