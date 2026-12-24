import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas"; import { readFileSync } from "node:fs"; import { createGame } from "./game.js";
GlobalFonts.registerFromPath("node_modules/@fontsource/skranji/files/skranji-latin-700-normal.woff2","Skranji");
export const NAMES=["ember_bolt","chain_spark","frost_orbit","hourglass","winters_breath","kindled_mind","hordes","embers","greed","gate","hold","hunt","heroes","loot","heromage","logo","logofr","p_gnashfang","p_old_grimjaw"];
export async function boot(o={}){ const img={atlas:await loadImage("art/atlas.webp"),floor:await loadImage("art/floor-vale.jpg"),backdrop:await loadImage("art/gloamwood.webp")}; for(const n of NAMES) img[n]=await loadImage(`art/${n}.webp`);
 let s=o.seed??7; const rnd=()=>{s=(s+0x6d2b79f5)|0;let x=Math.imul(s^(s>>>15),s|1);x^=x+Math.imul(x^(x>>>7),x|61);return((x^(x>>>14))>>>0)/4294967296;};
 const W=390,H=844; const game=createGame({W,H,img,meta:JSON.parse(readFileSync("art/atlas.json")),makeCanvas:createCanvas,rnd,...o}); return {game,W,H,createCanvas}; }
// a player: runs circles, away from the thickest side, dodges the marked blow
export function bot(game,mem){ const g=game.g; if(!g) return; const h=g.hero; let fx=0,fy=0; for(const m of g.mons){const dx=h.x-m.x,dy=h.y-m.y,d=Math.hypot(dx,dy)||1; if(d<120){const w=(m.k==="gnashfang"?5:1)*Math.pow(1-d/120,1.5);fx+=dx/d*w;fy+=dy/d*w;}} for(const t of g.tele){const dx=h.x-t.x,dy=h.y-t.y,d=Math.hypot(dx,dy)||1;if(d<95){fx+=dx/d*9;fy+=dy/d*9;}}
 mem.a=(mem.a??0)+0.012; fx+=Math.cos(mem.a)*0.7; fy+=Math.sin(mem.a)*0.7; const l=Math.hypot(fx,fy)||1; mem.x=(mem.x??0)*0.86+fx/l*0.14; mem.y=(mem.y??0)*0.86+fy/l*0.14; const q=Math.hypot(mem.x,mem.y)||1; const lifted=g.cards&&g.cards.chosen<0;
 game.input.stick=lifted?null:{x:mem.x/q,y:mem.y/q}; game.input.at=lifted?null:{bx:110,by:650,x:110+mem.x/q*36,y:650+mem.y/q*36};
 if(g.cards&&g.cards.chosen<0&&game.G.rt-g.cards.at>(mem.react??0.9)) game.choose(g.cards.list.includes("evo")?g.cards.list.indexOf("evo"):Math.min(mem.pick??1,2));
 if(game.pullReady()){ const n=g.mons.filter(m=>Math.hypot(m.x-h.x,m.y-h.y)<190).length; if(n>24||h.hp<40||(g.boss&&Math.hypot(g.boss.x-h.x,g.boss.y-h.y)<180)) game.doPull(); } }
