/** 休闲玩法欢乐豆结算：固定奖励——赢家一局 +3000，其余真人玩家平摊 -3000；和棋/流局不结算。 */
export const CASUAL_WIN_BEANS = 3000;

/**
 * 依据终局载荷计算每个玩家的欢乐豆变动。
 * - winner 为玩家 id（c24 / 飞行棋 / 麻将）时直接使用；
 * - winner 为阵营（暗棋 / 军棋 / 围棋 / 象棋 / 国象 / 五子棋）时按 ranking 的 result=win 行定位；
 * - winner === "draw"（和棋）或麻将流局（reason !== "blood"）返回空数组（不结算）。
 * @returns Array<{ id: string, delta: number }>
 */
export function computeCasualDeltas(over, players) {
  const list = Array.isArray(players) ? players : [];
  if (!over || !list.length) return [];
  if (over.game === "mahjong" && over.reason && over.reason !== "blood") return [];
  if (over.winner === "draw" || over.winner === "") return [];
  let winnerId = null;
  if (list.some((p) => p && p.id === over.winner)) winnerId = over.winner;
  if (!winnerId && Array.isArray(over.ranking)) {
    const winRow = over.ranking.find((r) => r && r.result === "win");
    const first = over.ranking[0];
    if (winRow && list.some((p) => p.id === winRow.id)) winnerId = winRow.id;
    else if (first && list.some((p) => p.id === first.id)) winnerId = first.id;
  }
  if (!winnerId) return [];
  const losers = list.filter((p) => p.id !== winnerId);
  if (!losers.length) return [];
  const perLoser = CASUAL_WIN_BEANS / losers.length;
  const out = [{ id: winnerId, delta: CASUAL_WIN_BEANS }];
  for (const p of losers) out.push({ id: p.id, delta: -perLoser });
  return out;
}
