import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_ANNOUNCEMENT_BODY,
  MAX_ANNOUNCEMENT_TITLE,
  MAX_FEEDBACK_CONTENT,
  MAX_FEEDBACK_NOTE,
  decorateAnnouncement,
  decorateFeedback,
  isAnnouncementActive,
  normalizeAnnouncement,
  normalizeFeedback,
  normalizeFeedbackUpdate,
  publicAnnouncement,
} from "../src/community-rules.js";

test("normalizeFeedback：合法提交、默认分类、去空格与控制字符", () => {
  const ok = normalizeFeedback({
    category: "bug",
    content: "  出牌时偶尔卡顿\n第二行  ",
    contact: "  qq: 12345\n",
    page: "/",
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.category, "bug");
  assert.equal(ok.value.content, "出牌时偶尔卡顿\n第二行");
  assert.equal(ok.value.contact, "qq: 12345");
  assert.equal(ok.value.page, "/");

  const def = normalizeFeedback({ content: "建议增加夜间模式" });
  assert.equal(def.ok, true);
  assert.equal(def.value.category, "other");
  assert.equal(def.value.contact, "");
});

test("normalizeFeedback：分类、内容长度与联系方式校验", () => {
  assert.equal(normalizeFeedback({ category: "bad", content: "测试内容" }).code, "BAD_CATEGORY");
  assert.equal(normalizeFeedback({ content: "x" }).code, "BAD_CONTENT");
  assert.equal(normalizeFeedback({ content: "x".repeat(MAX_FEEDBACK_CONTENT + 1) }).code, "BAD_CONTENT");
  assert.equal(normalizeFeedback({ content: "x".repeat(MAX_FEEDBACK_CONTENT) }).ok, true);
  assert.equal(normalizeFeedback({ content: "测试内容", contact: "x".repeat(65) }).code, "BAD_CONTACT");
  assert.equal(normalizeFeedback({ content: "测试内容", contact: " ".repeat(20) }).value.contact, "");
});

test("normalizeFeedbackUpdate：状态枚举与备注长度", () => {
  assert.deepEqual(normalizeFeedbackUpdate({ status: "resolved", admin_note: " 已修复 " }), {
    ok: true,
    value: { status: "resolved", admin_note: "已修复" },
  });
  assert.equal(normalizeFeedbackUpdate({ status: "done" }).code, "BAD_STATUS");
  assert.equal(normalizeFeedbackUpdate({ status: "pending", admin_note: "x".repeat(MAX_FEEDBACK_NOTE + 1) }).code, "BAD_NOTE");
  assert.equal(normalizeFeedbackUpdate({ status: "closed", admin_note: "" }).ok, true);
});

test("normalizeAnnouncement：默认草稿、发布、置顶与过期时间", () => {
  const draft = normalizeAnnouncement({ title: "维护通知", body: "今晚 23 点维护" });
  assert.equal(draft.ok, true);
  assert.equal(draft.value.status, "draft");
  assert.equal(draft.value.pinned, 0);
  assert.equal(draft.value.expires_at, 0);

  const expires = 1_900_000_000_000;
  const pub = normalizeAnnouncement({
    title: "  周末活动  ",
    body: "第一行\n第二行",
    status: "published",
    pinned: true,
    expires_at: expires,
  });
  assert.deepEqual(pub.value, {
    title: "周末活动",
    body: "第一行\n第二行",
    status: "published",
    pinned: 1,
    expires_at: expires,
  });
  assert.equal(normalizeAnnouncement({ title: "维护通知", body: "正文", expires_at: 0 }).value.expires_at, 0);
});

test("normalizeAnnouncement：标题、正文、状态与过期时间校验", () => {
  assert.equal(normalizeAnnouncement({ title: "a", body: "正文" }).code, "BAD_TITLE");
  assert.equal(normalizeAnnouncement({ title: "x".repeat(MAX_ANNOUNCEMENT_TITLE + 1), body: "正文" }).code, "BAD_TITLE");
  assert.equal(normalizeAnnouncement({ title: "标题", body: "x" }).code, "BAD_BODY");
  assert.equal(normalizeAnnouncement({ title: "标题", body: "x".repeat(MAX_ANNOUNCEMENT_BODY + 1) }).code, "BAD_BODY");
  assert.equal(normalizeAnnouncement({ title: "标题", body: "正文", status: "archived" }).code, "BAD_STATUS");
  assert.equal(normalizeAnnouncement({ title: "标题", body: "正文", expires_at: -1 }).code, "BAD_EXPIRES");
  assert.equal(normalizeAnnouncement({ title: "标题", body: "正文", expires_at: 1.5 }).code, "BAD_EXPIRES");
  assert.equal(normalizeAnnouncement({ title: "标题", body: "正文", expires_at: 9_999_999_999_999 }).code, "BAD_EXPIRES");
});

test("isAnnouncementActive 与 decorateAnnouncement：展示状态推导", () => {
  const now = 1_800_000_000_000;
  const base = { id: 1, title: "公告", body: "正文", pinned: 1, status: "published", published_at: now - 1000, expires_at: 0 };
  assert.equal(isAnnouncementActive(base, now), true);
  assert.equal(isAnnouncementActive({ ...base, status: "draft" }, now), false);
  assert.equal(isAnnouncementActive({ ...base, published_at: 0 }, now), false);
  assert.equal(isAnnouncementActive({ ...base, expires_at: now - 1 }, now), false);
  assert.equal(isAnnouncementActive({ ...base, expires_at: now + 1000 }, now), true);

  const active = decorateAnnouncement(base, now);
  assert.equal(active.state, "published");
  assert.equal(active.state_label, "已发布");
  assert.equal(active.active, true);
  assert.equal(active.pinned, true);

  const draft = decorateAnnouncement({ ...base, status: "draft", published_at: 0 }, now);
  assert.equal(draft.state, "draft");
  assert.equal(draft.state_label, "草稿");
  assert.equal(draft.active, false);

  const expired = decorateAnnouncement({ ...base, expires_at: now - 1 }, now);
  assert.equal(expired.state, "expired");
  assert.equal(expired.state_label, "已过期");
  assert.equal(expired.active, false);

  const pub = publicAnnouncement(base, now);
  assert.deepEqual(Object.keys(pub).sort(), ["body", "expires_at", "id", "pinned", "published_at", "title", "updated_at"].sort());
  assert.equal(publicAnnouncement({ ...base, status: "draft" }, now), null);
});

test("decorateFeedback：展示字段与标签", () => {
  const item = decorateFeedback({
    id: 7,
    user_id: 12,
    user_name: "alice",
    category: "suggestion",
    content: "建议增加夜间模式",
    contact: "mail@example.com",
    page: "/",
    status: "processing",
    admin_note: "已记录",
    created_at: 100,
    updated_at: 200,
    handled_at: 0,
  });
  assert.equal(item.category_label, "功能建议");
  assert.equal(item.status_label, "处理中");
  assert.equal(item.id, 7);
  assert.equal(item.user_id, 12);
  assert.equal(decorateFeedback(null), null);
});
