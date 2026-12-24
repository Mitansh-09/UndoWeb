import test from "node:test";
import assert from "node:assert/strict";
import { chooseTools } from "../assistant-policy.mjs";
const tools = [
  "website_get_transaction",
  "website_recover",
  "website_replace_event",
  "recovery_analyst",
].map((name) => ({ function: { name } }));
const user = (content) => ({ role: "user", content });
const result = (blocked) => ({
  role: "tool",
  content: JSON.stringify({
    action: "https://example.org/undoweb#get_transaction",
    status: "succeeded",
    result: { plan: { blocked, actions: [{ name: "Hotel" }] } },
  }),
});
test("follow-up recovery advice reads once and cannot trigger a write", () => {
  const messages = [
    user("What happened to my hotel, shuttle and event?"),
    result(true),
    user("So how can i recover it?"),
  ];
  assert.deepEqual(chooseTools(messages, tools), [tools[0]]);
  assert.deepEqual(chooseTools([...messages, result(true)], tools), []);
  assert.deepEqual(
    chooseTools(
      [
        ...messages,
        { role: "tool", content: "Invalid arguments.expectedVersion." },
      ],
      tools,
    ),
    [],
  );
});
test("a cancellation following a status check requires a resolved trip", () => {
  const request = user("Cancel my bookings");
  assert.deepEqual(chooseTools([request, result(true)], tools), []);
  assert.deepEqual(chooseTools([request, result(false)], tools), [tools[1]]);
  assert.deepEqual(
    chooseTools([request, result(false), result(false)], tools),
    [],
  );
});
