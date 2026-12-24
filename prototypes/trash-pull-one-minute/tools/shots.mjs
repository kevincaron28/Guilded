import { boot, bot } from "./head.mjs"; import { writeFileSync } from "node:fs";
const sd=+(process.argv[2]||3), D=2; const {game,W,H,createCanvas}=await boot({seed:sd,lang:process.argv[4]||"en"}); const c=createCanvas(W*D,H*D),x=c.getContext("2d"); x.scale(D,D);
const out=process.argv[3]||"/tmp/s"; const snap=(n)=>{x.save();game.draw(x);x.restore();writeFileSync(`${out}-${n}.jpg`,c.toBuffer("image/jpeg",88));};
for(let i=0;i<90;i++) game.update(1/60); snap("home"); game.start(); const mem={react:0.9}; let done={};
const once=(k,cond,d=0)=>{ if(done[k]===true) return; if(done[k]===undefined){ if(cond) done[k]=d; else return; } if(typeof done[k]==="number"){ if(done[k]--<=0){ snap(k); done[k]=true; } } };
for(let i=0;i<60*90&&!(game.G.state==="result"&&game.G.rt-game.G.resAt>1.6);i++){ bot(game,mem); game.update(1/60); const g=game.g; once("t1",g.t>0.9); once("t5",g.t>5&&!g.cards); once("card",g.cards&&g.cards.chosen<0&&g.lvl===1,34); once("evo",g.cards&&g.cards.chosen<0&&g.lvl===3,34); const calm=!g.cards&&!g.pull&&game.G.rt-(g.boomAt||-9)>1.1; once("t15",g.t>13&&calm); once("t30",g.t>33&&calm); once("pull",g.pull&&g.pulls===2,26); once("boom",g.pull&&g.pulls===2,48); once("boss",g.boss&&!(g.boss.land>0)&&g.t>46&&calm&&!g.boss.leap); once("frenzy",g.t>53&&calm); }
snap("result"); console.log(Object.keys(done).join(" "),game.G.stats);
