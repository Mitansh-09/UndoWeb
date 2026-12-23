import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SERVICES } from "./public/recovery.js";
const root = path.dirname(fileURLToPath(import.meta.url)),
  data = process.env.DATA_DIR || path.join(root, ".data");
fs.mkdirSync(data, { recursive: true });
const host = process.env.PUBLIC_HOST || "http://localhost";
const ports = [Number(process.env.PORT || 8080), 8081, 8082, 8083];
const origins = process.env.PEER_ORIGINS
  ? JSON.parse(process.env.PEER_ORIGINS)
  : Object.fromEntries(
      SERVICES.map((s, i) => [s.id, host + ":" + ports[i + 1]]),
    );
const mainOrigin = process.env.MAIN_ORIGIN || host + ":" + ports[0];
const kind = process.env.SITE_KIND;
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
function json(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(value));
}
function ledger(service) {
  const file = path.join(data, service + ".json");
  const records = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : {};
  return {
    records,
    save() {
      fs.writeFileSync(file + ".tmp", JSON.stringify(records));
      fs.renameSync(file + ".tmp", file);
    },
  };
}
async function handler(req, res, service) {
  const origin = req.headers.origin;
  if (origin === mainOrigin || Object.values(origins).includes(origin))
    res.setHeader("Access-Control-Allow-Origin", origin);
  if (req.method === "GET") res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/config.json")
    return json(res, 200, { service, origins, mainOrigin });
  if (url.pathname.startsWith("/api/") && service) {
    if (req.method !== "POST")
      return json(res, 405, { error: "POST required" });
    if (origin && origin !== mainOrigin && origin !== origins[service])
      return json(res, 403, { error: "Origin denied" });
    let args;
    try {
      let b = "";
      for await (const chunk of req) {
        b += chunk;
        if (b.length > 4096) throw Error();
      }
      args = JSON.parse(b);
    } catch {
      return json(res, 400, { error: "Invalid input" });
    }
    if (!/^[a-f0-9-]{36}$/.test(args.requestId || ""))
      return json(res, 400, { error: "Invalid request ID" });
    const { records, save } = ledger(service),
      id = args.requestId,
      op = url.pathname.split("/").pop();
    if (op === "status")
      return json(
        res,
        200,
        records[id] || {
          requestId: id,
          status: "unknown",
          message: "No provider record yet.",
        },
      );
    if (op === "create") {
      if (records[id]) return json(res, 200, records[id]);
      const failed = args.scenario === "mixed" && service === "event";
      records[id] = {
        requestId: id,
        provider: service,
        status: failed ? "failed" : "confirmed",
        message: failed
          ? "Inventory unavailable. No reservation created."
          : args.scenario === "alternative"
            ? "Gallery alternative confirmed by provider."
            : "Reservation confirmed by provider.",
        amount: failed ? 0 : SERVICES.find((s) => s.id === service).price,
        at: new Date().toISOString(),
      };
      save();
      if (args.scenario === "mixed" && service === "transport")
        return json(res, 504, {
          error: "Simulated gateway timeout after reservation processing",
        });
      return json(res, 200, records[id]);
    }
    if (op === "cancel") {
      const r = records[id];
      if (args.cancelId !== id + "-cancel" || !r || r.status === "failed")
        return json(res, 400, { error: "No cancellable reservation" });
      if (r.status !== "cancelled") {
        records[id] = {
          ...r,
          status: "cancelled",
          message: "Reservation released by provider.",
          refund: r.amount,
          cancelId: args.cancelId,
          at: new Date().toISOString(),
        };
        save();
      }
      return json(res, 200, records[id]);
    }
    return json(res, 404, { error: "Unknown operation" });
  }
  let name =
    url.pathname === "/"
      ? service
        ? "peer.html"
        : "index.html"
      : url.pathname.slice(1);
  if (
    name === "agent-manifest.json" ||
    name.endsWith(".network.json") ||
    name === "links.json" ||
    name === "agent-mcp.json" ||
    name.startsWith(".well-known/") ||
    name.startsWith("bridge/")
  ) {
    if (service) name = "peers/" + service + "/" + name;
  }
  const file = path.resolve(root, "public", name);
  if (!file.startsWith(path.join(root, "public") + path.sep))
    return json(res, 403, { error: "Forbidden" });
  try {
    const content = fs.readFileSync(file);
    res.writeHead(200, {
      "Content-Type": mime[path.extname(file)] || "application/octet-stream",
    });
    res.end(content);
  } catch {
    json(res, 404, { error: "Not found" });
  }
}
function listen(port, service) {
  http
    .createServer((req, res) =>
      handler(req, res, service).catch((error) => {
        console.error(error);
        if (!res.headersSent) json(res, 500, { error: "Service unavailable" });
        else res.end();
      }),
    )
    .listen(port, () => console.log(service || "UndoWeb", port));
}
if (kind) listen(ports[0], kind === "main" ? null : kind);
else {
  listen(ports[0], null);
  SERVICES.forEach((s, i) => listen(ports[i + 1], s.id));
}
