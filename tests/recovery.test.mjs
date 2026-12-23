import test from "node:test";
import assert from "node:assert/strict";
import {
  RecoveryEngine,
  exportReceipt,
  verifyReceipt,
} from "../public/recovery.js";
function fixture() {
  let saved,
    cancels = 0,
    creates = 0,
    id = 0;
  const records = {};
  const adapters = Object.fromEntries(
    ["hotel", "transport", "event"].map((service) => [
      service,
      {
        create: async ({ requestId, scenario }) => {
          creates++;
          let status =
            service === "event" && scenario === "mixed"
              ? "failed"
              : "confirmed";
          records[requestId] = { status, message: status };
          if (service === "transport" && scenario === "mixed")
            throw Error("lost");
          return records[requestId];
        },
        status: async ({ requestId }) => records[requestId],
        cancel: async ({ requestId }) => {
          cancels++;
          return (records[requestId] = {
            status: "cancelled",
            message: "released",
          });
        },
      },
    ]),
  );
  const store = {
    load: () => saved,
    save: (value) => {
      saved = structuredClone(value);
    },
  };
  const make = () =>
    new RecoveryEngine({ adapters, store, uuid: () => String(++id) });
  return {
    make,
    get creates() {
      return creates;
    },
    get cancels() {
      return cancels;
    },
  };
}
test("mixed failure reconciles without repeat write, requires current approval version and cancels confirmed only", async () => {
  const f = fixture(),
    e = f.make();
  await e.start("mixed");
  assert.deepEqual(
    e.snapshot().steps.map((s) => s.status),
    ["confirmed", "unknown", "failed"],
  );
  assert.equal(e.plan().blocked, true);
  assert.equal(
    (await e.recover({ expectedVersion: e.plan().version })).ok,
    false,
  );
  const restored = f.make();
  await restored.reconcile();
  assert.equal(f.creates, 3);
  assert.deepEqual(
    restored.snapshot().steps.map((s) => s.status),
    ["confirmed", "confirmed", "failed"],
  );
  const plan = restored.plan();
  assert.equal(plan.actions.length, 2);
  assert.equal(
    (await restored.recover({ expectedVersion: plan.version - 1 })).ok,
    false,
  );
  await restored.recover({ expectedVersion: plan.version });
  assert.equal(f.cancels, 2);
  assert.deepEqual(
    restored.snapshot().steps.map((s) => s.status),
    ["cancelled", "cancelled", "failed"],
  );
  assert.equal(
    (await restored.recover({ expectedVersion: plan.version })).ok,
    false,
  );
  assert.equal(restored.reset().ok, true);
});
test("receipt checksum flags changed content", async () => {
  const e = fixture().make();
  await e.start();
  const receipt = await exportReceipt(e.snapshot());
  assert.equal(await verifyReceipt(receipt), true);
  receipt.state.steps[0].status = "cancelled";
  assert.equal(await verifyReceipt(receipt), false);
});
test("success flow permits user-approved cancellation", async () => {
  const e = fixture().make();
  await e.start("success");
  assert.equal(e.plan().actions.length, 3);
  await e.recover({ expectedVersion: e.plan().version });
  assert.equal(e.reset().ok, true);
});
test("a failed provider can be replaced only after unknown status is resolved and version is current", async () => {
  const f = fixture(),
    e = f.make();
  await e.start("mixed");
  // The fixture omits provider attestations; only a provider-identified failure enables alternatives.
  assert.equal(e.plan().alternative, null);
  await e.reconcile();
  const step = e.state.steps.find((s) => s.id === "event");
  step.receipt.provider = "event";
  e.save();
  const plan = e.plan();
  assert.ok(plan.alternative);
  assert.equal(
    (await e.replaceFailedEvent({ expectedVersion: plan.version - 1 })).ok,
    false,
  );
  await e.replaceFailedEvent({ expectedVersion: plan.version });
  assert.equal(
    e.snapshot().steps.find((s) => s.id === "event").status,
    "confirmed",
  );
});
test("a stale approval cannot release a later trip", async () => {
  const engine = fixture().make();
  await engine.start("success");
  const old = engine.plan().version;
  await engine.recover({ expectedVersion: old });
  engine.reset();
  await engine.start("success");
  assert.equal((await engine.recover({ expectedVersion: old })).ok, false);
  assert.equal(engine.plan().actions.length, 3);
});
test("cancel timeout remains unknown until verified without resubmission", async () => {
  const engine = fixture().make();
  await engine.start("success");
  const cancel = engine.adapters.hotel.cancel;
  engine.adapters.hotel.cancel = async (args) => {
    await cancel(args);
    throw Error("response lost");
  };
  await engine.recover({ expectedVersion: engine.plan().version });
  assert.equal(engine.plan().blocked, true);
  assert.equal(engine.reset().ok, false);
  await engine.reconcile();
  assert.equal(engine.snapshot().steps[0].status, "cancelled");
  assert.equal(engine.plan().actions.length, 0);
});
test("mismatched receipts and missing status records stay unresolved", async () => {
  const { httpAdapter } = await import("../public/recovery.js");
  const original = globalThis.fetch;
  try {
    for (const receipt of [
      { requestId: "different", status: "confirmed", amount: 240 },
      { requestId: "one", status: "unknown" },
      { requestId: "one", status: "confirmed", amount: 500 },
    ]) {
      globalThis.fetch = async () =>
        Response.json({ ...receipt, provider: "hotel", message: "test" });
      await assert.rejects(
        httpAdapter("https://example.com", { id: "hotel", price: 240 }).status({
          requestId: "one",
        }),
      );
    }
  } finally {
    globalThis.fetch = original;
  }
});
test("a valid historical checksum can still differ from live records", async () => {
  const { compareProviders } = await import("../public/recovery.js");
  const service = { id: "hotel", name: "Hotel" };
  const record = {
    requestId: crypto.randomUUID(),
    provider: "hotel",
    status: "confirmed",
    amount: 240,
    at: "today",
  };
  const receipt = await exportReceipt({
    id: "trip",
    events: [],
    steps: [
      {
        id: service.id,
        requestId: record.requestId,
        status: record.status,
        receipt: record,
      },
    ],
  });
  const check = (status) =>
    compareProviders(receipt, [service], {
      hotel: { status: async () => ({ ...record, status }) },
    });
  assert.equal((await check("confirmed"))[0].match, true);
  assert.equal((await check("cancelled"))[0].match, false);
});
