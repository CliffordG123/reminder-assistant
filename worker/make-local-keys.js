// Makes practice keys for THIS PC only. They are saved in .dev.vars, which never goes to GitHub.
import { writeFileSync } from "node:fs";
import { toBase64Url } from "./src/push.js";

const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const publicKey = toBase64Url(await crypto.subtle.exportKey("raw", pair.publicKey));
const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
const code = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));

// "wx" means: stop if the file is already there, so old keys are never overwritten.
writeFileSync(".dev.vars", `ACCESS_CODE=${code}\nVAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${d}\n`, { flag: "wx" });
console.log("Practice keys saved.");
