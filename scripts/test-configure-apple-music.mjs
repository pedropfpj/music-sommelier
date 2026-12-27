import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { mkdtemp, rm, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { signAppleMusicToken, checkCatalogAccess, storeLocalToken } from "./configure-apple-music.mjs";

test("developer token uses a short-lived ES256 signature", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pem = privateKey.export({ format: "pem", type: "pkcs8" });
  const { token, exp } = signAppleMusicToken("A123456789", "K123456789", pem, 100);
  const [header, payload, signature] = token.split(".");
  const decode = s => JSON.parse(Buffer.from(s, "base64url"));
  assert.deepEqual(decode(header), { alg: "ES256", kid: "K123456789" });
  assert.deepEqual(decode(payload), { iss: "A123456789", iat: 100, exp });
  assert.equal(exp, 100 + 90 * 86400);
  assert.ok(verify("sha256", Buffer.from(header + "." + payload), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")));
  assert.throws(() => signAppleMusicToken("", "", pem));
});

test("only validate catalog metadata on the Apple host and reject a failed login", async t => {
  const request = t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url.origin + url.pathname, "https://api.music.apple.com/v1/catalog/br/search");
    return new Response(null, {status: 401});
  });
  await assert.rejects(checkCatalogAccess("test", "br"), /apple_status_401/);
  await assert.rejects(checkCatalogAccess("test", "../"), /invalid_storefront/);
  assert.equal(request.mock.callCount(), 1);
});

test("local token rotation preserves other settings and private file permissions", async t => {
  const dir = await mkdtemp(join(tmpdir(), "ss-config-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = pathToFileURL(join(dir, ".env.local"));
  await writeFile(file, "EXAMPLE=ok");
  await storeLocalToken(file, "one");
  await storeLocalToken(file, "two");
  assert.equal(await readFile(file, "utf8"), "EXAMPLE=ok\nSONIC_APPLE_MUSIC_DEVELOPER_TOKEN=two\n");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
});
