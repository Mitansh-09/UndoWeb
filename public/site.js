const status = document.querySelector("#assistant-status");
try {
  const { boot } = await import("./runtime/index.js");
  const { engine: runtime } = await boot("#agent-app", {
    originUrl: new URL("./", import.meta.url).href,
    sandboxWorkerUrl: new URL("./runtime/sandbox-worker.js", import.meta.url)
      .href,
  });
  if (document.querySelector("#workspace")) {
    const { engine, config } = await import("./app.js");
    const original = runtime.onActionConfirm;
    runtime.onActionConfirm = (items) => {
      const plan = engine.plan();
      const reviewed = items.map((item) => {
        if (item.origin !== location.origin) return item;
        const names = {
          recover: plan.actions.map((a) => a.name + " $" + a.refund).join(", "),
          replace_event: "Gallery experience $48",
          start_demo: "Hotel $240, shuttle $36, museum $48",
        };
        if (!Object.hasOwn(names, item.action)) return item;
        return {
          ...item,
          description: [
            item.description,
            names[item.action],
            Object.values(config.origins).join(", "),
          ].join(" "),
        };
      });
      return original(reviewed);
    };
  }
  status.textContent = runtime.publisherFundedLLM
    ? "Llama 3.1 · Cloudflare Workers AI · No key needed"
    : "Browser runtime ready. Configure your model in the agent settings.";
} catch (error) {
  console.error(error);
  status.textContent =
    "Agent runtime unavailable. You can still use the simulation.";
}
