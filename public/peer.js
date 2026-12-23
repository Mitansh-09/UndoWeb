import { SERVICES, httpAdapter } from "./recovery.js";
const config = await fetch("/config.json").then((r) => r.json()),
  service = SERVICES.find((s) => s.id === config.service);
document.title = service.name;
document.getElementById("name").textContent = service.name;
document.getElementById("title").textContent = service.name;
document.getElementById("lookup").onsubmit = async (e) => {
  e.preventDefault();
  const out = document.getElementById("result");
  try {
    out.textContent = JSON.stringify(
      await httpAdapter(location.origin).status({
        requestId: document.getElementById("request").value.trim(),
      }),
      null,
      2,
    );
  } catch {
    out.textContent = "Unable to verify this request.";
  }
};

if (/^#[a-f0-9-]{36}$/.test(location.hash)) {
  document.getElementById("request").value = location.hash.slice(1);
  document.getElementById("lookup").requestSubmit();
}
