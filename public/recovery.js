// MIT: browser-safe recovery coordinator. Adapters expose create, status and cancel.
export const SERVICES = [
  {
    id: "hotel",
    name: "Harbor Hotel",
    item: "Two-night stay",
    price: 240,
    icon: "▦",
  },
  {
    id: "transport",
    name: "Metro Shuttle",
    item: "Airport transfer",
    price: 36,
    icon: "↗",
  },
  {
    id: "event",
    name: "City Events",
    item: "Museum experience",
    price: 48,
    icon: "◈",
  },
];
export class RecoveryEngine {
  constructor({
    adapters,
    store,
    clock = () => new Date().toISOString(),
    uuid = () => crypto.randomUUID(),
    services = SERVICES,
  }) {
    Object.assign(this, { adapters, store, clock, uuid, services });
    this.state = store.load() || {
      id: uuid(),
      version: 0,
      steps: [],
      events: [],
    };
    for (const step of this.state.steps.filter((s) => s.status === "pending")) {
      step.status = "failed";
      step.detail = "Interrupted before dispatch; no reservation attempted.";
    }
  }
  save() {
    this.state.version++;
    this.store.save(this.state);
    return this.state;
  }
  snapshot() {
    return structuredClone(this.state);
  }
  record(step, status, detail, receipt = null) {
    Object.assign(step, { status, detail });
    step.receipt = receipt;
    this.state.events.push({
      at: this.clock(),
      service: step.id,
      requestId: step.requestId,
      status,
      detail,
      receipt,
    });
    this.save();
  }
  async start(scenario = "mixed") {
    if (this.state.steps.length)
      return { ok: false, reason: "Resume or start a new transaction first." };
    if (!["mixed", "success"].includes(scenario))
      return { ok: false, reason: "Unknown scenario" };
    this.state.scenario = scenario;
    this.state.steps = this.services.map((service) => ({
      ...service,
      requestId: this.uuid(),
      status: "pending",
      detail: "Awaiting reservation",
    }));
    this.save();
    for (const step of this.state.steps) {
      this.record(
        step,
        "unknown",
        "Request dispatched; awaiting verified response.",
      );
      try {
        const response = await this.adapters[step.id].create({
          requestId: step.requestId,
          scenario,
        });
        this.record(step, response.status, response.message, response);
      } catch {
        this.record(
          step,
          "unknown",
          "Response lost. Reservation may have succeeded.",
        );
      }
    }
    return { ok: true, state: this.snapshot() };
  }
  async reconcile() {
    for (const step of this.state.steps.filter((s) => s.status === "unknown")) {
      try {
        const receipt = await this.adapters[step.id].status({
          requestId: step.requestId,
        });
        this.record(step, receipt.status, receipt.message, receipt);
      } catch {
        this.record(
          step,
          "unknown",
          "Status service unavailable. Kept unresolved.",
        );
      }
    }
    return this.snapshot();
  }
  plan() {
    const unknown = this.state.steps.filter((s) => s.status === "unknown");
    const failed = this.state.steps.some((s) => s.status === "failed");
    const replacement = this.state.steps.find(
      (s) =>
        s.id === "event" &&
        s.status === "failed" &&
        s.receipt?.provider === "event",
    );
    return {
      version: this.state.version,
      blocked: unknown.length > 0,
      alternative:
        !unknown.length &&
        replacement &&
        this.state.steps.every(
          (s) => s === replacement || s.status === "confirmed",
        )
          ? { service: "event", item: "Gallery experience", price: 48 }
          : null,
      actions: this.state.steps
        .filter((s) => s.status === "confirmed")
        .map((s) => ({
          service: s.id,
          name: s.name,
          requestId: s.requestId,
          action: "cancel",
          refund: s.price,
        })),
      reason: unknown.length
        ? "Verify unresolved outcomes first."
        : this.state.steps.length === 0
          ? "Run a scenario to generate a recovery plan."
          : this.state.steps.every((s) =>
                ["cancelled", "failed"].includes(s.status),
              )
            ? "All confirmed reservations have been released."
            : failed
              ? "A dependent reservation failed. Choose cancellation or an available alternative."
              : "You may release confirmed demo reservations if you wish.",
    };
  }
  async replaceFailedEvent({ expectedVersion }) {
    const plan = this.plan();
    if (plan.version !== expectedVersion || !plan.alternative)
      return { ok: false, reason: "No current alternative is available." };
    const step = this.state.steps.find(
      (s) => s.id === plan.alternative.service,
    );
    step.requestId = this.uuid();
    step.item = plan.alternative.item;
    this.record(
      step,
      "unknown",
      "Replacement approved and dispatched; awaiting provider receipt.",
    );
    try {
      const receipt = await this.adapters[step.id].create({
        requestId: step.requestId,
        scenario: "alternative",
      });
      this.record(step, receipt.status, receipt.message, receipt);
    } catch {
      this.record(
        step,
        "unknown",
        "Replacement outcome unknown. Verify before taking another action.",
      );
    }
    return { ok: true, state: this.snapshot() };
  }
  async recover({ expectedVersion }) {
    const plan = this.plan();
    if (
      plan.blocked ||
      expectedVersion !== plan.version ||
      !plan.actions.length
    )
      return {
        ok: false,
        reason: "Recovery plan is unavailable or stale. Refresh the plan.",
      };
    for (const action of plan.actions) {
      const step = this.state.steps.find((s) => s.id === action.service);
      this.record(
        step,
        "unknown",
        "Cancellation approved and dispatched. Awaiting receipt.",
      );
      try {
        const receipt = await this.adapters[step.id].cancel({
          requestId: step.requestId,
          cancelId: step.requestId + "-cancel",
        });
        this.record(step, receipt.status, receipt.message, receipt);
      } catch {
        this.record(
          step,
          "unknown",
          "Cancellation outcome unknown. Check status before any further action.",
        );
      }
    }
    return { ok: true, state: this.snapshot() };
  }
  reset() {
    if (
      this.state.steps.some((s) =>
        ["unknown", "confirmed", "pending"].includes(s.status),
      )
    )
      return {
        ok: false,
        reason:
          "Resolve existing reservations before starting a new transaction.",
      };
    this.state = {
      id: this.uuid(),
      version: this.state.version,
      steps: [],
      events: [],
    };
    this.save();
    return { ok: true };
  }
}
export function browserStore(key = "undoweb-transaction-v1") {
  return {
    load: () => JSON.parse(localStorage.getItem(key) || "null"),
    save: (value) => localStorage.setItem(key, JSON.stringify(value)),
  };
}
export function httpAdapter(origin, service) {
  const invoke = async (operation, args) => {
    const response = await fetch(origin + "/api/" + operation, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Service response unavailable");
    const record = await response.json();
    if (
      record.requestId !== args.requestId ||
      !["confirmed", "failed", "cancelled"].includes(record.status) ||
      typeof record.message !== "string"
    )
      throw Error("Unverified receipt");
    if (
      service &&
      (record.provider !== service.id ||
        record.amount !== (record.status === "failed" ? 0 : service.price))
    )
      throw Error("Provider or amount mismatch");
    if (
      record.status === "cancelled" &&
      (record.cancelId !== args.requestId + "-cancel" ||
        record.refund !== record.amount)
    )
      throw Error("Invalid cancellation");
    if (operation === "cancel" && record.status !== "cancelled")
      throw Error("Cancellation not confirmed");
    return record;
  };
  return {
    create: (args) => invoke("create", args),
    status: (args) => invoke("status", args),
    cancel: (args) => invoke("cancel", args),
  };
}
export async function exportReceipt(state) {
  const payload = JSON.stringify(state);
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(payload),
  );
  return {
    format: "undoweb-receipt/v1",
    state,
    sha256: Array.from(new Uint8Array(bytes), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join(""),
  };
}
export async function verifyReceipt(receipt) {
  if (
    receipt?.format !== "undoweb-receipt/v1" ||
    !Array.isArray(receipt.state?.steps) ||
    !Array.isArray(receipt.state.events) ||
    typeof receipt.state.id !== "string"
  )
    return false;
  return (await exportReceipt(receipt.state)).sha256 === receipt.sha256;
}

// Check a saved snapshot against trusted adapters. Never follow URLs from an imported file.
export async function compareProviders(receipt, services, adapters) {
  if (!(await verifyReceipt(receipt))) throw Error("Invalid checksum");
  const steps = receipt.state.steps;
  if (!steps.length || steps.length !== services.length)
    throw Error("Incomplete snapshot");
  const pairs = services.map((service) => {
    const step = steps.find((entry) => entry.id === service.id);
    if (
      !step ||
      typeof step.requestId !== "string" ||
      !/^[a-f0-9-]{36}$/.test(step.requestId)
    )
      throw Error("Unexpected provider or request");
    return { service, step };
  });
  return Promise.all(
    pairs.map(async ({ service, step }) => {
      try {
        const current = await adapters[service.id].status({
          requestId: step.requestId,
        });
        const matches =
          current.requestId === step.requestId &&
          current.provider === service.id &&
          current.status === step.status &&
          current.amount === step.receipt?.amount &&
          current.refund === step.receipt?.refund &&
          current.at === step.receipt?.at;
        return { name: service.name, match: matches, status: current.status };
      } catch {
        return { name: service.name, match: false, status: "unverified" };
      }
    }),
  );
}
