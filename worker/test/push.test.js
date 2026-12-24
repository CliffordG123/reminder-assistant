// Compares our encryption with the official example in RFC 8291, Appendix A.
import test from "node:test";
import assert from "node:assert/strict";
import { encrypt, fromBase64Url, toBase64Url } from "../src/push.js";

test("matches the official Web Push example", async () => {
  const pub = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
  const raw = fromBase64Url(pub);
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const keys = {
    publicKey: await crypto.subtle.importKey("raw", raw, curve, true, []),
    privateKey: await crypto.subtle.importKey("jwk", {
      kty: "EC", crv: "P-256", d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
      x: toBase64Url(raw.slice(1, 33)), y: toBase64Url(raw.slice(33)),
    }, curve, false, ["deriveBits"]),
  };
  const body = await encrypt("When I grow up, I want to be a watermelon", {
    p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  }, { keys, salt: fromBase64Url("DGv6ra1nlYgDCS1FRnbzlw") });
  assert.equal(toBase64Url(body),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});
