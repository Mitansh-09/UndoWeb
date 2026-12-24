import {
  current,
  chooseTools,
  argumentsFor,
  guidance,
} from "./assistant-policy.mjs";
export async function assistant(body, env, ledger) {
  const { messages, tools } = body;
  if (
    !Array.isArray(messages) ||
    !messages.length ||
    messages.length > 32 ||
    !messages.some(
      (m) => m.role === "system" && /reservation|UndoWeb/i.test(m.content),
    )
  )
    return new Response("Use the UndoWeb assistant.", { status: 400 });
  const model = "@cf/meta/llama-3.1-8b-instruct-fast";
  const turn = current(messages);
  const allowed = chooseTools(messages, tools ?? []);
  let content = "",
    calls = [];
  const call = (name, args) =>
    calls.push({
      index: 0,
      id: crypto.randomUUID(),
      type: "function",
      function: { name, arguments: JSON.stringify(args) },
    });
  const local = allowed[0]?.function.name.startsWith("website_");
  if (local) {
    const name = allowed[0].function.name;
    call(name, argumentsFor(name, turn));
  } else if (turn.count && turn.kind !== "peer" && turn.kind !== "read") {
    content = guidance(turn);
  } else if (turn.kind === "read" && !turn.count) {
    content = "Trip access is unavailable. Check Trip overview.";
  } else {
    const classify = turn.kind === "read";
    const fallback = classify
      ? guidance(turn)
      : "The demo model is unavailable. You can still use the trip controls.";
    if (await ledger.reserveQuota(new Date().toISOString().slice(0, 10))) {
      const turns = messages.map((m) => ({ ...m, content: m.content ?? "" }));
      const input = classify
        ? [
            {
              role: "system",
              content:
                "Classify the latest UndoWeb question in context. Reply with exactly one word: cost (money, pricing, refunds), status (booking details or why it failed), receipt (evidence), keep (prefer to keep the trip or see the alternative), release (prefer to release all bookings), recovery (options, next steps or ambiguous follow-up), unrelated (clearly outside this travel simulation).",
            },
            ...turns
              .filter(
                (m) =>
                  ["user", "assistant"].includes(m.role) &&
                  m.content &&
                  !m.tool_calls,
              )
              .slice(-5)
              .map(({ role, content }) => ({
                role,
                content: content.slice(0, 800),
              })),
          ]
        : turns;
      try {
        const result = await env.AI.run(model, {
          messages: input,
          ...(allowed.length ? { tools: allowed } : {}),
          max_tokens: classify ? 12 : 384,
          temperature: 0.1,
        });
        const answer = result.choices?.[0]?.message ?? result;
        const reply = String(answer.content ?? answer.response ?? "").trim();
        if (classify) {
          const topic = reply
            .toLowerCase()
            .match(
              /^(cost|status|receipt|keep|release|recovery|unrelated)\b/,
            )?.[1];
          content =
            topic === "unrelated" &&
            !/trip|recover|hotel|shuttle|event|cancel|booking|refund|it|that|yes|no|receipt|cost|how much|do it|why|gallery|alternative/i.test(
              turn.request,
            )
              ? "I can help with this simulated trip. Try asking what happened to your bookings or how to recover them."
              : guidance(turn, topic);
        } else {
          const fn = answer.tool_calls
            ?.map((e) => e.function ?? e)
            .find((e) => allowed.some((t) => t.function.name === e.name));
          if (fn)
            call(
              fn.name,
              typeof fn.arguments === "string"
                ? JSON.parse(fn.arguments)
                : (fn.arguments ?? {}),
            );
          else content = reply || fallback;
        }
      } catch {
        content = fallback;
      }
    } else content = fallback;
  }
  const delta = {
    role: "assistant",
    content,
    ...(calls.length ? { tool_calls: calls } : {}),
  };
  const chunk = JSON.stringify({
    model,
    choices: [
      { index: 0, delta, finish_reason: calls?.length ? "tool_calls" : "stop" },
    ],
  });
  return new Response("data: " + chunk + "\n\ndata: [DONE]\n\n", {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
    },
  });
}
