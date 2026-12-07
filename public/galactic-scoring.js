// Infinite Demonlist published curve reconstructed from displayed points.
export function completionPoints(rank) {
  if (!Number.isInteger(rank) || rank < 1) return 0;
  if (rank === 1) return 10000;
  const p = 9000 * .98 ** Math.min(rank-2,3)
    * .94 ** Math.max(0,Math.min(rank,20)-5)
    * .96 ** Math.max(0,Math.min(rank,30)-20)
    * .97 ** Math.max(0,Math.min(rank,75)-30)
    * .99 ** Math.max(0,Math.min(rank,200)-75)
    * .995 ** Math.max(0,Math.min(rank,500)-200)
    * .998 ** Math.max(0,rank-500);
  return Math.max(1,Math.floor(p));
}
export function recordPoints(rank, percent) {
  const p=completionPoints(rank);
  return percent===100?p:percent>=90?Math.floor(p*.8):percent>=(rank===1?76:75)?Math.floor(p*.5):percent>=50?Math.floor(p*.25):0;
}
