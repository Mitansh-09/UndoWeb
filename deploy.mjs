import fs from "node:fs";
import { execFileSync } from "node:child_process";
const domain = process.env.WORKERS_DOMAIN || "mitansh-09.workers.dev";
const peers = Object.fromEntries(
  ["hotel", "transport", "event"].map((id) => [
    id,
    "https://undoweb-" + id + "." + domain,
  ]),
);
const main = "https://undoweb." + domain;
const build = ".cloud";
fs.mkdirSync(build, { recursive: true });
for (const dir of ["tools", "public"])
  fs.cpSync(dir, build + "/" + dir, { recursive: true });
fs.copyFileSync("generate.mjs", build + "/generate.mjs");
execFileSync(process.execPath, ["generate.mjs"], {
  cwd: build,
  env: {
    ...process.env,
    CLOUD_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast",
    MAIN_ORIGIN: main,
    PEER_ORIGINS: JSON.stringify(peers),
  },
});
for (const id of [...Object.keys(peers), "main"]) {
  const dir = build + "/" + id;
  fs.mkdirSync(dir, { recursive: true });
  fs.cpSync(build + "/public", dir, {
    recursive: true,
    filter: (path) => !path.endsWith("/peers"),
  });
  if (id !== "main") {
    fs.cpSync(build + "/public/peers/" + id, dir, { recursive: true });
    fs.copyFileSync(dir + "/peer.html", dir + "/index.html");
  }
  const config = {
    name: id === "main" ? "undoweb" : "undoweb-" + id,
    main: "../cloud.mjs",
    compatibility_date: "2026-06-01",
    workers_dev: true,
    preview_urls: false,
    assets: { directory: "./" + id, binding: "ASSETS", run_worker_first: true },
    vars: { SERVICE: id, MAIN: main, PEERS: JSON.stringify(peers) },
    durable_objects: { bindings: [{ name: "RECORDS", class_name: "Ledger" }] },
    migrations: [{ tag: "v1", new_sqlite_classes: ["Ledger"] }],
    ...(id === "main" ? { ai: { binding: "AI" } } : {}),
  };
  fs.writeFileSync(build + "/" + id + ".json", JSON.stringify(config, null, 2));
}
