// Hunt the Wumpus: an accessible p5.js version of Gregory Yob's 1973 game.
// p5 runs in instance mode (see the bottom of this file) so the game's own
// function names, such as describe() and shuffle(), don't collide with p5's globals.
// The page's text, buttons and live region live in index.html; this file is the
// game logic, the input handling and the map drawing.

// ---------- WORLD ----------
// Classic dodecahedron cave from Yob's original (rooms 1-20), stored 0-based.
const ADJ=[[2,5,8],[1,3,10],[2,4,12],[3,5,14],[1,4,6],[5,7,15],[6,8,17],[1,7,9],[8,10,18],[2,9,11],
           [10,12,19],[3,11,13],[12,14,20],[4,13,15],[6,14,16],[15,17,20],[7,16,18],[9,17,19],[11,18,20],[13,16,19]]
           .map(a=>a.map(n=>n-1));

// Flat layout of the dodecahedron (a Schlegel diagram): outer pentagon, middle ring of 10, inner pentagon.
const U=ADJ.map((_,i)=>{
  const n=i+1;let a,r;
  if(n<=5){a=-90+72*(n-1);r=1}
  else if(n<=15){a=-90+36*(n-8);r=n%2?0.55:0.72}
  else{a=-90+36*({16:15,17:7,18:9,19:11,20:13}[n]-8);r=0.29}
  a*=Math.PI/180;return[r*Math.cos(a),r*Math.sin(a)];
});

const DIRS=[{id:'up',deg:-90,key:'W',sym:'↑'},{id:'left',deg:180,key:'A',sym:'←'},
            {id:'right',deg:0,key:'D',sym:'→'},{id:'down',deg:90,key:'S',sym:'↓'}];
const KEYDIR={arrowup:'up',w:'up',arrowleft:'left',a:'left',arrowright:'right',d:'right',arrowdown:'down',s:'down'};
const ARROWS=5;
const WARN={pit:'You feel a cold wind blowing from a nearby cavern.',wumpus:'You smell something terrible nearby.',bat:'You hear a rustling.'};
const ICON={
  pit:'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="#a6d4ff" stroke-width="2.2" stroke-linecap="round"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h8"/></svg>',
  wumpus:'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="#ff9585" stroke-width="2.2" stroke-linecap="round"><path d="M7 20c-2-3 2-5 0-8s2-5 0-8M12 20c-2-3 2-5 0-8s2-5 0-8M17 20c-2-3 2-5 0-8s2-5 0-8"/></svg>',
  bat:'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="#d2bcff" d="M12 8.5l1.3-2.3.9 2.6c2-1.5 5-2.2 8.8-1-2 1-3 2.6-3 4.6-1.5-1-3-.8-4 .6-.8-.8-2.2-.9-3 1.5h-2c-.8-2.4-2.2-2.3-3-1.5-1-1.4-2.5-1.6-4-.6 0-2-1-3.6-3-4.6 3.8-1.2 6.8-.5 8.8 1l.9-2.6z"/></svg>'
};
const C={bg:'#120f0b',edge:'#3a3129',tun:'#7a6753',room:'#4a3d30',rim:'#a08b73',ink:'#f3ecdf',glow:'#5ee0c8',red:'#ff9585',bat:'#d2bcff',wind:'#a6d4ff',fur:'#b5583f',dark:'#120f0b'};

const $=id=>document.getElementById(id);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const range=n=>[...Array(n).keys()];
const pick=a=>a[Math.floor(Math.random()*a.length)];
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const angDiff=(a,b)=>{const d=Math.abs(a-b)%360;return Math.min(d,360-d)};
const joinList=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];
const cap1=s=>s[0].toUpperCase()+s.slice(1);

let G=null, sk=null, bufTimer=null, keysOn=true;
try{keysOn=localStorage.getItem('wumpus-keys')!=='off'}catch(e){}
$('keys').checked=keysOn;

const L=i=>G.perm[i]+1;                       // shown room number
const nearby=k=>ADJ[G.player].some(n=>G.hz[n]===k);
const empties=()=>range(20).filter(i=>!G.hz[i]);

