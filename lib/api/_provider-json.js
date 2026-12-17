// Limit decoded bytes as well as declared bytes. A chunked or compressed
// response need not have an accurate Content-Length. Leaving an async
// iteration early cancels the underlying fetch stream.
async function readProviderJson(response, maxBytes) {
  if (response.status !== 200 || !response.body || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks, bytes).toString("utf8"));
  } catch {
    return null;
  }
}

module.exports = { readProviderJson };
