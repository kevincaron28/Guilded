import { boot, bot } from "./head.mjs"; import { spawn } from "node:child_process";
const modes=[["pause","TODAY: FULL PAUSE"],["slow","SLOW MOTION"],["live","FULL SPEED"]], PW=360, PH=779, W2=PW*3+16, H2=PH+61; const gs=[]; for(const [m] of modes){const b=await boot({seed:5}); b.game.G.mode=m; b.game.start(); gs.push([b.game,{react:1.1}]);}
const {createCanvas}=await import("@napi-rs/canvas"); const c=createCanvas(W2,H2),x=c.getContext("2d",{alpha:false}); 
const ff=spawn("ffmpeg",["-v","error","-y","-f","rawvideo","-pix_fmt","rgba","-s",`${W2}x${H2}`,"-r","30","-i","-","-c:v","libx264","-preset","medium","-crf","28","-pix_fmt","yuv420p","-movflags","+faststart","/tmp/cmp.mp4"],{stdio:["pipe","inherit","inherit"]});
for(const [g,m] of gs) while(!(g.g.cards&&g.g.lvl===3)){bot(g,m);g.update(1/60); if(g.g.t>9.2&&!g.g.cards) {} }
// rewind is not possible, so each world starts 1 s before: replay from scratch to one second earlier
const at=gs.map(([g])=>g.G.rt); const w=[]; for(let i=0;i<3;i++){const b=await boot({seed:5}); b.game.G.mode="slow"; b.game.start(); const m={react:1.1}; while(b.game.G.rt<at[1]-1.0){bot(b.game,m);b.game.update(1/60);} b.game.G.mode=modes[i][0]; w.push([b.game,m]);}
for(let f=0;f<30*6;f++){ x.fillStyle="#0d0416"; x.fillRect(0,0,W2,H2); w.forEach(([g,m],i)=>{ for(let k=0;k<2;k++){bot(g,m);g.update(1/60);} x.save(); x.translate(i*(PW+8),61); x.beginPath(); x.rect(0,0,PW,PH); x.clip(); x.scale(PW/390,PW/390); g.draw(x); x.restore(); x.font="700 27px Skranji"; x.textAlign="center"; x.fillStyle=i===1?"#ffd34d":"#f3e2b8"; x.fillText(modes[i][1],i*(PW+8)+PW/2,42); });
 if(!ff.stdin.write(Buffer.from(c.data()))) await new Promise(r=>ff.stdin.once("drain",r)); } ff.stdin.end(); await new Promise(r=>ff.on("close",r));
