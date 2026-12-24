// Only complete, explicit commands can initiate a change. Classifications and
// prior turns may inform explanations but never grant permission.
export function intent(text) {
  const q = text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:(?:please|can you|could you|would you|go ahead and) )+/, "")
    .replace(/,? please$/, "");
  if (
    /^(cancel|release|undo|recover) (all |all of )?(my |the |these )?(bookings|reservations|trip|confirmed reservations|confirmed bookings|everything|all)$/.test(
      q,
    )
  )
    return "recover";
  if (
    /^(?:(?:replace (?:the )?(?:failed )?(?:museum|event)(?: with)?|switch to|book|choose|take|use|go with|accept) (?:the )?gallery(?: experience| alternative| visit| option| tickets?)?(?: instead)?|replace (?:the )?(?:failed )?event)$/.test(
      q,
    )
  )
    return "replace_event";
  if (
    /^(reconcile|verify|check)( (my|the|unknown|booking|bookings|shuttle|status|reservation|reservations|again|trip|it))*$/.test(
      q,
    ) &&
    !/^(check|verify)$/.test(q)
  )
    return "reconcile";
  if (
    /^(simulate a failure|start (the )?(demo|trip|mixed demo|failure scenario)|run (the )?(mixed|failure) (demo|scenario))$/.test(
      q,
    )
  )
    return "mixed";
  if (
    /^(run without failures|(?:start|run) (?:the |a )?(?:success|successful|normal|happy path) (?:demo|trip|scenario))$/.test(
      q,
    )
  )
    return "success";
  if (
    /^(hi|hey|hello|hi there|thanks|thank you|who are you|what can you do|what is undoweb)$/.test(
      q,
    )
  )
    return "general";
  if (/\b(catalog|partner|ask the|analyst|provider agent)\b/.test(q))
    return "peer";
  return "read";
}
export function current(messages) {
  const index = messages.findLastIndex((m) => m.role === "user");
  const request = String(messages[index]?.content ?? "").trim();
  const results = messages.slice(index + 1).filter((m) => m.role === "tool");
  let record;
  try {
    record = JSON.parse(results.at(-1)?.content);
  } catch {}
  return { request, kind: intent(request), count: results.length, record };
}
export function chooseTools(messages, tools = []) {
  const { kind, count, record } = current(messages);
  const only = (name) =>
    tools.filter((t) => t.function.name === "website_" + name).slice(0, 1);
  if (!count) {
    if (kind === "general") return [];
    if (kind === "peer")
      return tools.filter((t) =>
        /^(hotel_provider|transport_provider|event_provider|recovery_analyst)$/.test(
          t.function.name,
        ),
      );
    return only("get_transaction");
  }
  if (
    count !== 1 ||
    record?.status !== "succeeded" ||
    !record.action?.endsWith("#get_transaction")
  )
    return [];
  const { plan, steps, version } = record.result ?? {};
  if (
    !plan ||
    !Array.isArray(steps) ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    version !== plan.version ||
    steps.some((s) => s.status === "pending")
  )
    return [];
  if (["mixed", "success"].includes(kind) && !steps.length)
    return only("start_demo");
  if (
    kind === "reconcile" &&
    plan.blocked &&
    steps.some((s) => s.status === "unknown")
  )
    return only("reconcile");
  if (plan.blocked !== false || steps.some((s) => s.status === "unknown"))
    return [];
  if (kind === "recover" && plan.actions?.length) return only(kind);
  if (kind === "replace_event" && plan.alternative) return only(kind);
  return [];
}
export function argumentsFor(name, { kind, record }) {
  if (name === "website_start_demo") return { scenario: kind };
  if (["website_recover", "website_replace_event"].includes(name))
    return { expectedVersion: record.result.version };
  return {};
}
export function guidance({ request, kind, record }, topic) {
  if (record?.status === "cancelled")
    return "You declined the action. Nothing was submitted and your bookings are unchanged.";
  if (
    record?.status !== "succeeded" ||
    !Array.isArray(record.result?.steps) ||
    !record.result.plan
  )
    return "I couldn’t verify that action. I won’t retry it. Check Trip overview for the latest status before continuing.";
  const { steps, plan } = record.result;
  const q = request.toLowerCase();
  const receipt =
    topic === "receipt" || /receipt|proof|export|download/.test(q);
  if (!steps.length)
    return "No trip has started. Choose **Simulate a failure** to try recovery or **Run without failures** to book all three. All bookings and payments are simulated.";
  const status = steps
    .map(
      (s) =>
        s.name +
        " — " +
        s.status +
        " (" +
        s.item +
        ", $" +
        s.price +
        ")" +
        (s.status === "failed" ? " · " + s.detail : ""),
    )
    .join("\n\n");
  const lines = [];
  const readOnly = kind === "read";
  const pending = steps.some((s) => s.status === "pending");
  if (pending)
    return status + "\n\nWait for the current booking run to finish.";
  if (
    readOnly &&
    /^(no|stop|never mind|nevermind|don.t cancel|do not cancel)[.!?]*$/.test(q)
  )
    return "No changes made. Your trip is still available in Trip overview.";
  if (
    readOnly &&
    /^(yes|ok|sure|do it|go ahead|cancel|proceed|recover it|undo it)[.!?]*$/.test(
      q,
    )
  )
    return (
      "I haven’t changed anything. Please specify the action you want. " +
      (plan.blocked
        ? "Start with **Check booking status**."
        : plan.alternative
          ? "Say “Switch to the gallery” to keep the hotel and shuttle, or “Cancel all” to review releasing both."
          : plan.actions.length
            ? "Say “Cancel all” to review releasing all confirmed bookings."
            : "No confirmed bookings remain.")
    );
  if (
    readOnly &&
    /\b(cancel|release|undo)\b/.test(q) &&
    /\b(only|just|except|hotel|shuttle|museum|event|keep|gallery)\b/.test(q)
  )
    return (
      "Selective cancellation isn’t supported. **Review cancellations** covers every confirmed reservation. I haven’t changed anything." +
      (plan.blocked ? " First choose **Check booking status**." : "")
    );
  if (readOnly && /504|timeout|timed out|duplicate|retry|twice/.test(q))
    lines.push(
      "A timeout means the response was lost. The provider may already have booked the trip. UndoWeb checks the original request ID instead of booking twice.",
    );
  if (
    readOnly &&
    /reload|refresh|close the tab|saved|persist/.test(q) &&
    !receipt
  )
    lines.push(
      "Trip progress is saved in this browser. Reopen the same site in the same browser profile to resume. Download a receipt before clearing site data.",
    );
  if (
    readOnly &&
    /start over|reset|start another|new trip/.test(q) &&
    plan.actions.length
  )
    lines.push(
      "Resolve any unknown outcomes and release existing bookings before selecting **Start another trip**.",
    );
  if (
    readOnly &&
    plan.alternative &&
    (topic === "keep" || /keep|switch|gallery/.test(q)) &&
    !/cost|price|how much|refund|compare|options/.test(q)
  )
    return (
      "Keep the hotel and shuttle by choosing **Review gallery alternative**. The gallery adds $" +
      plan.alternative.price +
      " for a simulated total of $" +
      (plan.actions.reduce((v, a) => v + a.refund, 0) +
        plan.alternative.price) +
      ". Say “Switch to the gallery” to review the change."
    );
  if (/\b(real|simulation|simulated)\b/.test(q))
    lines.push("This is a simulation. No real travel is booked or charged.");
  const total = plan.actions.reduce((v, a) => v + a.refund, 0);
  const refunded = steps.reduce((v, s) => v + (s.refund || 0), 0);
  if (receipt)
    lines.push(
      "Use **Download receipt** in the dashboard. To compare it with provider records, choose **Verify a saved receipt** and select your file.",
    );
  if (receipt && readOnly && !/status|how much|refund|cost/.test(q))
    return lines.join("\n\n");
  if (
    ["mixed", "success"].includes(kind) &&
    record.action.endsWith("#get_transaction")
  )
    lines.push(
      "There’s already a trip here. Resolve it before starting another.",
    );
  if (
    kind === "replace_event" &&
    !plan.alternative &&
    !plan.blocked &&
    record.action.endsWith("#get_transaction")
  )
    lines.push("There’s no gallery replacement available for this trip.");
  if (
    topic === "cost" ||
    /cost|money|price|how much|refund|paid|charge|total|spend/.test(q)
  )
    lines.push(
      "Confirmed value: $" +
        total +
        ". Simulated refunds recorded: $" +
        refunded +
        "." +
        (plan.blocked ? " Unverified bookings are excluded." : "") +
        " No real money moves.",
    );

  if (plan.blocked) {
    const unknown = steps.filter((s) => s.status === "unknown");
    lines.push(
      unknown.map((s) => s.name + ": " + s.detail).join(" ") +
        " An unknown outcome is not a rejection. Retrying could duplicate a booking.",
    );
    lines.push(
      "Select **Check booking status** to verify the original request before making changes.",
    );
    if (
      unknown.length === 1 &&
      unknown[0].name === "Metro Shuttle" &&
      steps.some(
        (s) => s.name === "Harbor Hotel" && s.status === "confirmed",
      ) &&
      steps.some((s) => s.name === "City Events" && s.status === "failed")
    )
      lines.push(
        "If the shuttle is confirmed, choose **Review gallery alternative** to keep both bookings and add the $48 gallery visit, or **Review cancellations** to release both for $276 in simulated refunds.",
      );
  } else if (plan.actions.length) {
    if (plan.alternative && topic !== "release")
      lines.push(
        "To keep the hotel and shuttle, choose **Review gallery alternative**. The gallery adds $" +
          plan.alternative.price +
          " for a simulated total of $" +
          (total + plan.alternative.price) +
          ".",
      );
    else if (steps.every((s) => s.status === "confirmed"))
      lines.push("Your trip is complete. You can keep all three bookings.");
    lines.push(
      "**Review cancellations** releases all " +
        plan.actions.length +
        (plan.actions.length === 1
          ? " confirmed booking for $"
          : " confirmed bookings for $") +
        total +
        " in simulated refunds after approval.",
    );
  } else
    lines.push(
      "No confirmed bookings remain. " +
        (refunded ? "Simulated refunds total $" + refunded + ". " : "") +
        "You can **Download receipt** or **Start another trip**.",
    );
  if (
    !readOnly ||
    topic === "status" ||
    /\b(details|booked|confirmed|cancelled)\b/.test(q) ||
    /status|happened|which|museum|event|hotel|shuttle|why/.test(q)
  )
    lines.unshift(status);
  return lines.join("\n\n");
}
