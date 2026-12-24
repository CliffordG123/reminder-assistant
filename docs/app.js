// The page: it talks to the backend and shows what comes back.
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
const repeat = document.querySelector("#repeat");
const alertsOn = document.querySelector("#alerts-on");
const button = form.querySelector("button");
const cancel = document.querySelector("#cancel");
const message = document.querySelector("#message");
const list = document.querySelector("#list");

const CANT_REACH = "Can't connect. Check your internet and try again.";

// Talk to the backend. Every request carries your secret code.
async function askMax(path, body, method = body ? "POST" : "GET") {
  const response = await fetch(API + path, {
    method,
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

// Put a time in the "When" box, in this device's own time zone.
function setWhen(time) {
  const t = new Date(time);
  const two = (n) => String(n).padStart(2, "0");
  when.value = `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}T${two(t.getHours())}:${two(t.getMinutes())}`;
}

const suggestTime = () => setWhen(Date.now() + 60 * 60 * 1000); // one hour from now

// ---- Editing and deleting ------------------------------------
let editingId = null; // the reminder being changed, or null when adding a new one

function startEdit(reminder) {
  editingId = reminder.id;
  title.value = reminder.title;
  repeat.value = reminder.repeat ?? "";
  if (reminder.due_at > Date.now()) setWhen(reminder.due_at);
  else suggestTime();
  button.textContent = "Save changes";
  cancel.hidden = false;
  message.textContent = "";
  title.focus();
}

function stopEdit() {
  editingId = null;
  title.value = "";
  repeat.value = "";
  suggestTime();
  button.textContent = "Save";
  cancel.hidden = true;
}

cancel.addEventListener("click", () => { stopEdit(); message.textContent = ""; });

async function deleteReminder(reminder) {
  if (!confirm(`Delete "${reminder.title}"?`)) return;
  try {
    await askMax(`/reminders/${reminder.id}`, undefined, "DELETE");
    if (editingId === reminder.id) stopEdit();
    message.textContent = "Deleted.";
  } catch (error) {
    message.textContent = error.message;
  }
  await showReminders().catch(() => {});
}

function smallButton(label, reminder, action) {
  const small = document.createElement("button");
  small.type = "button";
  small.className = "quiet";
  small.textContent = label;
  small.setAttribute("aria-label", `${label} ${reminder.title}`);
  small.addEventListener("click", () => action(reminder));
  return small;
}

// Ask for every reminder and show them.
async function showReminders() {
  const reminders = await askMax("/reminders");
  list.replaceChildren();
  if (reminders.length === 0) list.append("No reminders yet.");
  for (const reminder of reminders) {
    const item = document.createElement("li");
    const time = document.createElement("span");
    time.textContent = new Date(reminder.due_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
      + ({ daily: " (every day)", weekly: " (every week)" }[reminder.repeat] ?? "")
      + (reminder.sent_at ? " (sent)" : reminder.failed_at ? " (could not send)" : "");
    const words = document.createElement("div");
    words.append(reminder.title, time);
    item.append(words, smallButton("Edit", reminder, startEdit), smallButton("Delete", reminder, deleteReminder));
    list.append(item);
  }
}

// When you click Save, send the reminder to the backend.
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  button.disabled = true;
  message.textContent = "Saving...";
  try {
    const reminder = { title: title.value, dueAt: new Date(when.value).getTime() };
    if (repeat.value) {
      reminder.repeat = repeat.value;
      reminder.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
    if (editingId === null) await askMax("/reminders", reminder);
    else await askMax(`/reminders/${editingId}`, reminder, "PUT");
    stopEdit();
    await showReminders();
    message.textContent = "Saved!";
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

// ---- Alerts -------------------------------------------------
let pushKey;       // the backend's public key
let registration;  // the helper (sw.js) that shows alerts while the app is closed

async function prepareAlerts() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    alertsMessage.textContent =
      "To get alerts on iPhone: open this page in Safari, tap Share, tap Add to Home Screen, then open it from there.";
    return;
  }
  if (Notification.permission === "denied") {
    alertsMessage.textContent = "Alerts are blocked. Turn them on for Reminders in your phone's Settings, under Notifications.";
    return;
  }
  pushKey = (await askMax("/push-key")).key;
  await navigator.serviceWorker.register("sw.js");
  registration = await navigator.serviceWorker.ready;
  if (Notification.permission === "granted" && (await registration.pushManager.getSubscription())) {
    await addThisPhone(); // Sign up again, in case this phone's address changed.
  } else {
    alertsMessage.textContent = "Alerts are off on this device.";
    alertsButton.hidden = false;
  }
}

async function addThisPhone() {
  let subscription = await registration.pushManager.getSubscription();
  // If the backend has a new key, the old sign-up no longer works. Make a new one.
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
  alertsMessage.textContent = "";
  alertsOn.hidden = false;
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

// Some iPhones ignore the "no zoom" setting on the page, so stop the pinch here too.
document.addEventListener("gesturestart", (event) => event.preventDefault());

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
