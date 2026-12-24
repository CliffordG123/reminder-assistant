// The page: it talks to Max's backend and shows what comes back.
import { API } from "./config.js";

const lock = document.querySelector("#lock");
const code = document.querySelector("#code");
const lockMessage = document.querySelector("#lock-message");
const app = document.querySelector("#app");
const alertsMessage = document.querySelector("#alerts-message");
const alertsButton = document.querySelector("#alerts-button");
const form = document.querySelector("#form");
const title = document.querySelector("#title");
const when = document.querySelector("#when");
const button = form.querySelector("button");
const message = document.querySelector("#message");
const list = document.querySelector("#list");

const CANT_REACH = "Can't reach Max. Is he running?";

// Talk to Max. Every request carries your secret code.
async function askMax(path, body) {
  const response = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${localStorage.getItem("code") ?? ""}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  }).catch(() => { throw new Error(CANT_REACH); });
  const answer = await response.json();
  if (response.status === 401) {
    localStorage.removeItem("code");
    lock.hidden = false;
    app.hidden = true;
  }
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

// Start the "When" box at one hour from now, in this device's own time zone.
function suggestTime() {
  const t = new Date(Date.now() + 60 * 60 * 1000);
  const two = (n) => String(n).padStart(2, "0");
  when.value = `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}T${two(t.getHours())}:${two(t.getMinutes())}`;
}

// Ask Max for every reminder and show them.
async function showReminders() {
  const reminders = await askMax("/reminders");
  list.replaceChildren();
  if (reminders.length === 0) list.append("No reminders yet.");
  for (const reminder of reminders) {
    const item = document.createElement("li");
    const time = document.createElement("span");
    time.textContent = new Date(reminder.due_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
      + (reminder.sent_at ? " (sent)" : reminder.failed_at ? " (could not send)" : "");
    item.append(reminder.title, time);
    list.append(item);
  }
}

// When you click Save, send the reminder to Max.
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  button.disabled = true;
  message.textContent = "Saving...";
  try {
    await askMax("/reminders", { title: title.value, dueAt: new Date(when.value).getTime() });
    title.value = "";
    suggestTime();
    await showReminders();
    message.textContent = "Saved!";
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

// ---- Alerts -------------------------------------------------
let pushKey;       // Max's public key
let registration;  // the helper (sw.js) that shows alerts while the app is closed

async function prepareAlerts() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    alertsMessage.textContent =
      "To get alerts on iPhone: open this page in Safari, tap Share, tap Add to Home Screen, then open Max from there.";
    return;
  }
  if (Notification.permission === "denied") {
    alertsMessage.textContent = "Alerts are blocked. Turn them on for Max in your phone's Settings, under Notifications.";
    return;
  }
  pushKey = (await askMax("/push-key")).key;
  await navigator.serviceWorker.register("sw.js");
  registration = await navigator.serviceWorker.ready;
  if (Notification.permission === "granted" && (await registration.pushManager.getSubscription())) {
    await addThisPhone(); // Tell Max again, in case this phone's address changed.
  } else {
    alertsMessage.textContent = "Alerts are off on this device.";
    alertsButton.hidden = false;
  }
}

async function addThisPhone() {
  let subscription = await registration.pushManager.getSubscription();
  // If Max has a new key, the old sign-up no longer works. Make a new one.
  const usedKey = subscription?.options.applicationServerKey;
  if (usedKey) {
    const used = btoa(String.fromCharCode(...new Uint8Array(usedKey)))
      .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    if (used !== pushKey) {
      await subscription.unsubscribe();
      subscription = null;
    }
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: pushKey,
  });
  await askMax("/devices", subscription.toJSON());
  alertsMessage.textContent = "Alerts are on for this device.";
  alertsButton.hidden = true;
}

alertsButton.addEventListener("click", async () => {
  alertsButton.disabled = true;
  try {
    // iPhone only shows its question right after a tap, so ask first.
    if ((await Notification.requestPermission()) === "granted") await addThisPhone();
    else alertsMessage.textContent = "Alerts are still off. Your phone did not allow them.";
  } catch (error) {
    alertsMessage.textContent = `Could not turn on alerts: ${error.message}`;
  } finally {
    alertsButton.disabled = false;
  }
});

// ---- Opening the app ----------------------------------------
async function openApp() {
  await showReminders();
  lock.hidden = true;
  app.hidden = false;
  suggestTime();
  prepareAlerts().catch((error) => { alertsMessage.textContent = error.message; });
}

lock.addEventListener("submit", async (event) => {
  event.preventDefault();
  localStorage.setItem("code", code.value.trim());
  lockMessage.textContent = "Checking...";
  try {
    await openApp();
    code.value = "";
    lockMessage.textContent = "";
  } catch (error) {
    lockMessage.textContent = error.message;
  }
});

// Refresh the list whenever you come back to the app.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !app.hidden) showReminders().catch(() => {});
});

if (localStorage.getItem("code")) {
  openApp().catch((error) => {
    lock.hidden = false;
    lockMessage.textContent = error.message;
  });
} else {
  lock.hidden = false;
}
