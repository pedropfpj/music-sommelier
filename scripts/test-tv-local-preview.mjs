import assert from "node:assert/strict";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// Test the same local routing Safari uses. Do not forward callbacks, account
// parameters or API traffic to another origin. No external requests.
const server = await startTestPreviewServer();
try {
  const named = server.baseUrl.replace("127.0.0.1","localhost");
  for (const route of ["/?tab=tv&lang=pt", "/index.html?lang=en&tab=tv&recommendation=0"]) {
    const reply = await fetch(server.baseUrl+route, {redirect:"manual"});
    assert.equal(reply.status,307);
    assert.equal(reply.headers.get("cache-control"),"no-store");
    assert.equal(reply.headers.get("location"),named+route+"#");
    const dest = await fetch(named+route,{redirect:"manual"});
    assert.equal(dest.status,200);
    assert.match(await dest.text(), /id="sonicTvPanel"/);
  }
  for (const route of ["/","/?tab=djs","/?tab=tv&code=local","/spotify-callback.html?tab=tv","/sonic-tv.js?tab=tv"]) {
    const reply = await fetch(server.baseUrl+route, {redirect:"manual"});
    assert.equal(reply.status,200,route);
    assert.equal(reply.headers.get("location"),null);
    await reply.body?.cancel();
  }
  console.log("PASS local TV address, original query, no redirect loop, unrelated tabs and OAuth callbacks");
} finally { await server.stop(); }
