'use strict';

(() => {
  const cloud = new Image();
  cloud.src = './assets/fleet3d/fog.webp';
  const layers = new WeakMap();
  const shotDuration = 880;
  const clamp = value => Math.min(1, Math.max(0, value));

  function fogLayer(element, ctx, project, size, height, cells, effects, now, unit) {
    let canvas = layers.get(element);
    if (!canvas) {
      canvas = document.createElement('canvas');
      layers.set(element, canvas);
    }
    if (canvas.width !== ctx.canvas.width || canvas.height !== ctx.canvas.height) {
      canvas.width = ctx.canvas.width;
      canvas.height = ctx.canvas.height;
    }
    const fog = canvas.getContext('2d');
    fog.clearRect(0, 0, canvas.width, canvas.height);
    const corners = [[-.12,-.12],[size+.12,-.12],[size+.12,height+.12],[-.12,height+.12]];
    fog.save();
    fog.beginPath();
    corners.forEach(([x,y],i) => {
      const point = project(x,y,0);
      i ? fog.lineTo(point.x,point.y) : fog.moveTo(point.x,point.y);
    });
    fog.closePath();
    fog.shadowColor = '#a9bac6ac';
    fog.shadowBlur = Math.max(9, Math.min(25, unit*.42));
    fog.fillStyle = '#a6b6c2e5';
    fog.fill();
    fog.shadowBlur = 0;
    fog.clip();
    if (cloud.complete && cloud.naturalWidth) {
      const pattern = fog.createPattern(cloud,'repeat');
      const scale = Math.max(.7, Math.min(1.65, canvas.width/560));
      pattern.setTransform(new DOMMatrix().translate(now*.013,now*.006).scale(scale));
      fog.globalAlpha = .72;
      fog.fillStyle = pattern;
      fog.fillRect(0,0,canvas.width,canvas.height);
    }
    fog.restore();

    fog.globalCompositeOperation = 'destination-out';
    for (let r=0;r<height;r++) for (let c=0;c<size;c++) {
      if (!cells[r][c]) continue;
      const key = r*size+c;
      const start = effects.reveal.get(key) ?? effects.shot.get(key);
      const strength = start === undefined ? 1 : clamp((now-start-460)/350);
      if (!strength) continue;
      const p = project(c+.5,r+.5,0);
      const radius = unit*.85;
      if (p.x < -radius || p.x > canvas.width+radius || p.y < -radius || p.y > canvas.height+radius) continue;
      const edge = fog.createRadialGradient(p.x,p.y,radius*.61,p.x,p.y,radius);
      edge.addColorStop(0,'rgba(0,0,0,'+strength+')');
      edge.addColorStop(1,'rgba(0,0,0,0)');
      fog.fillStyle = edge;
      fog.fillRect(p.x-radius,p.y-radius,radius*2,radius*2);
    }
    fog.globalCompositeOperation = 'source-over';
    ctx.drawImage(canvas,0,0);
  }

  function splash(ctx, project, x, y, progress, scale, hit) {
    const center = project(x,y,0);
    ctx.save();
    const ring = .16 + progress*.95;
    ctx.lineWidth = Math.max(.55, scale*(1-progress)*.032);
    ctx.strokeStyle = 'rgba(212,244,255,'+(.74*(1-progress))+')';
    ctx.beginPath();
    for(let i=0;i<=24;i++) {
      const theta=i*Math.PI/12;
            const horizontal=Math.cos(theta),vertical=Math.sin(theta);
      const curve=value=>Math.sign(value)*Math.abs(value)**(hit?.61:.82);
      const crest=ring*(1+.13*Math.sin(theta*5+progress*6));
      const p=project(x+crest*curve(horizontal),y+crest*curve(vertical),.015);
      i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y);
    }
    ctx.stroke();
    const spray = 4*progress*(1-progress);
    for(let i=0;i<18;i++) {
      const phi=i*2.399963;
      const distance=progress*(.28+(i%6)*.13);
      const tip=project(x+Math.cos(phi)*distance,y+Math.sin(phi)*distance,spray*(.22+(i%5)*.11));
      ctx.strokeStyle='rgba(227,247,255,'+(1-progress)*(.32+(i%4)*.12)+')';
      ctx.beginPath();
      ctx.moveTo(tip.x,tip.y);
      ctx.lineTo(tip.x+(center.x-tip.x)*.10,tip.y+(center.y-tip.y)*.17);
      ctx.stroke();
    }
    ctx.restore();
  }

  const varying = (i,seed) => {
    const value=Math.sin(i*81.7+seed*23.81)*41853.292;
    return value-Math.floor(value);
  };

  function shard(ctx,project,x,y,z,heading,size,color,kind=0) {
    const co=Math.cos(heading),si=Math.sin(heading);
    const len=size*(kind===1?1.75:1.9);
    const halfWidth=kind===1?.095:kind===2?.06:.145;
    const camber=kind===1?.50:0;
    const shape=[[-.53,-.72],[-.45,-1],[.31,-.9],[.49,-.58],[.35,-.08],
      [.54,.26],[.42,.87],[-.34,1],[-.52,.69],[-.39,.18]];
    const local=(along,across,drop=0)=>{
      const a=along*len,b=(across*halfWidth+camber*(along*along-.16))*len;
      return project(x+a*co-b*si,y+a*si+b*co,z+(.021*Math.sin(along*6)-drop)*len);
    };
    const center=local(0,0);
    const edge=local(.52,0);
    const onScreen=Math.hypot(edge.x-center.x,edge.y-center.y)*2;
    if(onScreen<1 || center.x< -onScreen || center.y< -onScreen ||
      center.x>ctx.canvas.width+onScreen || center.y>ctx.canvas.height+onScreen)return;
    function outline(drop){
      ctx.beginPath();
      shape.forEach(([a,b],i)=>{
        const p=local(a,b,drop);
        i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);
      });
      ctx.closePath();
    }
    outline(kind===1?.095:.064);
    ctx.fillStyle='#34251d';
    ctx.fill();
    outline(0);
    ctx.fillStyle=color;
    ctx.fill();
    if(onScreen<6)return;
    ctx.save();
    ctx.clip();
    ctx.lineWidth=Math.max(.55,onScreen*.019);
    for(const offset of [-.65,-.15,.55]){
      ctx.beginPath();
      for(let i=0;i<=8;i++){
        const a=-.5+i/8;
        const p=local(a,offset+.09*Math.sin(i*1.45+offset));
        i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);
      }
      ctx.strokeStyle=offset<0?'#3f28177f':'#e8bb805d';
      ctx.stroke();
    }
    const split=[[-.50,-.62],[-.43,-.20],[-.51,.25],[-.46,.69]];
    ctx.beginPath();
    split.forEach(([a,b],i)=>{
      const p=local(a,b);
      i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);
    });
    ctx.lineWidth=Math.max(.75,onScreen*.027);
    ctx.strokeStyle='#f1cf919d';
    ctx.stroke();
    if(onScreen>=13 && kind!==2){
      const iron=local(kind===1?.22:-.22,0);
      ctx.fillStyle='#2a2926';
      ctx.fillRect(iron.x-.7,iron.y-.7,1.4,1.4);
    }
    ctx.restore();
  }

  function paintDamage(ctx,project,game,side,now) {
    const grid=side==='enemy'?game.enemyGrid:game.myGrid;
    const hits=game.visualHits[side];
    const palette=['#845735','#ac7646','#66513d','#866440','#493925'];
    for(let r=0;r<game.height;r++) for(let c=0;c<game.size;c++) {
      const value=grid[r][c];
      if(value!==3 && value!==4) continue;
      const key=r*game.size+c;
      const active=hits.get(key);
      if(active!==undefined && now-active<510) continue;
      const x=c+.5, y=r+.5;
      if(side==='own' && value===3) {
        ctx.beginPath();
        for(let i=0;i<18;i++){
          const a=i*Math.PI/9, radius=.27+.051*Math.sin(5*a)+.029*Math.sin(9*a);
          const p=project(x+radius*Math.cos(a),y+radius*Math.sin(a),.14);
          i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);
        }
        ctx.closePath();
        ctx.lineWidth=2;
        ctx.strokeStyle='#432f21cc';
        ctx.stroke();
        for(let i=0;i<4;i++){
          const v=i*Math.PI/2+varying(i,key);
          shard(ctx,project,x+.33*Math.cos(v),y+.33*Math.sin(v),.15,v,.12,palette[i]);
        }
        continue;
      }
      for(let i=0;i<(value===4?8:6);i++) {
        const a=i*2.399963;
        const drift=.04*Math.sin(now*.001+i);
        const radius=(value===4?.48:.34)*varying(i+9,key);
        shard(ctx,project,x+Math.cos(a)*radius+drift,y+Math.sin(a)*radius,.025,
          a+.16*Math.sin(now*.0018+i),.10+.20*varying(i,key),palette[(i+key)%palette.length],
          i%5===0?1:i%3===0?2:0);
      }
    }
  }

  function impactBurst(ctx,project,x,y,progress,unit,heavy,seed) {
    const palette=['#8c5d38','#744c30','#c0935f','#957145','#574434'];
    for(let i=0;i<(heavy?24:15);i++){
      const a=i*2.399963;
      const spread=.25+varying(i,seed)*1.4;
      const drift=progress*spread;
      const height=Math.max(.018,4*progress*(1-progress)*(.20+varying(i+12,seed)*.80));
      ctx.globalAlpha=1-progress*.76;
      shard(ctx,project,x+drift*Math.cos(a),y+drift*Math.sin(a),height,
        a+progress*5,.08+varying(i+8,seed)*.16,palette[i%palette.length],i%5===0?1:i%3===0?2:0);
    }
    ctx.globalAlpha=1;
    for(let i=0;i<8;i++){
      const direction=i*2.399963;
      const spread=progress*.43;
      const p=project(x+spread*Math.cos(direction),y+spread*Math.sin(direction),.14+progress*(.44+varying(i,seed)*.62));
      const radius=Math.max(2,unit*(.09+progress*.30)*(1+varying(i+8,seed)*.33));
      const puff=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,radius);
      const flash=progress<.12;
      puff.addColorStop(0,flash?'rgba(255,224,151,'+(.83-progress*4)+')':'rgba(59,56,52,'+(.36*(1-progress))+')');
      puff.addColorStop(1,'rgba(72,67,62,0)');
      ctx.fillStyle=puff;
      ctx.fillRect(p.x-radius,p.y-radius,radius*2,radius*2);
    }
  }


  function paintCannon(ctx, project, x, y, elapsed, unit, { hit = false, heavy = false, seed = 0 } = {}) {
    const time = elapsed / shotDuration;
    if (time < 0 || time >= 2.5) return;
    if (time >= .60) {
      if (time < 1.36) splash(ctx, project, x, y, (time - .60) / .76, unit, hit);
      if (hit) impactBurst(ctx, project, x, y, clamp((time - .60) / 1.90), unit, heavy, seed);
      return;
    }
    const p = project(x, y, 0);
    const radius = unit * .72;
    const target = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, radius);
    target.addColorStop(0, 'rgba(210,70,53,' + (.32 * (1 - time)) + ')');
    target.addColorStop(1, 'rgba(210,70,53,0)');
    ctx.fillStyle = target;
    ctx.fillRect(p.x - radius, p.y - radius, 2 * radius, 2 * radius);
    const flight = clamp((time - .10) / .50);
    if (!flight) return;
    const trajectory = u => project(x - (1 - u) * 3.9, y + (1 - u) * 2.8, (1 - u) * .5 + 1.6 * 4 * u * (1 - u));
    const center = trajectory(flight);
    const tail = trajectory(Math.max(0, flight - .10));
    ctx.strokeStyle = 'rgba(189,183,167,.35)';
    ctx.lineWidth = Math.max(1.2, unit * .085);
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(center.x, center.y);
    ctx.stroke();
    const ball = Math.max(2.2, unit * .12);
    const metal = ctx.createRadialGradient(center.x - ball * .28, center.y - ball * .32, 0, center.x, center.y, ball);
    metal.addColorStop(0, '#adada0');
    metal.addColorStop(.37, '#414743');
    metal.addColorStop(1, '#10191d');
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.arc(center.x, center.y, ball, 0, Math.PI * 2);
    ctx.fill();
  }

  window.aquatoriaEffects = {
    paint(element, ctx, { camera, renderer, game, side, now }) {
      const project = (x,y,z) => renderer.project(x,y,z,camera);
      const enemy = side === 'enemy';
      const effects = game.shotEffects[side];
      if (enemy) fogLayer(element,ctx,project,game.size,game.height,game.enemyGrid,
        { shot:effects, reveal:game.fogReveals },now,camera.scale);
      paintDamage(ctx,project,game,side,now);
      for (const [key,start] of game.visualHits[side]) {
        if (now < start || now - start >= shotDuration * 2.5) continue;
        const x=key%game.size+.5;
        const y=Math.floor(key/game.size)+.5;
        const cell=(enemy ? game.enemyGrid : game.myGrid)[Math.floor(y)][Math.floor(x)];
        paintCannon(ctx, project, x, y, now - start, camera.scale, { hit: cell === 3 || cell === 4, heavy: cell === 4, seed: key });
      }
    }
  };
})();
