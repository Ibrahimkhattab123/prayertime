// Service-worker contract test; this is not a browser/offline UI test.
import vm from "node:vm";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const root = resolve(import.meta.dirname, "../dist");
const source = await readFile(resolve(root, "sw.js"), "utf8");
const handlers = new Map();
const stores = new Map();
let online = true;
let claimed = false;
let windows = 1;
let skipped = 0;
const messages = [];
const assetPath = (u) => resolve(root, u === "/" ? "index.html" : u === "/iqdi-fardak" ? "iqdi-fardak.html" : u.replace(/^\//, ""));
const fetchAsset = async (u) => {
  if (!online) throw new Error("offline");
  const path = typeof u === "string" ? u : new URL(u.url).pathname;
  return new Response(await readFile(assetPath(path)));
};
const caches = {
  async open(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const items = stores.get(name);
    return {
      async addAll(urls) {
        for (const req of urls) {
          const u = new URL(req.url).pathname;
          assert.equal(req.redirect, "error");
          await stat(assetPath(u));
          items.set(u, await fetchAsset(u));
        }
      },
      async match(u) {
        return items.get(typeof u === "string" ? u : new URL(u.url).pathname)?.clone();
      },
    };
  },
  async keys() {
    return [...stores.keys()];
  },
  async delete(key) {
    return stores.delete(key);
  },
};
const self = {
  location: { origin: "https://prayertime.test" },
  clients: {
    async claim() {
      claimed = true;
    },
    async matchAll() {
      return Array.from({ length: windows }, () => ({ postMessage: (m) => messages.push(m) }));
    },
  },
  async skipWaiting() {
    skipped++;
  },
  addEventListener: (type, fn) => handlers.set(type, fn),
};
vm.runInNewContext(source, { self, caches, fetch: fetchAsset, URL, Response, Request });
async function lifecycle(name) {
  let pending;
  handlers.get(name)({ waitUntil: (p) => (pending = p) });
  await pending;
}
await lifecycle("install");
assert.equal(skipped, 0, "installation must not interrupt open sessions");
await lifecycle("activate");
assert.equal(claimed, true);
assert.ok(messages.some((m) => m.type === "OFFLINE_READY"));
const stored = [...stores.values()][0];
assert.ok(stored.has("/wasm/prayertime.js"));
assert.ok(stored.has("/wasm/prayertime_bg.wasm"));
assert.ok(stored.has("/timezone/tzf.js"));
assert.ok(stored.has("/timezone/tzf_wasm_bg.wasm"));
assert.ok([...stored.keys()].some((k) => k.endsWith(".css")));
for (const icon of [
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
])
  assert.ok(stored.has(icon), icon);
async function activateUpdate() {
  let pending;
  handlers.get("message")({
    data: { type: "ACTIVATE_UPDATE" },
    source: { postMessage: (m) => messages.push(m) },
    waitUntil: (p) => (pending = p),
  });
  await pending;
}
windows = 2;
await activateUpdate();
assert.equal(skipped, 1);
windows = 1;
await activateUpdate();
assert.equal(skipped, 2);
online = false;
async function request(path, mode = "same-origin") {
  let response;
  handlers.get("fetch")({
    request: { url: "https://prayertime.test" + path, method: "GET", mode },
    respondWith: (p) => (response = p),
  });
  return await response;
}
assert.match(await (await request("/iqdi-fardak", "navigate")).text(), /Total prayers remaining/);
assert.match(await (await request("/", "navigate")).text(), /PrayerTime/);
assert.equal(
  (await (await request("/wasm/prayertime_bg.wasm")).arrayBuffer()).byteLength,
  (await readFile(assetPath("/wasm/prayertime_bg.wasm"))).byteLength,
);
for (const path of stored.keys()) {
  assert.ok(await request(path, path === "/" ? "navigate" : "same-origin"), path);
}
console.log(
  `Offline service-worker contract: ${stored.size} production assets cached and returned with network disabled.`,
);

let shown;
self.registration = { async showNotification(title, options) { shown = { title, options }; } };
async function notify(data) {
  let pending;
  handlers.get("push")({ data: { json: () => data }, waitUntil: (p) => (pending = p) });
  await pending;
}
await notify({ title: "Prayer time", body: "Open PrayerTime", tag: "foreign" });
assert.equal(shown, undefined);
await notify({ title: "Prayer time · Fajr", body: "Open PrayerTime", tag: "prayer-123" });
assert.equal(shown.title, "Prayer time · Fajr");
assert.equal(shown.options.tag, "prayer-123");
let destination;
let closed = false;
self.clients.matchAll = async () => [];
self.clients.openWindow = async (url) => { destination = url; };
let opening;
handlers.get("notificationclick")({
  notification: { data: shown.options.data, close: () => { closed = true; } },
  waitUntil: (p) => (opening = p),
});
await opening;
assert.equal(closed, true);
assert.equal(destination, "https://prayertime.test/?adhan=1#prayer-reminders");
console.log("Prayer push contract: validated notification and Adhan deep link.");

await notify({ title: "Back up your missed prayers", body: "Save your weekly report", tag: "friday-backup" });
assert.equal(shown.options.tag, "friday-backup");
handlers.get("notificationclick")({
  notification: { data: shown.options.data, close() {} },
  waitUntil: (p) => (opening = p),
});
await opening;
assert.equal(destination, "https://prayertime.test/iqdi-fardak#friday-backup");
