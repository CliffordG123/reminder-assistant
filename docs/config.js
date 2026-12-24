// Where Max lives. On this PC we use the practice Max. Everywhere else, the online one.
const onThisPC = location.hostname === "localhost";
export const API = onThisPC ? "" : "https://reminder-assistant.reminder-assistant-worker.workers.dev";
