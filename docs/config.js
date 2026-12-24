// Where the backend lives. On this PC we use the practice one. Everywhere else, the online one.
const onThisPC = location.hostname === "localhost";
export const API = onThisPC ? "" : "https://reminder-assistant.reminder-assistant-worker.workers.dev";
