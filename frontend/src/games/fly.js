/**
 * 飞行棋规则与几何：航线/基地/终点坐标、掷骰移动、可动棋子计算与渲染状态构建。
 */
export var FLY_TRACK_OFFSETS = [0, 13, 26, 39],
  FLY_TRACK_BIAS = 4,
  FLY_TRACK_LAUNCH = 12;

export function flyLaunchTargets(e) {
  let t = (FLY_TRACK_OFFSETS[e] + FLY_TRACK_BIAS) % 52;
  return { trigger: t, dest: (t + FLY_TRACK_LAUNCH) % 52 };
}

export function flyTrackIndex(e, t) {
  return e < 0 || e > 3 || t < 0 || t > 49
    ? -1
    : (FLY_TRACK_OFFSETS[e] + t) % 52;
}

export function flyTrackSeat(e) {
  return e % 4;
}

export function flyMovablePlaneIndexes(e, t) {
  let u = [];
  for (let n = 0; n < e.length; n++) {
    let a = e[n];
    a !== 56 && ((a === -1 && t !== 6) || u.push(n));
  }
  return u;
}

export function flyMovablePlanes(e, t) {
  return e.phase !== "moving" || e.turn !== t || e.dice == null
    ? []
    : e.planes[t]
      ? flyMovablePlaneIndexes(e.planes[t], e.dice)
      : [];
}

export var FLY_TEAM_NAMES = [
    "\u7EA2\u65B9",
    "\u9EC4\u65B9",
    "\u84DD\u65B9",
    "\u7EFF\u65B9",
  ],
  FLY_TEAM_SHORT_NAMES = ["\u7EA2", "\u9EC4", "\u84DD", "\u7EFF"],
  TEAM_COLOR_KEYS = ["r", "y", "b", "g"],
  TEAM_COLORS = ["#f0705c", "#f5b62c", "#5d92e2", "#55bc72"],
  TEAM_COLORS_DARK = ["#c62f23", "#c98306", "#2a58a3", "#287f41"],
  escapeHtmlForFly = (e) =>
    String(e ?? "").replace(
      /[&<>"']/g,
      (t) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[t],
    ),
  FLY_CELL_SIZE = 640,
  FLY_CELL_HALF = FLY_CELL_SIZE / 2,
  FLY_GRID_STEP = 40,
  FLY_BOARD_PAD = 20,
  flyGridPoint = (e, t) => [
    FLY_BOARD_PAD + e * FLY_GRID_STEP + FLY_GRID_STEP / 2,
    FLY_BOARD_PAD + t * FLY_GRID_STEP + FLY_GRID_STEP / 2,
  ],
  FLY_TRACK_POINTS = [
    [1, 6],
    [2, 6],
    [3, 6],
    [4, 6],
    [5, 6],
    [6, 5],
    [6, 4],
    [6, 3],
    [6, 2],
    [6, 1],
    [6, 0],
    [7, 0],
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [9, 6],
    [10, 6],
    [11, 6],
    [12, 6],
    [13, 6],
    [14, 6],
    [14, 7],
    [14, 8],
    [13, 8],
    [12, 8],
    [11, 8],
    [10, 8],
    [9, 8],
    [8, 9],
    [8, 10],
    [8, 11],
    [8, 12],
    [8, 13],
    [8, 14],
    [7, 14],
    [6, 14],
    [6, 13],
    [6, 12],
    [6, 11],
    [6, 10],
    [6, 9],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
    [0, 7],
    [0, 6],
  ].map(([e, t]) => flyGridPoint(e, t)),
  FLY_BASE_LANES = [
    [
      [1, 7],
      [2, 7],
      [3, 7],
      [4, 7],
      [5, 7],
      [6, 7],
    ],
    [
      [7, 1],
      [7, 2],
      [7, 3],
      [7, 4],
      [7, 5],
      [7, 6],
    ],
    [
      [13, 7],
      [12, 7],
      [11, 7],
      [10, 7],
      [9, 7],
      [8, 7],
    ],
    [
      [7, 13],
      [7, 12],
      [7, 11],
      [7, 10],
      [7, 9],
      [7, 8],
    ],
  ].map((e) => e.map(([t, u]) => flyGridPoint(t, u))),
  FLY_YARD_ANCHORS = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ],
  FLY_AREA_SIZE = FLY_GRID_STEP * 5;

export function rotatePoint([e, t], u) {
  for (let n = 0; n < u; n++) {
    let a = FLY_CELL_SIZE - t;
    ((t = e), (e = a));
  }
  return [e, t];
}

