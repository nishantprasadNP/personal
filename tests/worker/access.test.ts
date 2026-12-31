import fs from "node:fs";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { DAY1, testWorker } from "./harness.ts";
import { workerSuite } from "./suite.ts";

const { w, sets, load, totals } = workerSuite();

describe("reading scans and review list", () => {
  it("serves listed scans and problem pages only, and counts nothing", async () => {
    await load(sets.bundle);
    const refs = await w.json("/api/papers/references") as { index: number }[];
    expect(refs).toHaveLength(3);
    for (const r of refs) expect((await w.get(`/api/papers/references/${r.index}`)).status).toBe(200);
    const text = await (await w.get("/api/papers/sources")).text();
    expect(text).not.toMatch(/"choice"|keyChoice|\.pdf|\/Users\//);
    const row = JSON.parse(text).rows.find((r: { year: number }) => r.year === 2018);
    expect(row).toMatchObject({ status: "ready", issues: expect.arrayContaining([{ type: "options-broken", number: 9, page: 2 }]) });
    expect((await w.get(`/api/papers/page?id=${encodeURIComponent(row.id)}&page=${row.issues[0].page}`)).status).toBe(200);
    for (const bad of ["/api/papers/references/3", "/api/papers/page?id=ref&page=0", `/api/papers/page?id=${encodeURIComponent(row.id)}&page=99`]) expect((await w.get(bad)).status, bad).toBe(404);
    expect(await w.json("/api/papers")).toMatchObject({ connected: true, hosted: true, scored: sets.bundle.items.length, scoredYears: [2018, 2025] });
    expect(await (await w.post("/api/papers/register", {})).json()).toMatchObject({ error: "import-only" });
    expect(await totals()).toMatchObject({ shown: 0 });
  });
});

describe("requests", () => {
  it("accepts changes only from its own pages, as small valid JSON, and ignores a client date", async () => {
    await load(sets.bundle);
    const body = { day: DAY1, slot: 1 };
    expect((await w.post("/api/quiz/reveal", body, { Origin: "https://evil.example" })).status).toBe(403);
    expect((await w.post("/api/quiz/reveal", body, { "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await w.get("/api/quiz/reveal", { method: "POST", body: JSON.stringify(body) })).status).toBe(403); // no origin
    expect((await w.post("/api/quiz/reveal", body, { "Content-Type": "text/plain" })).status).toBe(400);
    expect((await w.post("/api/quiz/reveal", { ...body, choice: "B" })).status).toBe(400);
    expect((await w.post("/api/quiz/reveal", { ...body, day: "x".repeat(3000) })).status).toBe(400);
    expect(await totals()).toMatchObject({ shown: 0 });
    expect(await w.json("/api/today?day=2027-05-01&now=0")).toMatchObject({ day: DAY1, prelimsDays: 146, mainsDays: 235 });
    expect((await w.get("/api/nothing")).status).toBe(404);
  });
});

describe("owner check", () => {
  const TEAM = "https://test-team.cloudflareaccess.com";
  it("lets only the signed-in owner reach pages or data, and refuses everyone when a setting is missing", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const other = await generateKeyPair("RS256");
    const jwks = JSON.stringify({ keys: [{ ...(await exportJWK(publicKey)), kid: "test", alg: "RS256" }] });
    const token = (over: { email?: string; aud?: string; iss?: string; exp?: string } = {}, key = privateKey) =>
      new SignJWT(over.email === "" ? {} : { email: over.email ?? "owner@test.invalid" }).setProtectedHeader({ alg: "RS256", kid: "test" })
        .setIssuer(over.iss ?? TEAM).setAudience(over.aud ?? "test-aud").setIssuedAt().setExpirationTime(over.exp ?? "5m").sign(key);
    const settings = { TEST_JWKS: jwks, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: "test-aud", OWNER_EMAIL: "Owner@test.invalid" };
    const locked = testWorker(settings);
    const unset = testWorker({ TEST_JWKS: jwks });
    try {
      await Promise.all([locked.fresh(), unset.fresh()]);
      const as = async (t: string | null, path = "/api/progress", app = locked) => (await app.get(path, t ? { headers: { "cf-access-jwt-assertion": t } } : {})).status;
      expect(await as(await token())).toBe(200);
      expect(await as(await token(), "/")).toBe(200);
      const refused = {
        none: null, garbage: "x.y.z", stranger: await token({ email: "someone@test.invalid" }), "no email": await token({ email: "" }), "other app": await token({ aud: "other" }),
        "other team": await token({ iss: "https://evil.cloudflareaccess.com" }), expired: await token({ exp: "-1m" }), "wrong key": await token({}, other.privateKey),
      };
      for (const [name, t] of Object.entries(refused)) for (const path of ["/api/progress", "/", "/index.html"]) expect(await as(t, path), `${name} ${path}`).toBe(403);
      const asset = /assets\/[^"]+\.js/.exec(fs.readFileSync("dist/index.html", "utf8"))![0];
      expect(await as(null, `/${asset}`)).toBe(403);
      expect(await as(await token(), "/api/progress", unset)).toBe(403);
    } finally { await Promise.all([locked.close(), unset.close()]); }
  }, 60_000);
});
