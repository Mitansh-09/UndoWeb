import {
  RecoveryEngine,
  SERVICES,
  browserStore,
  httpAdapter,
  exportReceipt,
  verifyReceipt,
  compareProviders,
} from "./recovery.js";
export const config = await fetch("/config.json").then((r) => r.json());
export const engine = new RecoveryEngine({
  adapters: Object.fromEntries(
    SERVICES.map((s) => [s.id, httpAdapter(config.origins[s.id], s)]),
  ),
  store: browserStore(),
});
const $ = (id) => document.getElementById(id);
const money = (n) => "$" + n.toLocaleString("en-US");
let busy = false,
  all = false;
function el(tag, text, cls) {
  const x = document.createElement(tag);
  x.textContent = text;
  if (cls) x.className = cls;
  return x;
}
let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 4500);
}
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", "/icons.svg#" + name);
  svg.classList.add("ico");
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}
for (const node of document.querySelectorAll("[data-icon]"))
  node.prepend(icon(node.dataset.icon));
$("docs").onclick = () => $("kit").showModal();
function highlight() {
  for (const a of document.querySelectorAll("nav a"))
    a.classList.toggle("active", a.hash === (location.hash || "#workspace"));
}
window.addEventListener("hashchange", highlight);
highlight();
const names = { hotel: "hotel", transport: "car-front", event: "ticket" };
function pill(status) {
  return el(
    "span",
    status === "pending"
      ? "Planned"
      : status[0].toUpperCase() + status.slice(1),
    "pill " + status,
  );
}
function stepRow(step) {
  const row = el("div", "", "step");
  const symbol = el("div", "", "service-icon " + step.id);
  symbol.append(icon(names[step.id]));
  const info = el("div", "");
  info.append(el("strong", step.name), el("small", step.item));
  row.append(
    symbol,
    info,
    pill(step.status),
    el("span", money(step.price), "price"),
  );
  if (step.detail) {
    const details = el("details", "", "booking");
    const summary = el("summary", "");
    summary.append(...row.childNodes, icon("chevron-down"));
    details.append(summary, el("p", step.detail));
    return details;
  }
  return row;
}
function logRow(event) {
  const row = el("details", "", "eventline");
  const title = el("summary", "");
  const service = SERVICES.find((s) => s.id === event.service);
  title.append(
    icon("chevron-down"),
    el("time", new Date(event.at).toLocaleTimeString()),
    el("strong", service.name),
    el("span", event.detail),
    pill(event.status),
  );
  row.append(title, el("pre", JSON.stringify(event, null, 2)));
  const id = event.requestId || event.receipt?.requestId;
  if (id) {
    const link = el("a", "Inspect at " + service.name + " ↗");
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.href = config.origins[event.service] + "/#" + encodeURIComponent(id);
    row.append(link);
  }
  return row;
}
function renderPlan(plan, overall) {
  const box = el("div", "", "plan-box");
  if (overall === "Ready") {
    box.append(
      el("h3", "What if a booking times out?"),
      el(
        "p",
        "The hotel confirms your stay and the museum sells out. The shuttle never replies. Find out whether it booked before you decide what to cancel.",
      ),
    );
  } else if (busy) {
    box.append(
      el("h3", "Checking provider records…"),
      el("p", "Each response is saved as it arrives."),
    );
  } else if (plan.blocked) {
    box.append(
      el("h3", "Check before you retry"),
      el(
        "p",
        "UndoWeb will look up the original request with the provider. This won’t create another booking.",
      ),
    );
  } else if (plan.actions.length) {
    box.append(
      el(
        "h3",
        plan.alternative
          ? "Keep the trip or cancel?"
          : "Confirmed reservations",
      ),
      el(
        "p",
        plan.alternative
          ? "The shuttle was booked. Keep both reservations and switch to the gallery for $48, or release the bookings below."
          : plan.reason,
      ),
    );
    for (const action of plan.actions) {
      const line = el("div", "", "plan-item");
      line.append(el("span", action.name), el("strong", money(action.refund)));
      box.append(line);
    }
  } else box.append(el("h3", "No bookings left"), el("p", plan.reason));
  $("plan").replaceChildren(box);
}
export function render() {
  const state = engine.snapshot(),
    steps = state.steps,
    plan = engine.plan();
  const confirmed = steps.filter((s) => s.status === "confirmed").length;
  const unknown = steps.filter((s) => s.status === "unknown").length;
  let overall = "Ready";
  if (busy) overall = "Processing";
  else if (unknown) overall = "Needs review";
  else if (confirmed === 3) overall = "Complete";
  else if (confirmed) overall = "Partial failure";
  else if (steps.length)
    overall = steps.some((s) => s.status === "cancelled")
      ? "Recovered"
      : "Unbooked";
  $("overall").textContent = overall;
  $("overall").className =
    unknown || overall === "Partial failure"
      ? "warn"
      : overall === "Recovered" || overall === "Complete"
        ? "good"
        : "";
  $("confirmed").textContent = confirmed;
  $("unknown").textContent = unknown;
  $("refund").textContent = money(
    steps
      .filter((s) => s.status === "cancelled")
      .reduce((n, s) => n + (s.receipt?.refund || 0), 0),
  );
  $("tx").textContent = steps.length
    ? "TX-" + state.id.slice(0, 8).toUpperCase()
    : "";
  $("steps").replaceChildren(
    ...(steps.length
      ? steps
      : SERVICES.map((s) => ({ ...s, status: "pending" }))
    ).map(stepRow),
  );
  renderPlan(plan, overall);
  $("events").replaceChildren(
    ...(state.events.length
      ? state.events
          .slice(all ? 0 : -5)
          .reverse()
          .map(logRow)
      : [
          el(
            "p",
            "Start a trip to see requests, approvals and provider receipts.",
          ),
        ]),
  );
  $("toggle-log").hidden = state.events.length <= 5;
  for (const id of ["start", "normal"]) $(id).hidden = !!steps.length;
  $("reset").hidden = !steps.length || !!confirmed || !!unknown || busy;
  $("reconcile").hidden = !plan.blocked || busy;
  $("recover").hidden = plan.blocked || !plan.actions.length || busy;
  $("replace").hidden = !plan.alternative || busy;
  $("export").hidden = !steps.length || busy;
  for (const id of [
    "start",
    "normal",
    "reconcile",
    "replace",
    "recover",
    "reset",
    "export",
  ])
    $(id).disabled = busy || $(id).hidden;
}
export async function run(fn) {
  if (busy) return { ok: false, reason: "Another operation is in progress" };
  busy = true;
  render();
  const execute = async () => {
    const latest = engine.store.load();
    if (latest) {
      engine.state = latest;
      for (const step of engine.state.steps.filter(
        (s) => s.status === "pending",
      )) {
        step.status = "failed";
        step.detail = "Interrupted before dispatch; no reservation attempted.";
      }
    }
    const result = await fn();
    if (result?.ok === false) toast(result.reason);
    return result;
  };
  try {
    return navigator.locks
      ? await navigator.locks.request("undoweb-transaction-v1", execute)
      : await execute();
  } catch (error) {
    toast(
      "Could not save or verify the operation. Check provider records before continuing.",
    );
    throw error;
  } finally {
    busy = false;
    render();
  }
}
window.addEventListener("storage", (event) => {
  if (event.key === "undoweb-transaction-v1" && !busy) {
    engine.state = engine.store.load() || engine.state;
    render();
  }
});
const refresh = engine.save.bind(engine);
engine.save = () => {
  const result = refresh();
  render();
  return result;
};
$("start").onclick = () => run(() => engine.start("mixed"));
$("normal").onclick = () => run(() => engine.start("success"));
$("reconcile").onclick = () => run(() => engine.reconcile());
$("replace").onclick = () => {
  const plan = engine.plan();
  $("review-title").textContent = "Approve alternate booking?";
  $("review-approve").textContent = "Book alternative";
  $("review-details").textContent =
    plan.alternative.item +
    " (" +
    money(plan.alternative.price) +
    ") at City Events. Keep the hotel and shuttle. Simulated booking.";
  $("review").returnValue = "";
  $("review").showModal();
  $("review").onclose = () => {
    if ($("review").returnValue === "approve")
      run(() => engine.replaceFailedEvent({ expectedVersion: plan.version }));
  };
};
$("recover").onclick = () => {
  const plan = engine.plan();
  $("review-title").textContent = "Approve recovery?";
  $("review-approve").textContent = "Approve cancellation";
  $("review-details").textContent = plan.actions
    .map((a) => "Cancel " + a.name + " (" + money(a.refund) + ")")
    .join("\n");
  $("review").returnValue = "";
  $("review").showModal();
  $("review").onclose = () => {
    if ($("review").returnValue === "approve")
      run(() => engine.recover({ expectedVersion: plan.version }));
  };
};
$("reset").onclick = () => run(() => engine.reset());
$("toggle-log").onclick = () => {
  all = !all;
  $("toggle-log").textContent = all ? "Show recent events" : "Show all events";
  render();
};
$("export").onclick = async () => {
  const file = await exportReceipt(engine.snapshot()),
    url = URL.createObjectURL(
      new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }),
    );
  const a = el("a", "");
  a.href = url;
  a.download = "undoweb-receipt.json";
  a.click();
  URL.revokeObjectURL(url);
};

$("verify").onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const status = $("verify-result");
  try {
    if (file.size > 2_000_000) throw Error();
    const receipt = JSON.parse(await file.text());
    if (!(await verifyReceipt(receipt))) {
      status.textContent = "Receipt integrity check failed.";
      return;
    }
    status.textContent = "Checksum matches the saved data.";
    const check = el("button", "Compare with live providers", "secondary");
    check.onclick = async () => {
      check.disabled = true;
      try {
        const results = await compareProviders(
          receipt,
          SERVICES,
          engine.adapters,
        );
        status.replaceChildren(
          el(
            "strong",
            results.every((r) => r.match)
              ? "All three provider records match."
              : "Some records differ or could not be verified.",
          ),
        );
        for (const result of results)
          status.append(
            el(
              "span",
              result.name +
                " · " +
                result.status +
                (result.match ? " · matches" : " · check record"),
              "comparison",
            ),
          );
      } catch {
        status.textContent =
          "This receipt does not match the trip provider format.";
      }
    };
    status.append(
      check,
      el(
        "span",
        "Shares each request ID only with its original demo provider.",
        "comparison",
      ),
    );
  } catch {
    status.textContent = "Choose an UndoWeb JSON receipt under 2 MB.";
  }
};
render();
