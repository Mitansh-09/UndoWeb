// Scope the tool budget to the latest user turn. Old approvals never authorize new work.
export function chooseTools(messages, tools = []) {
  const lastUser = messages.findLastIndex((m) => m.role === "user");
  const request = String(messages[lastUser]?.content ?? "").trim();
  const results = messages.slice(lastUser + 1).filter((m) => m.role === "tool");
  const advice =
    /\b(how|what|why|should|options|explain|advice|help me understand|can i|could i)\b/i.test(
      request,
    );
  const mutation =
    /^(?:please |can you |could you )*(cancel|release|replace|switch|book|start|simulate|run|recover|verify|check|reconcile)\b/i.test(
      request,
    ) && !advice;
  const tripQuestion =
    /\b(recover\w*|cancel\w*|refund\w*|shuttle|trip|booking\w*|reservation\w*|my hotel|my event|fix it|options)\b/i.test(
      request,
    );
  const read = tools.filter(
    (t) => t.function.name === "website_get_transaction",
  );
  if (results.length) {
    const last = results.at(-1).content;
    let record;
    try {
      record = JSON.parse(last);
    } catch {
      return [];
    }
    if (
      !mutation ||
      results.length >= 2 ||
      record?.status !== "succeeded" ||
      !record.action?.endsWith("#get_transaction")
    )
      return [];
    const plan = record.result?.plan;
    if (!plan || plan.blocked) return [];
    return tools.filter(
      (t) =>
        (t.function.name === "website_recover" &&
          plan.actions?.length &&
          /\b(cancel|release)\b/i.test(request)) ||
        (t.function.name === "website_replace_event" &&
          plan.alternative &&
          /\b(replace|switch|gallery)\b/i.test(request)),
    );
  }
  if (
    !mutation &&
    tripQuestion &&
    read.length &&
    !/\b(partner|catalog|ask the)\b/i.test(request)
  )
    return read;
  return tools.filter(
    (t) =>
      mutation ||
      ![
        "website_recover",
        "website_replace_event",
        "website_start_demo",
        "website_reconcile",
      ].includes(t.function.name),
  );
}

// A blocked recovery has exactly one safe next action. Use the dashboard's actual labels.
export function blockedAdvice(messages) {
  const last = messages.at(-1);
  if (last?.role !== "tool") return;
  let record;
  try {
    record = JSON.parse(last.content);
  } catch {
    return;
  }
  const trip = record?.result;
  if (
    !record?.action?.endsWith("#get_transaction") ||
    !trip?.plan?.blocked ||
    !Array.isArray(trip.steps)
  )
    return;
  const statuses = trip.steps
    .map((step) => step.name + " — " + step.status)
    .join("\n\n");
  const choice =
    trip.steps.some((s) => s.name === "City Events" && s.status === "failed") &&
    trip.steps.some(
      (s) => s.name === "Metro Shuttle" && s.status === "unknown",
    ) &&
    trip.steps.some(
      (s) => s.name === "Harbor Hotel" && s.status === "confirmed",
    );
  return (
    statuses +
    "\n\nSelect **Check booking status** under Trip recovery. This checks the original request without making a second booking." +
    (choice
      ? "\n\nIf the shuttle is confirmed, choose **Review gallery alternative** to keep the hotel and shuttle and switch to the $48 gallery visit, or **Review cancellations** to release both reservations ($276 in simulated value). You approve either change."
      : " Wait for verification before deciding what to change.")
  );
}