export function rotateGridDir([e, t], u) {
  for (let n = 0; n < u; n++) {
    let a = -t;
    ((t = e), (e = a));
  }
  return [e, t];
}

export var flySlotBasePoint = (e) => [
  FLY_BOARD_PAD + (FLY_YARD_ANCHORS[e][0] + 2.5) * FLY_GRID_STEP,
  FLY_BOARD_PAD + (FLY_YARD_ANCHORS[e][1] + 2.5) * FLY_GRID_STEP,
];

export function flyYardPoint(e) {
  let [t, u] = flySlotBasePoint(e),
    n = rotateGridDir([-1, -1], e);
  return [t - n[0] * 22, u - n[1] * 22];
}

export function flyYardSeatPoint(e, t) {
  let [u, n] = flyYardPoint(e);
  return [u + (t % 2 ? 38 : -38), n + (t < 2 ? -38 : 38)];
}

export function flyFinishPoint(e) {
  let [t, u] = flySlotBasePoint(e),
    [n, a] = rotateGridDir([-1, -1], e);
  return [t + n * (FLY_AREA_SIZE / 2 - 56), u + a * (FLY_AREA_SIZE / 2 - 26)];
}

export var FLY_LAUNCH_POINTS = [
    [-48, -47],
    [-31, -30],
    [-48, 47],
    [-31, 30],
  ],
  FLY_FINISH_POINTS = [
    [240, 120],
    [400, 120],
    [120, 240],
    [120, 400],
    [520, 240],
    [520, 400],
    [240, 520],
    [400, 520],
  ],
  FLY_CENTER_POINTS = [
    [5, 5],
    [9, 5],
    [9, 9],
    [5, 9],
  ];

export function flySlotPoint(e, t, u) {
  if (t === -1) return flyYardSeatPoint(e, u);
  if (t <= 49) return FLY_TRACK_POINTS[flyTrackIndex(e, t)];
  if (t <= 55) return FLY_BASE_LANES[e][t - 50];
  let [n, a] = rotateGridDir(FLY_LAUNCH_POINTS[u], e);
  return [FLY_CELL_HALF + n, FLY_CELL_HALF + a];
}

export function flySlotAngle(e, t, u) {
  let [n, a] = flySlotPoint(e, t, u),
    i,
    l;
  if (t === -1) {
    let [s, o] = flyYardPoint(e);
    [i, l] = [
      FLY_TRACK_POINTS[FLY_TRACK_OFFSETS[e]][0] - s,
      FLY_TRACK_POINTS[FLY_TRACK_OFFSETS[e]][1] - o,
    ];
  } else if (t === 49) {
    let s = FLY_TRACK_POINTS[(FLY_TRACK_OFFSETS[e] + 50) % 52];
    ((i = s[0] - n), (l = s[1] - a));
  } else if (t >= 50) [i, l] = rotateGridDir([1, 0], e);
  else {
    let s = flySlotPoint(e, t + 1, u);
    ((i = s[0] - n), (l = s[1] - a));
  }
  return (Math.atan2(i, -l) * 180) / Math.PI;
}

export var FLY_PLANE_PATH =
    "M0,-18 C1.9,-16.5 3.2,-13 3.4,-9 L3.4,-3.5 L15.6,4.2 Q16.7,5.1 15.6,6.4 L14,7.5 L3.4,5.5 L3,11.4 L8.5,15.7 Q9.3,16.6 8.3,17.3 L7,17.7 L1.7,15.7 Q1.1,17.7 0,18.5 Q-1.1,17.7 -1.7,15.7 L-7,17.7 Q-8.3,17.3 -8.5,15.7 L-3,11.4 L-3.4,5.5 L-14,7.5 L-15.6,6.4 Q-16.7,5.1 -15.6,4.2 L-3.4,-3.5 L-3.4,-9 C-3.2,-13 -1.9,-16.5 0,-18 Z",
  FLY_DICE_PIPS = {
    1: [[0, 0]],
    2: [
      [-13, -13],
      [13, 13],
    ],
    3: [
      [-13, -13],
      [0, 0],
      [13, 13],
    ],
    4: [
      [-13, -13],
      [13, -13],
      [-13, 13],
      [13, 13],
    ],
    5: [
      [-13, -13],
      [13, -13],
      [0, 0],
      [-13, 13],
      [13, 13],
    ],
    6: [
      [-13, -13],
      [13, -13],
      [-13, 0],
      [13, 0],
      [-13, 13],
      [13, 13],
    ],
  };
