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
