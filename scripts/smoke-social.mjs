import { assertLocalBase } from "./_local-only.mjs";
const BASE = assertLocalBase();
const api = async (p, b) => {
  const r = await fetch(BASE + "/api" + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b || {}) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const uname = (p) => p + Math.random().toString(36).slice(2, 8);
const A = await api("/auth/register", { name: uname("fa"), pass: "pass1234" });
const B = await api("/auth/register", { name: uname("fb"), pass: "pass1234" });
if (!A.body.token || !B.body.token) throw new Error("register failed");
const ta = A.body.token, tb = B.body.token;
console.log("register", A.status, B.status);

let r = await api("/friends/request", { token: ta, name: B.body.name });
console.log("request", r.status, r.body);
r = await api("/friends/sync", { token: tb });
console.log("B pending", r.body.pending);
const reqId = r.body.pending[0] && r.body.pending[0].k;
if (!reqId) throw new Error("no pending request");
r = await api("/friends/accept", { token: tb, k: reqId });
console.log("accept", r.status, r.body);
r = await api("/friends/sync", { token: ta });
const friendKey = r.body.friends[0] && r.body.friends[0].k;
console.log("A friend", r.body.friends, "key", friendKey);
r = await api("/friends/msg/send", { token: ta, to: friendKey, text: "你好，来一局？" });
console.log("send", r.status, r.body);
r = await api("/friends/sync", { token: tb });
console.log("B unread", r.body.chat);
r = await api("/friends/msg/list", { token: tb, with: r.body.friends[0].k });
console.log("B messages", r.body);
r = await api("/friends/invite", { token: ta, to: [friendKey], roomId: "demo-room-1" });
console.log("invite", r.status, r.body);
r = await api("/friends/sync", { token: tb });
console.log("B invites", r.body.invites);
if (r.body.invites[0]) {
  r = await api("/friends/invite/dismiss", { token: tb, id: r.body.invites[0].id });
  console.log("dismiss", r.status, r.body);
}
r = await api("/friends/sync", { token: tb });
r = await api("/friends/remove", { token: ta, k: friendKey });
console.log("remove", r.status, r.body);
r = await api("/friends/sync", { token: tb });
console.log("B friends after remove", r.body.friends.length);
