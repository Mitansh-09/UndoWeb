import { engine, run, config } from "./app.js";
const empty = { type: "object", properties: {}, additionalProperties: false };
function summary() {
  const { version, steps } = engine.snapshot();
  const plan = engine.plan();
  return {
    version,
    steps: steps.map(({ name, item, status, price, detail, receipt }) => ({
      refund: status === "cancelled" ? receipt?.refund : 0,
      name,
      item,
      status,
      price,
      detail,
    })),
    plan: {
      ...plan,
      actions: plan.actions.map(({ name, refund }) => ({ name, refund })),
    },
    origins: config.origins,
  };
}
async function perform(task) {
  const result = await run(task);
  return result.ok === false ? result : summary();
}
export function registerActions(actions) {
  actions.register({
    name: "get_transaction",
    description:
      "Read current transaction state with verified outcomes and recovery plan.",
    effect: "read",
    inputSchema: empty,
    execute: summary,
  });
  actions.register({
    name: "start_demo",
    description:
      "Run simulated trip reservations across three providers using the selected scenario.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      properties: { scenario: { type: "string", enum: ["mixed", "success"] } },
      required: ["scenario"],
      additionalProperties: false,
    },
    execute: ({ scenario }) => perform(() => engine.start(scenario)),
  });
  actions.register({
    name: "reconcile",
    description:
      "Read status of unknown requests from the original providers and persist verified outcomes.",
    effect: "write",
    inputSchema: empty,
    execute: () => perform(() => engine.reconcile()),
  });
  actions.register({
    name: "replace_event",
    description:
      "Book a proposed alternate event after verifying the original attempt failed. Read the transaction for current plan version. Runtime asks for confirmation.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      properties: { expectedVersion: { type: "integer", minimum: 0 } },
      required: ["expectedVersion"],
      additionalProperties: false,
    },
    execute: (args) => perform(() => engine.replaceFailedEvent(args)),
  });
  actions.register({
    name: "recover",
    description:
      "Cancel confirmed reservations when a dependency failed or the visitor wants to release a booking. Read current transaction first for the recovery plan version. Runtime asks for confirmation.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      properties: { expectedVersion: { type: "integer", minimum: 0 } },
      required: ["expectedVersion"],
      additionalProperties: false,
    },
    execute: (args) => perform(() => engine.recover(args)),
  });
}
