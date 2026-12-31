import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Env } from "./env.ts";

const remoteKeys = new Map<string, JWTVerifyGetKey>();
function keysOf(team: string): JWTVerifyGetKey {
  let keys = remoteKeys.get(team);
  if (!keys) remoteKeys.set(team, keys = createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`)));
  return keys;
}

/**
 * True only for the owner, proved by the token Cloudflare Access signs for this application.
 * Any missing setting, missing token or failed check means no.
 */
export async function isOwner(request: Request, env: Env, keys?: JWTVerifyGetKey): Promise<boolean> {
  const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: audience, OWNER_EMAIL: owner } = env;
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!team || !audience || !owner || !token) return false;
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(team)) return false;
  try {
    const { payload } = await jwtVerify(token, keys ?? keysOf(team), { issuer: team, audience, algorithms: ["RS256"], requiredClaims: ["exp", "email"] });
    return typeof payload.email === "string" && payload.email.toLowerCase() === owner.toLowerCase();
  } catch {
    return false;
  }
}
