import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkout } from "../../../scripts/shared/datamine";

const root = mkdtempSync(path.join(tmpdir(), "datamine-"));
const origin = path.join(root, "origin");
const git = (...args: string[]) => execFileSync("git", ["-C", origin, ...args], { stdio: "pipe" });

function commit(files: Record<string, string>) {
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(origin, name)), { recursive: true });
    writeFileSync(path.join(origin, name), body);
  }
  git("add", "-A");
  git("-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "-qm", "patch");
}

describe("checkout", () => {
  beforeAll(() => {
    mkdirSync(origin);
    git("init", "-q", "-b", "master");
    git("config", "uploadpack.allowFilter", "true");
    git("config", "core.autocrlf", "false");
    commit({ version: "2.63.0.1", "guns/a.blkx": "a\n", "guns/deep/b.blkx": "b", "models/tank.blkx": "tank" });
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const open = (dir: string, freshMs: number) =>
    checkout({ url: `file://${origin.replaceAll("\\", "/")}`, dir: path.join(root, dir), paths: ["/version", "/guns/"], freshMs });

  it("reads the folders asked for, and tells a missing file from a failure", async () => {
    const files = await open("read", 0);
    expect((await files.read("guns/a.blkx"))?.toString()).toBe("a\n");
    expect(await files.list("guns")).toEqual(["a.blkx"]);
    expect(await files.read("guns/none.blkx")).toBeNull();
    expect(await files.read("models/tank.blkx")).toBeNull();
  });

  it("follows neither a link nor a path out of the checkout", async () => {
    writeFileSync(path.join(root, "secret"), "key");
    // A link is a blob holding its target, whatever the system this runs on makes of links.
    writeFileSync(path.join(root, "target"), "../../secret");
    const blob = git("hash-object", "-w", path.join(root, "target")).toString().trim();
    git("update-index", "--add", "--cacheinfo", `120000,${blob},guns/link.blkx`);
    git("-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "-qm", "link");
    const files = await open("links", 0);
    expect((await files.read("guns/link.blkx"))?.toString()).toBe("../../secret");
    await expect(files.read("../secret")).rejects.toThrow("leads out of the datamine");
    await expect(files.read("guns/../../secret")).rejects.toThrow("leads out of the datamine");
    await expect(files.list("..")).rejects.toThrow("leads out of the datamine");
  });

  it("keeps to one patch while fresh, and moves to the newest after", async () => {
    await open("refresh", 0);
    commit({ version: "2.63.0.2" });
    expect((await (await open("refresh", 60_000)).read("version"))?.toString()).toBe("2.63.0.1");
    expect((await (await open("refresh", 0)).read("version"))?.toString()).toBe("2.63.0.2");
  });
});
