import { cbc, ecb } from "@noble/ciphers/aes.js";
import { md5 } from "@noble/hashes/legacy.js";
const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) =>
  btoa(Array.from(b, (x) => String.fromCharCode(x)).join(""));
export const RSA_MODULUS = BigInt(
  "0x00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7",
);
export function eapiEncrypt(
  path: string,
  payload: Record<string, unknown> | string,
): string {
  const text =
    typeof payload === "string"
      ? payload
      : JSON.stringify({
          ...payload,
          header: Object.hasOwn(payload, "header") ? payload.header : "{}",
        });
  const digest = hex(md5(utf8(`nobody${path}use${text}md5forencrypt`)));
  // noble 默认启用 PKCS7，不能再次手动填充。
  return hex(
    ecb(utf8("e82ckenh8dichen8")).encrypt(
      utf8(`${path}-36cd479b6b5-${text}-36cd479b6b5-${digest}`),
    ),
  ).toUpperCase();
}
function randomKey(): string {
  const alphabet =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let key = "";
  while (key.length < 16) {
    const b = crypto.getRandomValues(new Uint8Array(32));
    for (const n of b) if (n < 248 && key.length < 16) key += alphabet[n % 62];
  }
  return key;
}
export function weapiEncrypt(
  payload: Record<string, unknown>,
  key = randomKey(),
): { params: string; encSecKey: string } {
  if (!/^[a-zA-Z0-9]{16}$/.test(key)) throw new Error("invalid key");
  const encrypt = (s: string, k: string) =>
    b64(cbc(utf8(k), utf8("0102030405060708")).encrypt(utf8(s)));
  let n = BigInt(`0x${hex(utf8([...key].reverse().join("")))}`),
    e = 65537n,
    r = 1n;
  while (e) {
    if (e & 1n) r = (r * n) % RSA_MODULUS;
    n = (n * n) % RSA_MODULUS;
    e >>= 1n;
  }
  return {
    params: encrypt(encrypt(JSON.stringify(payload), "0CoJUm6Qyw8W8jud"), key),
    encSecKey: r.toString(16).padStart(256, "0"),
  };
}
