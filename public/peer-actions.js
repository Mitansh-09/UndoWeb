import { SERVICES, httpAdapter } from "./recovery.js";
export async function registerActions(actions) {
  const config = await fetch("/config.json").then((r) => r.json());
  const service = SERVICES.find((s) => s.id === config.service);
  actions.register({
    name: "get_provider",
    description:
      "Read public provider catalog and reservation service capabilities.",
    effect: "read",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => ({
      ...service,
      simulated: true,
      capabilities: [
        "reservation status",
        "idempotent create",
        "idempotent cancel",
      ],
    }),
  });
  actions.register({
    name: "check_status",
    description:
      "Lookup a reservation using its exact request identifier. Never guess IDs.",
    effect: "read",
    callerOrigins: [config.mainOrigin],
    inputSchema: {
      type: "object",
      properties: {
        requestId: { type: "string", minLength: 36, maxLength: 36 },
      },
      required: ["requestId"],
      additionalProperties: false,
    },
    execute: ({ requestId }) =>
      httpAdapter(location.origin).status({ requestId }),
  });
}
