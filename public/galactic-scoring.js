// Galactic player leaderboard scoring only; not used for gacha.
export const SCORING_MODEL='galactic-500-v3';
const top=[0,500,420,350,295,250,224,201,181,164,150];
export const roundPoints=n=>Math.round(n*100)/100;
export function completionPoints(rank){
  if(!Number.isInteger(rank)||rank<1)return 0;
  if(rank<=10)return top[rank];
  return Math.max(.01,roundPoints(150*(1+(rank-10)/20.5)**-1.6));
}
export function recordPoints(rank,percent,levelId){
  const p=completionPoints(rank);
  if(!Number.isFinite(percent)||percent<0||percent>100)return 0;
  return roundPoints(p*(percent===100?1:percent>=90?.8:percent>=(rank===1?76:75)?.5:percent>=(String(levelId)==='138704906'?37:50)?.25:0));
}
