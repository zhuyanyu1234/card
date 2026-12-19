/**
 * 休闲玩法元数据：名称/简介/分组与快捷表情文案。
 */
export var EMOTE_TEXTS = [
  "\u{1F44F} \u597D\u5FEB\uFF01",
  "\u{1F914} \u8BA9\u6211\u60F3\u60F3",
  "\u{1F605} \u624B\u6ED1\u4E86",
  "\u{1F525} \u5C31\u5DEE\u4E00\u6B65",
  "\u{1F60E} \u7A33\u4E86",
  "\u{1F648} \u592A\u96BE\u4E86",
  "\u{1F44D} \u5389\u5BB3",
  "\u23F3 \u50AC\u4E00\u50AC",
];

export var CASUAL_GAME_NAMES = Object.assign(
  /* @__PURE__ */ Object.create(null),
  {
    c24: "24 \u70B9",
    gomoku: "\u4E94\u5B50\u68CB",
    xiangqi: "\u4E2D\u56FD\u8C61\u68CB",
    banqi: "\u8C61\u68CB\u7FFB\u68CB",
    junqi: "\u519B\u68CB\u6697\u68CB",
    go: "\u56F4\u68CB",
    junqi_std: "\u519B\u68CB\u7ECF\u5178",
    chess: "\u56FD\u9645\u8C61\u68CB",
    fly: "\u98DE\u884C\u68CB",
    mahjong: "\u56DB\u5DDD\u9EBB\u5C06",
  },
);

export var normalizeCasualGame = (e) =>
  Object.hasOwn(CASUAL_GAME_NAMES, e) ? e : "c24";

export var CASUAL_GAME_DESCS = {
  c24: "\u62A2\u7B54\u5BF9\u6218 \xB7 5 \u9898\u5B9A\u80DC\u8D1F \xB7 2~4 \u4EBA \xB7 \u53EF\u52A0\u4EBA\u673A",
  gomoku:
    "\u5BF9\u5F08 \xB7 15\xD715 \xB7 \u5148\u8FDE\u4E94\u5B50\u8005\u80DC \xB7 2 \u4EBA \xB7 \u652F\u6301\u4EBA\u673A",
  xiangqi:
    "\u5BF9\u5F08 \xB7 \u4E2D\u56FD\u8C61\u68CB \xB7 \u5C06\u6B7B\u5BF9\u65B9\u8005\u80DC \xB7 2 \u4EBA \xB7 \u652F\u6301\u4EBA\u673A",
  banqi:
    "\u5BF9\u5F08 \xB7 \u534A\u76D8 32 \u683C\u5148\u7FFB\u5B9A\u8272 \xB7 \u5927\u5403\u5C0F\uFF0C\u5175\u53EF\u5403\u5E05 \xB7 \u5403\u5149\u5BF9\u65B9\u83B7\u80DC \xB7 2 \u4EBA \xB7 \u652F\u6301\u4EBA\u673A",
  junqi:
    "\u5BF9\u5F08 \xB7 \u519B\u68CB\u7FFB\u68CB \xB7 \u593A\u65D7\u8005\u80DC \xB7 2 \u4EBA \xB7 \u652F\u6301\u4EBA\u673A",
  go: "\u5BF9\u5F08 \xB7 \u56F4\u68CB 9/13/19 \u8DEF \xB7 \u6570\u5B50\u6CD5 \xB7 2 \u4EBA \xB7 \u652F\u6301\u4EBA\u673A",
  junqi_std:
    "\u5BF9\u5F08 \xB7 \u519B\u68CB\u7ECF\u5178 \xB7 \u6218\u524D\u6392\u5175\u5E03\u9635 \xB7 2 \u4EBA \xB7 \u652F\u6301\u4EBA\u673A",
  chess:
    "\u5BF9\u5F08 \xB7 \u56FD\u9645\u8C61\u68CB \xB7 \u5C06\u6740\u5BF9\u65B9\u738B \xB7 2 \u4EBA \xB7 \u652F\u6301\u4EBA\u673A",
  fly: "\u63B7\u9AB0\u7ADE\u901F \xB7 4 \u673A\u5148\u8FBE\u7EC8\u70B9\u8005\u80DC \xB7 2~4 \u4EBA \xB7 \u652F\u6301\u4EBA\u673A",
  mahjong:
    "\u8840\u6218\u5230\u5E95 \xB7 \u5B9A\u7F3A\u7F3A\u95E8 \xB7 \u78B0\u6760\u65E0\u5403 \xB7 2~4 \u4EBA \xB7 \u652F\u6301\u4EBA\u673A \xB7 \u7ED3\u7B97\u6B22\u4E50\u8C46",
};

export var CASUAL_INTERACTIVE_GAMES = [
  "gomoku",
  "xiangqi",
  "banqi",
  "junqi",
  "go",
  "junqi_std",
  "chess",
];

export var FLY_ONLY_GAMES = ["fly"];

export var MAHJONG_GAMES = ["mahjong"];

export var isInteractiveBoardGame = (e) => CASUAL_INTERACTIVE_GAMES.includes(e);

export var BOARD_COMPONENT_GAMES = ["junqi", "junqi_std", "fly"];
