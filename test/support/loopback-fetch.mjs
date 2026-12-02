import http from "node:http";

// No pooled replacement sockets after watchdog abort; still exercises real HTTP serialization.
export function loopbackFetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method: options.method, headers: options.headers, signal: options.signal, agent: false }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text: async () => Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(options.body);
  });
}