// Give each of the 3 tunnels a direction (up/left/right/down) that best matches the map.
function exitsOf(p){
  const ang=ADJ[p].map(n=>Math.atan2(U[n][1]-U[p][1],U[n][0]-U[p][0])*180/Math.PI);
  let best=null,cost=1e9;
  for(let a=0;a<4;a++)for(let b=0;b<4;b++)for(let c=0;c<4;c++){
    if(a===b||b===c||a===c)continue;
    const s=[a,b,c].reduce((t,d,i)=>t+angDiff(ang[i],DIRS[d].deg),0);
    if(s<cost){cost=s;best=[a,b,c]}
  }
  return ADJ[p].map((n,i)=>({room:n,dir:DIRS[best[i]],ord:best[i]})).sort((x,y)=>x.ord-y.ord);
}
const tunnelsLine=()=>`Tunnels lead ${joinList(exitsOf(G.player).map(e=>`${e.dir.id} to room ${L(e.room)}`))}.`;

function describe(){
  const w=['pit','wumpus','bat'].filter(nearby).map(k=>WARN[k]);
  return [`You are in room ${L(G.player)}.`,tunnelsLine(),...(w.length?w:['All is quiet.'])];
}

// ---------- GAME ----------
function newGame(){
  const o=shuffle(range(20));
  G={perm:shuffle(range(20)),hz:Array(20).fill(null),player:o[5],arrows:ARROWS,
     visited:new Set([o[5]]),over:false,result:null,aiming:false,buf:''};
  G.hz[o[0]]='wumpus';G.hz[o[1]]='bat';G.hz[o[2]]='bat';G.hz[o[3]]='pit';G.hz[o[4]]='pit';
  $('log').replaceChildren();
  clearBuf();
  say(['A new cave. You carry 5 crooked arrows.',...describe()]);
}

function move(r){
  G.aiming=false;
  G.player=r;G.visited.add(r);
  const z=G.hz[r];
  if(z==='wumpus')return end('lost',[`You walk into room ${L(r)}.`,'The wumpus ate you up!']);
  if(z==='pit')return end('lost',[`You walk into room ${L(r)}.`,'You fall into a bottomless pit!']);
  const lines=[];
  if(z==='bat'){
    lines.push(`Super bats in room ${L(r)} grab you and whisk you away!`);
    G.player=pick(empties());G.visited.add(G.player);
  }
  say(lines.concat(describe()));
}

function shoot(r){
  G.aiming=false;G.arrows--;
  if(G.hz[r]==='wumpus')return end('won',[`Your arrow flies into room ${L(r)}.`,'You killed the wumpus! Good job, buddy!']);
  const lines=[`Your arrow flies into room ${L(r)} and hits nothing.`];
  // As in the original: a miss wakes the wumpus 3 times in 4 (lodash random(3) > 0),
  // and he moves to a random hazard-free room, which may be yours.
  if(Math.floor(Math.random()*4)>0){
    G.hz[G.hz.indexOf('wumpus')]=null;
    const w=pick(empties());G.hz[w]='wumpus';
    if(w===G.player)return end('lost',[...lines,'You woke up the wumpus and he ate you!']);
    lines.push('You heard a rumbling in a nearby cavern.');
  }
  if(G.arrows===0)return end('lost',[...lines,'You ran out of arrows.']);
  lines.push(`${G.arrows} ${G.arrows===1?'arrow':'arrows'} left.`);
  say(lines.concat(describe().slice(2)));
}

function end(result,lines){
  G.over=true;G.result=result;G.aiming=false;
  const inExits=$('exits').contains(document.activeElement);
  say([...lines,result==='won'?'You win!':'Game over.','The whole cave is now shown on the map. Choose New game, or press N, to play again.']);
  if(inExits)$('new').focus();
}

const act=r=>{clearBuf();G.aiming?shoot(r):move(r)};

function aim(on){
  if(G.over)return;
  G.aiming=on;clearBuf();
  say(on?['Arrow ready. Choose a tunnel to shoot into, or press Escape to put it away.',tunnelsLine()]:['You put the arrow away.',tunnelsLine()],{log:false});
}

