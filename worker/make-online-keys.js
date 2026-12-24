// Makes the app's real keys and stores them in Cloudflare. Run this only once.
// The private key goes straight to Cloudflare and is never saved on this PC.
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { toBase64Url } from "./src/push.js";

const FILE = "../my-secret-code.txt";
if (existsSync(FILE)) {
  console.error("my-secret-code.txt already exists, so nothing was changed. New keys would sign out every phone.");
  process.exit(1);
}

const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const letters = "abcdefghjkmnpqrstuvwxyz23456789".concat("w").slice(0, 32); // easy to read: no i, l, o, 0 or 1
const random = crypto.getRandomValues(new Uint8Array(20));
const code = [...random].map((n) => letters[n % 32]).join("").match(/.{4}/g).join("-");

const result = spawnSync("npx --yes wrangler@4.177.0 secret bulk", {
  shell: true,
  encoding: "utf8",
  input: JSON.stringify({
    ACCESS_CODE: code,
    VAPID_PUBLIC_KEY: toBase64Url(await crypto.subtle.exportKey("raw", pair.publicKey)),
    VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey("jwk", pair.privateKey)).d,
  }),
});
if (result.status !== 0) {
  console.error("Cloudflare did not accept the keys.", result.stderr);
  process.exit(1);
}
writeFileSync(FILE, `Reminders secret code:\n\n${code}\n\nKeep this private. Anyone with it can read your reminders.\n`, { flag: "wx" });
console.log("Keys stored. Code saved in my-secret-code.txt");
