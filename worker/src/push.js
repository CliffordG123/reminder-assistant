// Locks (encrypts) an alert so only your phone can read it, then sends it.
// This follows the public Web Push rules: RFC 8291 (encryption) and RFC 8292 (VAPID).
const text = new TextEncoder();
const ECDH = { name: "ECDH", namedCurve: "P-256" };
const ECDSA = { name: "ECDSA", namedCurve: "P-256" };

export function toBase64Url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function fromBase64Url(value) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
}

function join(...parts) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

async function hkdf(salt, secret, info, length) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8)
  );
}

// "fixed" is only used by the test, to compare with the official example.
export async function encrypt(message, device, fixed = {}) {
  const phoneKey = fromBase64Url(device.p256dh);
  const keys = fixed.keys ?? (await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]));
  const salt = fixed.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const ourKey = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
  const phonePublic = await crypto.subtle.importKey("raw", phoneKey, ECDH, false, []);
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: phonePublic }, keys.privateKey, 256)
  );

  const secret = await hkdf(
    fromBase64Url(device.auth), shared, join(text.encode("WebPush: info\0"), phoneKey, ourKey), 32
  );
  const contentKey = await hkdf(salt, secret, text.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, secret, text.encode("Content-Encoding: nonce\0"), 12);

  const aes = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const locked = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce }, aes, join(text.encode(message), new Uint8Array([2]))
  );
  const header = join(salt, new Uint8Array([0, 0, 16, 0, ourKey.length]), ourKey);
  return join(header, new Uint8Array(locked));
}

// A signed note that proves the alert really came from this app.
async function signedNote(origin, env) {
  const pub = fromBase64Url(env.VAPID_PUBLIC_KEY);
  const key = await crypto.subtle.importKey("jwk", {
    kty: "EC", crv: "P-256", d: env.VAPID_PRIVATE_KEY,
    x: toBase64Url(pub.slice(1, 33)), y: toBase64Url(pub.slice(33, 65)),
  }, ECDSA, false, ["sign"]);
  const part = (value) => toBase64Url(text.encode(JSON.stringify(value)));
  const expires = Math.floor(Date.now() / 1000) + 12 * 60 * 60;
  const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: origin, exp: expires, sub: env.VAPID_SUBJECT })}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text.encode(body));
  return `vapid t=${body}.${toBase64Url(signature)}, k=${env.VAPID_PUBLIC_KEY}`;
}

// "notes" remembers signed notes, so one batch does not sign the same note twice.
export async function sendPush(device, message, env, notes = new Map()) {
  const { origin } = new URL(device.endpoint);
  if (!notes.has(origin)) notes.set(origin, await signedNote(origin, env));
  const response = await fetch(device.endpoint, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: notes.get(origin),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "high",
    },
    body: await encrypt(message, device),
  });
  await response.body?.cancel();
  return response.status;
}