// Room numbers typed on the keyboard
function clearBuf(){clearTimeout(bufTimer);if(G)G.buf='';$('buf').hidden=true}
function digit(d){
  G.buf=(G.buf+d).slice(-2);
  const labs=exitsOf(G.player).map(e=>[e.room,String(L(e.room))]);
  const exact=labs.find(([,s])=>s===G.buf);
  const longer=labs.some(([,s])=>s!==G.buf&&s.startsWith(G.buf));
  if(exact&&!longer)return act(exact[0]);
  if(!exact&&!longer){const b=G.buf;clearBuf();return say([`There is no tunnel from here to room ${b}.`,tunnelsLine()],{log:false})}
  $('buf').textContent=`Room ${G.buf}…`;$('buf').hidden=false;
  clearTimeout(bufTimer);bufTimer=setTimeout(commitBuf,1500);
}
function commitBuf(){
  const b=G.buf,hit=exitsOf(G.player).find(e=>String(L(e.room))===b);
  clearBuf();
  if(hit)act(hit.room);else if(b)say([`There is no tunnel from here to room ${b}.`,tunnelsLine()],{log:false});
}

// ---------- OUTPUT ----------
function say(lines,{log=true}={}){
  const m=$('msg');m.replaceChildren();
  // brief clear-then-fill so screen readers announce repeated text too
  setTimeout(()=>m.replaceChildren(...lines.map(t=>{const p=document.createElement('p');p.textContent=t;return p})),40);
  if(log){const li=document.createElement('li');li.textContent=lines.join(' ');$('log').prepend(li)}
  update();
}

function mapLabel(){
  const at=k=>range(20).filter(i=>G.hz[i]===k).map(L).join(' and ');
  if(G.over)return `Cave map, fully revealed. The wumpus is in room ${at('wumpus')}. Bottomless pits are in rooms ${at('pit')}. Super bats are in rooms ${at('bat')}. You ended in room ${L(G.player)}.`;
  return `Cave map. You are in room ${L(G.player)}. Rooms explored: ${[...G.visited].map(L).sort((a,b)=>a-b).join(', ')}. ${tunnelsLine()}`;
}

function update(){
  const ex=exitsOf(G.player);
  $('room').textContent=L(G.player);
  $('arrows').textContent=G.arrows;
  $('quiver').innerHTML=range(ARROWS).map(i=>`<svg viewBox="0 0 10 34" class="${i<G.arrows?'':'spent'}"><path d="M5 9v23" stroke="#f3ecdf" stroke-width="2"/><path d="M1 10L5 1l4 9z" fill="#5ee0c8"/><path d="M5 26l-4 6M5 26l4 6" stroke="#ff9585" stroke-width="2"/></svg>`).join('');
  const w=G.over?[]:['pit','wumpus','bat'].filter(nearby);
  $('warns').innerHTML=G.over?'<li class="calm">The whole cave is revealed on the map.</li>'
    :w.length?w.map(k=>`<li>${ICON[k]}<span>${WARN[k]}</span></li>`).join(''):'<li class="calm">Nothing nearby. All is quiet.</li>';
  [...$('exits').children].forEach((li,i)=>{
    const e=ex[i],n=L(e.room);
    li.querySelector('.cap').textContent=`${e.dir.sym} ${e.dir.key}`;
    li.querySelector('.where').textContent=`${cap1(e.dir.id)} to room ${n}`;
    li.querySelector('.go').setAttribute('aria-label',`Go ${e.dir.id} to room ${n}`);
    li.querySelector('.shoot').setAttribute('aria-label',`Shoot an arrow into room ${n}`);
    li.querySelectorAll('button').forEach(b=>b.setAttribute('aria-disabled',String(G.over)));
  });
  $('aimbar').hidden=!G.aiming;
  document.body.classList.toggle('aiming',G.aiming);
  const cv=$('map').querySelector('canvas');if(cv)cv.setAttribute('aria-label',mapLabel());
  if(sk)sk.redraw();
}

