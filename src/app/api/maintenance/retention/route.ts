import { createPublicKey, verify, type JsonWebKeyInput } from "node:crypto";
import { getAdapter } from "@/lib/factory";
import { purgeExpiredFiles } from "@/lib/transfer-files";

export const runtime = "nodejs";

const issuer = "https://token.actions.githubusercontent.com";
const audience = "file-share-render-retention";
const workflow = "pavanxml/Quickshare1/.github/workflows/retention.yml@refs/heads/fresh-main";

async function isCleanupWorkflow(authorization: string | null) {
    if (!authorization?.startsWith("Bearer ")) return false;
    const parts = authorization.slice(7).split(".");
    if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return false;
    const [header, payload, signature] = parts;
    try {
        const { alg, kid } = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
        if (alg !== "RS256" || typeof kid !== "string") return false;
        const response = await fetch(issuer + "/.well-known/jwks", { next: { revalidate: 300 } });
        if (!response.ok) return false;
        const { keys } = await response.json() as { keys: (JsonWebKeyInput["key"] & { kid: string })[] };
        const jwk = keys.find(key => key.kid === kid && key.kty === "RSA");
        if (!jwk) return false;
        const key = createPublicKey({ key: jwk, format: "jwk" });
        if (!verify("RSA-SHA256", Buffer.from(header + "." + payload), key, Buffer.from(signature, "base64url"))) {
            return false;
        }
        const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        const now = Math.floor(Date.now() / 1000);
        return claims.iss === issuer && claims.aud === audience && claims.workflow_ref === workflow &&
            claims.ref === "refs/heads/fresh-main" &&
            typeof claims.nbf === "number" && claims.nbf <= now &&
            typeof claims.exp === "number" && now < claims.exp;
    } catch {
        return false;
    }
}

export async function POST(request: Request) {
    if (!await isCleanupWorkflow(request.headers.get("authorization"))) {
        return Response.json({ ok: false }, { status: 401 });
    }
    const now = Date.now();
    await Promise.all([getAdapter().purgeExpired?.(now), purgeExpiredFiles(now)]);
    return Response.json({ ok: true });
}