// ---------- INPUT ----------
$('exits').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(G.over)return say(['The game is over. Choose New game to play again.'],{log:false});
  const ex=exitsOf(G.player)[+b.dataset.i];
  clearBuf();
  if(b.classList.contains('go'))move(ex.room);else shoot(ex.room);
});
$('new').addEventListener('click',newGame);
$('keys').addEventListener('change',e=>{keysOn=e.target.checked;try{localStorage.setItem('wumpus-keys',keysOn?'on':'off')}catch(err){}});
// After a mouse or touch click on a button, return focus to the map so Space shoots instead of re-pressing the button.
document.addEventListener('click',e=>{if(e.target.closest('button')&&e.detail>0)$('map').focus({preventScroll:true})});

document.addEventListener('keydown',e=>{
  if(!keysOn||!G||e.ctrlKey||e.metaKey||e.altKey)return;
  const t=e.target,k=e.key.toLowerCase();
  if(t.matches('input,textarea,select'))return;
  const native=t.closest('button,summary,a');   // keep Space/Enter native on controls
  if(k==='escape'){if(G.aiming||G.buf){e.preventDefault();clearBuf();if(G.aiming)aim(false)}return}
  if(k==='h'){e.preventDefault();const h=$('help');h.open=!h.open;if(h.open)h.querySelector('summary').focus();return}
  if(G.over){if(k==='n'){e.preventDefault();newGame()}return}
  if(KEYDIR[k]){
    e.preventDefault();if(e.repeat)return;
    const ex=exitsOf(G.player).find(x=>x.dir.id===KEYDIR[k]);
    if(ex)return act(ex.room);
    clearBuf();return say([`No tunnel leads ${KEYDIR[k]} from here.`,tunnelsLine()],{log:false});
  }
  if(/^[0-9]$/.test(k)){e.preventDefault();return digit(k)}
  if(k==='enter'&&G.buf&&!native){e.preventDefault();return commitBuf()}
  if(k===' '&&!native){e.preventDefault();if(!e.repeat)aim(!G.aiming);return}
  if(k==='r'){e.preventDefault();say(describe(),{log:false})}
});

// ---------- P5 SKETCH (instance mode) ----------
newGame();
new p5(s=>{
  let nr=20,R=200,cx=200,cy=200,cv;
  const P=i=>[cx+U[i][0]*R,cy+U[i][1]*R];
  const fit=()=>Math.floor(Math.max(260,Math.min($('map').clientWidth-20,innerHeight*0.82,760)));

  s.setup=()=>{
    const w=fit();
    cv=s.createCanvas(w,w).elt;
    cv.setAttribute('role','img');
    s.frameRate(30);
    s.textFont('Atkinson Hyperlegible');
    if(reduced)s.noLoop();
    sk=s;update();
    const ro=new ResizeObserver(()=>{const w=fit();if(w!==s.width)s.resizeCanvas(w,w)});
    ro.observe($('map'));
    cv.addEventListener('pointerdown',tap);
    if(document.fonts)document.fonts.ready.then(()=>s.redraw());
  };

  function tap(ev){
    if(!G||G.over)return;
    const b=cv.getBoundingClientRect(),x=(ev.clientX-b.left)*s.width/b.width,y=(ev.clientY-b.top)*s.height/b.height;
    const hit=ADJ[G.player].find(n=>{const[a,c]=P(n);return Math.hypot(a-x,c-y)<nr*1.5});
    if(hit!==undefined)return act(hit);
    const[a,c]=P(G.player);
    if(G.aiming&&Math.hypot(a-x,c-y)<nr*1.5)aim(false);
  }

  const label=(t,x,y,sz,col)=>{s.textSize(Math.max(13,sz));s.stroke(C.bg);s.strokeWeight(5);s.fill(col);s.text(t,x,y);s.noStroke()};

  function keycap(x,y,t,col){
    const z=Math.max(22,nr*1.05);
    s.noStroke();s.fill(C.dark);s.rect(x-z/2-2,y-z/2-2,z+4,z+4,7);
    s.fill(col);s.rect(x-z/2,y-z/2,z,z,6);
    s.fill(C.dark);s.textSize(Math.max(13,z*0.6));s.text(t,x,y+1);
  }

  function bat(x,y,z,col){
    const pts=[[-1,-.15],[-.6,-.5],[-.42,-.2],[-.2,-.35],[-.12,-.62],[0,-.42],[.12,-.62],[.2,-.35],[.42,-.2],[.6,-.5],[1,-.15],
               [.72,.02],[.55,.28],[.32,.08],[.12,.32],[0,.42],[-.12,.32],[-.32,.08],[-.55,.28],[-.72,.02]];
    s.noStroke();s.fill(col);s.beginShape();pts.forEach(([a,b])=>s.vertex(x+a*z,y+b*z));s.endShape(s.CLOSE);
    s.fill(C.dark);s.circle(x-z*.07,y-z*.24,z*.08);s.circle(x+z*.07,y-z*.24,z*.08);
  }
  function wind(x,y,z){
    s.noFill();s.stroke(C.wind);s.strokeWeight(Math.max(2,z*.12));
    for(let k=-1;k<=1;k++){s.beginShape();for(let t=0;t<=1.001;t+=.1)s.vertex(x-z*.55+t*z*1.1,y+k*z*.32+Math.sin(t*6.3)*z*.09);s.endShape()}
    s.noStroke();
  }
  function smell(x,y,z){
    s.noFill();s.stroke(C.red);s.strokeWeight(Math.max(2,z*.12));
    for(let k=-1;k<=1;k++){s.beginShape();for(let t=0;t<=1.001;t+=.1)s.vertex(x+k*z*.32+Math.sin(t*9)*z*.1,y+z*.55-t*z*1.1);s.endShape()}
    s.noStroke();
  }
  function wumpus(x,y,z){
    s.noStroke();s.fill(C.fur);s.beginShape();
    for(let k=0;k<22;k++){const a=k/22*s.TWO_PI,r=z*(k%2?.46:.6);s.vertex(x+Math.cos(a)*r,y+Math.sin(a)*r)}
    s.endShape(s.CLOSE);
    s.fill(C.ink);s.circle(x-z*.18,y-z*.1,z*.3);s.circle(x+z*.18,y-z*.1,z*.3);
    s.fill(C.dark);s.circle(x-z*.14,y-z*.07,z*.13);s.circle(x+z*.22,y-z*.07,z*.13);
    s.fill(C.dark);s.arc(x,y+z*.14,z*.56,z*.34,0,s.PI,s.CHORD);
    s.fill(C.ink);s.triangle(x-z*.18,y+z*.14,x-z*.1,y+z*.14,x-z*.14,y+z*.26);s.triangle(x+z*.1,y+z*.14,x+z*.18,y+z*.14,x+z*.14,y+z*.26);
  }
  function pit(x,y,z){
    s.fill('#000');s.stroke(C.wind);s.strokeWeight(2);s.circle(x,y,z);
    s.noFill();s.stroke('#2c4a63');s.circle(x,y,z*.66);s.circle(x,y,z*.34);s.noStroke();
  }

  // Angle of the widest gap between the current room's three tunnels
  function gapDir(px,py){
    const angs=ADJ[G.player].map(n=>{const[c,d]=P(n);return Math.atan2(d-py,c-px)}).sort((a,b)=>a-b);
    let gap=-1,mid=0;
    angs.forEach((a,k)=>{const b=k+1<angs.length?angs[k+1]:angs[0]+Math.PI*2;if(b-a>gap){gap=b-a;mid=(a+b)/2}});
    return mid;
  }

  s.draw=()=>{
    if(!G)return;
    const W=s.width;cx=cy=W/2;R=W*0.43;nr=Math.max(15,W*0.036);
    const fs=Math.max(13,nr*0.82);
    s.background(C.bg);s.strokeCap(s.ROUND);s.textAlign(s.CENTER,s.CENTER);s.textStyle(s.BOLD);
    const all=G.over;
    const known=new Set(G.visited);G.visited.forEach(v=>ADJ[v].forEach(n=>known.add(n)));
    const hot=G.aiming?C.red:C.glow;
    const ex=all?[]:exitsOf(G.player);

    // tunnels
    for(let i=0;i<20;i++)for(const j of ADJ[i]){
      if(j<i)continue;
      const lit=all||G.visited.has(i)||G.visited.has(j);
      s.stroke(lit?C.tun:C.edge);s.strokeWeight(lit?nr*.45:nr*.25);
      const[a,b]=P(i),[c,d]=P(j);s.line(a,b,c,d);
    }
    for(const e of ex){const[a,b]=P(G.player),[c,d]=P(e.room);s.stroke(hot);s.strokeWeight(nr*.32);s.line(a,b,c,d)}

    // your ring goes under the rooms so it never hides a room number
    const[px,py]=P(G.player);
    const pulse=reduced?0:Math.sin(s.frameCount*.08)*nr*.12;
    const youCol=G.result==='lost'?C.red:hot;
    s.noFill();s.stroke(youCol);s.strokeWeight(3);s.circle(px,py,nr*2.7+pulse);

    // rooms
    for(let i=0;i<20;i++){
      const[x,y]=P(i);
      if(!all&&!known.has(i)){s.noStroke();s.fill(C.edge);s.circle(x,y,nr*.7);continue}
      const vis=all||G.visited.has(i);
      s.stroke(C.rim);s.strokeWeight(2);
      if(!vis)s.drawingContext.setLineDash([4,4]);
      s.fill(vis?C.room:C.bg);s.circle(x,y,nr*2);
      s.drawingContext.setLineDash([]);s.noStroke();
      const z=all?G.hz[i]:null;
      if(z==='wumpus')wumpus(x,y,nr*2.3);
      else if(z==='pit')pit(x,y,nr*1.7);
      else if(z==='bat')bat(x,y,nr*1.05,C.bat);
      if(z){
        // room number in a badge on the corner, hazard name underneath
        const br=Math.max(11,nr*.55),bx=x+nr*.85,by=y-nr*.85;
        s.fill(C.ink);s.stroke(C.bg);s.strokeWeight(2);s.circle(bx,by,br*2);s.noStroke();
        s.fill(C.dark);s.textSize(Math.max(13,br*1.1));s.text(L(i),bx,by+1);
        label({wumpus:'Wumpus',pit:'Pit',bat:'Bats'}[z],x,y+nr*1.6,fs*.85,{wumpus:C.red,pit:C.wind,bat:C.bat}[z]);
      }
      else{s.fill(C.ink);s.textSize(fs);s.text(L(i),x,y+1)}
    }

    // you
    if(!all||!G.hz[G.player]){
      s.noStroke();s.fill(youCol);s.circle(px,py,nr*2);
      s.fill(C.dark);s.textSize(fs);s.text(L(G.player),px,py+1);
    }
    // "You" label sits in the widest gap between this room's tunnels, clear of other rooms
    const yd=gapDir(px,py);
    label('You',px+Math.cos(yd)*nr*2.1,py+Math.sin(yd)*nr*2.1,fs*.85,youCol);

    // tunnel keys at each tunnel's midpoint (wide screens only, where there is room)
    if(W>=460)for(const e of ex){const[c,d]=P(e.room);keycap(s.lerp(px,c,.5),s.lerp(py,d,.5),e.dir.key,hot)}

    // what you sense, drawn in the widest gap between tunnels
    const sense=all?[]:['wumpus','bat','pit'].filter(nearby);
    if(sense.length){
      const mid=gapDir(px,py)+Math.PI/5;   // nudge off the "You" label
      const ux=Math.cos(mid),uy=Math.sin(mid),dist=nr*2.7,gx=px+ux*dist,gy=py+uy*dist,sp=nr*1.25;
      sense.forEach((k,j)=>{
        const o=(j-(sense.length-1)/2)*sp,x=gx-uy*o,y=gy+ux*o;
        s.noStroke();s.fill(C.bg);s.circle(x,y,nr*1.25);
        if(k==='wumpus')smell(x,y,nr*.85);else if(k==='pit')wind(x,y,nr*.85);else bat(x,y,nr*.55,C.bat);
      });
    }
  };
},$('map'));
