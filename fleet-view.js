'use strict';

(() => {
  const modelNumbers = {
    line1: 2, line2: 1, line3: 9, line4: 12, line5: 16,
    sq2: 5, sq3: 30, corner3: 3, t4: 11
  };

  const modelFor = shape => battleshipRules.SHAPE_TEMPLATES[shape].model ?? 100 + modelNumbers[shape];

  const artRotations = {"1":0,"2":0,"3":0,"4":0,"5":0,"6":0,"7":0,"8":0,"9":0,"10":0,"11":0,"12":0,"13":0,"14":1,"15":0,"16":0,"17":0,"21":0,"22":0,"23":0,"24":0,"25":0,"26":1,"27":0,"28":0,"29":0,"30":0,"31":0,"32":0,"33":0,"34":0,"35":0,"36":0,"37":0,"38":0,"39":0,"40":0,"41":0,"42":0,"43":0,"44":0,"45":0,"46":0,"47":0,"48":0,"49":0,"50":1};
  const fleet = new Map(Object.entries(battleshipRules.SHAPE_TEMPLATES).map(([shape, template]) => {
    const cells = template.cells.map(([r, c]) => [c, r]);
    const width = Math.max(...cells.map(([x]) => x)) + 1;
    const height = Math.max(...cells.map(([, y]) => y)) + 1;
    const grid = Array.from({ length: height }, () => Array(width).fill('0'));
    for (const [x, y] of cells) grid[y][x] = '1';
    const number = template.model ?? modelNumbers[shape];
    return [modelFor(shape), { number, artRotation: artRotations[number] || 0, reference: Boolean(template.model), cells, width, height, grid: grid.map(row => row.join('')), cell_count: cells.length }];
  }));

  const positions = new WeakMap();
  function position(ship, id) {
    const cached = positions.get(ship.cells);
    if (cached) return cached;
    const y = Math.min(...ship.cells.map(([r]) => r));
    const x = Math.min(...ship.cells.map(([, c]) => c));
    const cells = ship.cells.map(([r, c]) => (r - y) + ',' + (c - x)).sort().join(';');
    const template = battleshipRules.SHAPE_TEMPLATES[ship.shapeKey];
    const r = [0, 1, 2, 3].find(rotation =>
      battleshipRules.rotateOffsets(template.cells, rotation).map(cell => cell.join(',')).sort().join(';') === cells);
    const result = { n: modelFor(ship.shapeKey), id, x, y, r: r ?? 0 };
    positions.set(ship.cells, result);
    return result;
  }

  let rendererLoad;
  function loadRenderer() {
    if (!rendererLoad) {
      const loadScript = (src) => new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
      rendererLoad = loadScript("./fleet-materials.js").then(() => loadScript("./scene3d.js")).catch(error => {
        rendererLoad = null;
        throw error;
      });
    }
    return rendererLoad;
  }

  const softwareModels = new Map();
  function drawSoftwareFleet(renderer, canvas, ships, size) {
    const unit = canvas.width / size;
    const ctx = canvas.getContext("2d");
    const resolution = 24;
    for (const ship of ships) {
      const key = ship.n + ":" + ship.r;
      let cached = softwareModels.get(key);
      if (!cached) {
        const model = fleet.get(ship.n);
        const W = (ship.r % 2 ? model.height : model.width) + 2;
        const H = (ship.r % 2 ? model.width : model.height) + 2;
        cached = document.createElement("canvas");
        cached.width = W * resolution;
        cached.height = H * resolution;
        const frame = renderer.render({
          width: cached.width, height: cached.height, W, H, fleet,
          ships: [{ ...ship, x: 1, y: 1 }], angle: 62, time: 0,
          grid: false, animated: false, flatOriginal: true, tactical: true, transparent: true
        });
        cached.getContext("2d").drawImage(frame, 0, 0);
        softwareModels.set(key, cached);
      }
      ctx.drawImage(cached, (ship.x - 1) * unit, (ship.y - 1) * unit,
        cached.width * unit / resolution, cached.height * unit / resolution);
    }
  }

  window.drawFleetBoards = async function drawFleetBoards(game) {
    const node = game.root.querySelector(".bs-board-frame");
    if (!node) return;
    try {
      await loadRenderer();
      const renderer = window.Naval3D;
      if (!renderer?.available) return;
      await renderer.texturesReady;
      if (!node.isConnected) return;
      const size = game.size;
      const ships = game.myShips.filter(ship => ship.cells.length &&
        (game.phase === "setup" || ship.cells.some(([r,c]) => game.myGrid[r][c] !== 4)))
        .map(ship => position(ship, ship.id));
      const key = JSON.stringify([size, ships]);
      if (game.boardFrames.own?.key !== key) {
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(360, Math.min(1600, size * 28));
        canvas.height = Math.round(canvas.width * game.height / size);
        if (renderer.backend === "WebGL") {
          const frame = renderer.render({
            width: canvas.width, height: canvas.height, W: size, H: game.height, fleet, ships,
            angle: 62, time: 0, grid: false, animated: false, flatOriginal: true, tactical: true
          });
          canvas.getContext("2d").drawImage(frame, 0, 0);
        } else {
          drawSoftwareFleet(renderer, canvas, ships, size);
        }
        game.boardFrames.own = { key, canvas };
      }
      const { canvas } = game.boardFrames.own;
      node.width = canvas.width;
      node.height = canvas.height;
      node.getContext("2d").drawImage(canvas, 0, 0);
      node.closest("[data-board]").classList.add("has-3d");
    } catch (error) {
      console.warn("3D board unavailable", error);
    }
  };

  function aquatoriaPosition(ship) {
    const base = position(ship, ship.id);
    const number = {line1:17,line2:2,line3:4,line4:6,line5:12,t4:8}[ship.shapeKey] ?? modelNumbers[ship.shapeKey];
    const model = fleet.get(number);
    if (!model || model.cell_count !== ship.cells.length) return base;
    const authored = model.cells.map(([x,y])=>[y,x]);
    const footprint = ship.cells.map(([r,c])=>(r-base.y)+","+(c-base.x)).sort().join(";");
    const turn = [0,1,2,3].find(r=>battleshipRules.rotateOffsets(authored,r)
      .map(cell=>cell.join(",")).sort().join(";")===footprint);
    return turn === undefined ? base : { ...base, n:number, r:turn };
  }

  function bindAquatoriaCamera(viewport, state, signal) {
    let drag;
    const fingers=new Map();
    let touchGesture=false;
    let suppressTouchClickUntil=0;
    const listen=(name,fn,options={})=>viewport.addEventListener(name,fn,{...options,signal});
    const metrics=()=>{
      const [a,b]=fingers.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    };
    const zoomAt=(factor,x,y)=>{
      const rect=viewport.getBoundingClientRect();
      const anchorX=x-rect.left-rect.width/2,anchorY=y-rect.top-rect.height/2;
      const zoom=Math.max(.65,Math.min(15,state.zoom*factor));
      const ratio=zoom/state.zoom;
      state.panX=anchorX-(anchorX-state.panX)*ratio;
      state.panY=anchorY-(anchorY-state.panY)*ratio;
      state.zoom=zoom;
    };
    listen('contextmenu',event=>event.preventDefault());
    listen('pointerdown',event=>{
      if(event.pointerType==='touch') {
        fingers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        if(fingers.size===2) {
          touchGesture=true;
          viewport.classList.add('is-dragging');
        }
        return;
      }
      if (event.button !== 2) return;
      drag={id:event.pointerId,x:event.clientX,y:event.clientY};
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-dragging');
      event.preventDefault();
    });
    listen('pointermove',event=>{
      if(fingers.has(event.pointerId)) {
        const before=fingers.size>=2?metrics():null;
        fingers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        if(before) {
          const after=metrics();
          zoomAt(after.distance/before.distance,before.x,before.y);
          state.panX+=after.x-before.x;
          state.panY+=after.y-before.y;
        }
        return;
      }
      if (drag?.id!==event.pointerId) return;
      const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
      if (event.shiftKey) {
        state.panX+=dx;
        state.panY+=dy;
      } else {
        state.yaw=(state.yaw-dx*.009)%(Math.PI*2);
        state.angle=Math.max(18,Math.min(86,state.angle+dy*.25));
      }
      Object.assign(drag,{x:event.clientX,y:event.clientY});
    });
    const end=event=>{
      if(fingers.delete(event.pointerId)&&touchGesture) {
        suppressTouchClickUntil=performance.now()+350;
        if(!fingers.size) touchGesture=false;
      }
      if(drag?.id===event.pointerId) drag=null;
      if(!drag&&fingers.size<2) viewport.classList.remove('is-dragging');
    };
    for(const type of ['pointerup','pointercancel','lostpointercapture']) listen(type,end);
    listen('click',event=>{
      if(event.pointerType!=='touch'&&!event.sourceCapabilities?.firesTouchEvents) return;
      if(!touchGesture&&performance.now()>=suppressTouchClickUntil) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },{capture:true});
    listen('wheel',event=>{
      event.preventDefault();
      const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?180:1);
      zoomAt(Math.exp(-delta/480),event.clientX,event.clientY);
    },{passive:false});
    listen('keydown',event=>{
      const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
      if(!direction) return;
      event.preventDefault();
      if(event.shiftKey) {
        state.panX+=direction[0]*28;
        state.panY+=direction[1]*28;
      } else {
        state.yaw-=direction[0]*.14;
        state.angle=Math.max(18,Math.min(86,state.angle+direction[1]*4));
      }
    });
  }

  function alignPhysicalGrid(renderer, overlay, screen, unit, ratio) {
    const origin=renderer.project(-1,-1,0,screen);
    const east=renderer.project(0,-1,0,screen);
    const south=renderer.project(-1,0,0,screen);
    const step=unit*ratio;
    const matrix=[(east.x-origin.x)/step,(east.y-origin.y)/step,
      (south.x-origin.x)/step,(south.y-origin.y)/step,origin.x/ratio,origin.y/ratio];
    overlay.style.transform='matrix('+matrix.join(',')+')';
  }

  const aquatoriaLoops = new WeakMap();

  window.stopAquatoria = function stopAquatoria(game) {
    const loop=aquatoriaLoops.get(game);
    if (loop) {
      clearTimeout(loop.frame);
      loop.abort.abort();
      aquatoriaLoops.delete(game);
    }
  };

  window.drawAquatoria = async function drawAquatoria(game) {
    window.stopAquatoria(game);
    const surfaces=[...game.root.querySelectorAll('.bs-aquatoria')].map(node=>{
      const viewport=node.closest('[data-board]');
      const side=viewport.dataset.board;
      const camera=game.aquatoriaCameras[side]??={yaw:0,angle:65,zoom:1,panX:0,panY:0};
      return {node,viewport,side,camera,overlay:viewport.querySelector('.bs-physical-grid')};
    });
    if (!surfaces.length) return;
    const loop={abort:new AbortController()};
    aquatoriaLoops.set(game,loop);
    for(const surface of surfaces) bindAquatoriaCamera(surface.viewport,surface.camera,loop.abort.signal);
    const current=()=>aquatoriaLoops.get(game)===loop && surfaces.every(surface=>surface.node.isConnected);
    const fallback=()=>{
      if(!current()) return;
      game.aquatoriaFallback=true;
      game.render();
    };
    try {
      await loadRenderer();
      const renderer=window.Naval3D;
      if(!current()) return;
      if(!renderer?.available) {
        fallback();
        return;
      }
      const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const softwareOverview=renderer.backend!=='WebGL' && game.size>10;
      const interval=renderer.backend==='WebGL'?45:115;
      let stateKey;
      let loadingModels=false;
      let texturesReady=false;
      renderer.texturesReady.then(() => {
        texturesReady=true;
        stateKey=null;
      });
      function frame() {
        if(!current()) return;
        loop.frame=setTimeout(frame,interval);
        if(document.querySelector('dialog[open]')) return;
        const key=reducedMotion && JSON.stringify([game.battleView?.revision, surfaces.map(({camera,node})=>[camera,node.clientWidth,node.clientHeight])]);
        if(key && key===stateKey && !loadingModels) return;
        stateKey=key;
        loadingModels=false;
        const now=performance.now();
        try {
          const afloat=[];
          const damage=[];
          for(const ship of game.myShips) {
            if(!ship.cells.length) continue;
            if(game.phase==="setup") { afloat.push(aquatoriaPosition(ship)); continue; }
            const sunk=ship.cells.every(([r,c])=>game.myGrid[r][c]===4);
            const recent=ship.cells.map(([r,c])=>game.visualHits.own.get(r*game.size+c)??-Infinity);
            const since=now-Math.max(...recent);
            if(!sunk || since<1750) {
              afloat.push({ ...aquatoriaPosition(ship), sink:sunk?Math.max(0,(since-510)/1240):0 });
              for(const [r,c] of ship.cells) {
                const age=now-(game.visualHits.own.get(r*game.size+c)??-Infinity);
                if(game.myGrid[r][c]>=3 && age>=510) damage.push([r,c]);
              }
            }
          }
          for(const {node,overlay,side,camera} of surfaces) {
            const ratio=Math.min(1.5,1000/Math.max(node.clientWidth,node.clientHeight));
            const width=Math.max(1,Math.round(node.clientWidth*ratio));
            const height=Math.max(1,Math.round(node.clientHeight*ratio));
            if(node.width!==width || node.height!==height) {
              node.width=width;
              node.height=height;
            }
            const options={
              width,height,W:game.size,H:game.height,fleet,ships:side==='own'&&texturesReady?afloat:[],damage:side==='own'?damage:null,
              angle:camera.angle,yaw:camera.yaw,zoom:camera.zoom,
              panX:camera.panX*ratio,panY:camera.panY*ratio,
              animated:!reducedMotion,time:reducedMotion?0:now/1000,grid:false
            };
            const context=node.getContext('2d');
            let screen;
            if(softwareOverview) {
              const building=paintSoftwareOverview(renderer,context,{...options,flatSea:true});
              loadingModels=loadingModels || building;
              screen=renderer.setupCam(options);
            } else {
              context.drawImage(renderer.render(options),0,0);
              screen=renderer.inspect();
            }
            alignPhysicalGrid(renderer,overlay,screen,Number(node.dataset.unit),ratio);
            window.aquatoriaEffects?.paint(node,context,{camera:screen,renderer,game,side,now});
          }
        } catch(error) {
          console.warn('V8 aquatoria rendering failed',error);
          fallback();
        }
      }
      frame();
    } catch(error) {
      console.warn('V8 aquatoria unavailable',error);
      fallback();
    }
  };


  window.inspectV8Fleet = async function inspectV8Fleet() {
    await loadRenderer();
    return [...fleet.values()].filter(model=>model.reference)
      .map(model=>({ ...Naval3D.inspectModel(model),profile:Naval3D.buoyancyClass(model) }));
  };


  function controlCamera(canvas, tilt, resetButton, signal) {
    const camera = { yaw: 0, zoom: 1, panX: 0, panY: 0 };
    const fingers = new Map();
    let drag;
    const listen = (target, name, handler, options = {}) => target.addEventListener(name, handler, { ...options, signal });
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const reset = () => {
      Object.assign(camera, { yaw: 0, zoom: 1, panX: 0, panY: 0 });
      tilt.value = '65';
    };
    const orbit = (dx, dy) => {
      camera.yaw = (camera.yaw - dx * .009) % (Math.PI * 2);
      tilt.value = clamp(Number(tilt.value) + dy * .23, Number(tilt.min), Number(tilt.max));
    };
    const pan = (dx, dy) => {
      camera.panX += dx;
      camera.panY += dy;
    };
    const zoom = (factor, x, y) => {
      const rect = canvas.getBoundingClientRect();
      const next = clamp(camera.zoom * factor, .5, 18);
      const ratio = next / camera.zoom;
      camera.zoom = next;
      camera.panX = x - rect.left - rect.width / 2 - (x - rect.left - rect.width / 2 - camera.panX) * ratio;
      camera.panY = y - rect.top - rect.height / 2 - (y - rect.top - rect.height / 2 - camera.panY) * ratio;
    };
    const pinch = () => {
      const [a,b] = fingers.values();
      return { x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)) };
    };

    listen(resetButton, 'click', reset);
    listen(canvas, 'contextmenu', event => event.preventDefault());
    listen(canvas, 'wheel', event => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 180 : 1);
      zoom(Math.exp(-delta / 480), event.clientX, event.clientY);
    }, { passive: false });
    listen(canvas, 'pointerdown', event => {
      if (event.pointerType === 'touch') {
        fingers.set(event.pointerId, {x:event.clientX,y:event.clientY});
      } else {
        if (event.button !== 0 && event.button !== 2) return;
        drag = { id:event.pointerId, button:event.button, x:event.clientX, y:event.clientY };
        canvas.focus({ preventScroll:true });
      }
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('is-dragging');
      event.preventDefault();
    });
    listen(canvas, 'pointermove', event => {
      const point = {x:event.clientX,y:event.clientY};
      if (drag?.id === event.pointerId) {
        const move = drag.button === 2 && !event.shiftKey ? pan : orbit;
        move(point.x-drag.x,point.y-drag.y);
        Object.assign(drag,point);
      } else if (fingers.has(event.pointerId)) {
        const old = fingers.get(event.pointerId);
        const before = fingers.size >= 2 ? pinch() : null;
        fingers.set(event.pointerId,point);
        if (before) {
          const after = pinch();
          zoom(after.distance / before.distance, before.x,before.y);
          pan(after.x-before.x,after.y-before.y);
        } else orbit(point.x-old.x,point.y-old.y);
      }
    });
    const release = event => {
      fingers.delete(event.pointerId);
      if (drag?.id === event.pointerId) drag = null;
      if (!drag && !fingers.size) canvas.classList.remove('is-dragging');
    };
    for (const type of ['pointerup','pointercancel','lostpointercapture']) listen(canvas,type,release);
    listen(canvas, 'keydown', event => {
      const directions = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] };
      const dir = directions[event.key];
      if (!dir) return;
      event.preventDefault();
      (event.shiftKey ? pan : orbit)(dir[0]*26,dir[1]*26);
    });
    return { camera, reset };
  }

  const overviewSprites = new Map();
  const lastOverviewSprite = new Map();
  function paintSoftwareOverview(renderer, ctx, options) {
    const view = renderer.setupCam(options);
    const {width,height,ships,angle,yaw,time,animated} = options;
    ctx.drawImage(renderer.render({ ...options, ships: [], animated: false }),0,0);

    const frames = [];
    for (const ship of ships) {
      const model = fleet.get(ship.n);
      const odd = ship.r % 2;
      const centerX = ship.x + (odd ? model.height : model.width) / 2;
      const centerY = ship.y + (odd ? model.width : model.height) / 2;
      const center = renderer.project(centerX,centerY,0,view);
      const margin = (Math.max(model.width,model.height)+2)*view.scale;
      if (center.x < -margin || center.x > width+margin || center.y < -margin || center.y > height+margin) continue;
      frames.push({ship,model,center});
    }
    frames.sort((a,b)=>a.center.depth-b.center.depth);

    let builds = 0;
    const resolution = 24;
    const pitchStep = Math.round(angle/8)*8;
    for (const {ship,model,center} of frames) {
      const frameYaw = yaw - ship.r * Math.PI / 2;
      const turnStep = ((Math.round(frameYaw * 12 / Math.PI) % 24) + 24) % 24;
      const key = ship.n + ':' + turnStep + ':' + pitchStep;
      const lastKey = ship.n + ':' + ship.r;
      let sprite = overviewSprites.get(key);
      if (!sprite && builds < 2) {
        builds++;
        const span = 2 + Math.ceil(Math.hypot(model.width,model.height));
        const image = document.createElement('canvas');
        image.width = image.height = span * resolution;
        const pixels = renderer.render({
          width:image.width, height:image.height, W:span,H:span,fleet,
          ships:[{ ...ship, r:0, x:(span-model.width)/2, y:(span-model.height)/2 }],
          angle:pitchStep, yaw:turnStep*Math.PI/12, pixelsPerUnit:resolution,
          time:0, grid:false, flatSea:true, animated:false, transparent:true
        });
        const pivot = renderer.project(span/2,span/2,0);
        image.getContext('2d').drawImage(pixels,0,0);
        sprite = {image,pivot};
        if (overviewSprites.size >= 240) overviewSprites.delete(overviewSprites.keys().next().value);
        overviewSprites.set(key,sprite);
      }

      if (sprite) lastOverviewSprite.set(lastKey,sprite);
      else sprite = lastOverviewSprite.get(lastKey);
      if (!sprite) continue;
      const pose = renderer.floatPose(model,ship,time,animated,true);
      const relativeYaw = yaw - ship.r*Math.PI/2;
      const roll = pose.roll*Math.cos(relativeYaw) - pose.pitch*Math.sin(relativeYaw);
      const pitch = pose.pitch*Math.cos(relativeYaw) + pose.roll*Math.sin(relativeYaw);
      const factor = view.scale/resolution;
      ctx.save();
      ctx.translate(center.x,center.y);
      ctx.rotate(roll*Math.cos(angle*Math.PI/180));
      ctx.scale(factor,factor*(1+pitch*.28));
      ctx.drawImage(sprite.image,-sprite.pivot.x,-sprite.pivot.y);
      ctx.restore();
    }
    return frames.length > 0 && builds > 0;
  }


  window.openFleetView = async function openFleetView(game) {
    const dialog = document.getElementById('fleet3d-dialog');
    const canvas = document.getElementById('fleet3d-canvas');
    const selector = document.getElementById('fleet3d-ship');
    const tilt = document.getElementById('fleet3d-tilt');
    const resetButton = document.getElementById('fleet3d-reset');
    const status = document.getElementById('fleet3d-status');
    const ctx = canvas.getContext('2d');
    selector.replaceChildren(new Option('Флот на поле', 'all'));
    const currentTypes = new Set(game.myShips.map(ship => ship.shapeKey));
    for (const shape of currentTypes) selector.add(new Option(battleshipRules.SHAPE_TEMPLATES[shape].label, shape));
    const catalogue = document.createElement('optgroup');
    catalogue.label = 'Каталог V8';
    for (const [shape,template] of Object.entries(battleshipRules.SHAPE_TEMPLATES)) {
      if (template.model && !currentTypes.has(shape)) catalogue.append(new Option(template.label,shape));
    }
    selector.append(catalogue);
    if (!game.myShips.some(ship => ship.cells.length)) selector.value = game.myShips[0].shapeKey;
    status.textContent = 'Загружаем 3D-флот…';
    dialog.showModal();
    const controller = new AbortController();
    const { camera, reset } = controlCamera(canvas, tilt, resetButton, controller.signal);
    reset();
    selector.addEventListener('change', reset, { signal: controller.signal });
    dialog.addEventListener('close', () => controller.abort(), { once: true });
    try {
      await loadRenderer();
      await window.Naval3D?.texturesReady;
    } catch {
      status.textContent = 'Не удалось загрузить 3D-флот. Попробуйте открыть обзор снова.';
      return;
    }
    if (!dialog.open || controller.signal.aborted) return;
    const renderer = window.Naval3D;

    if (!renderer?.available || !ctx) {
      status.textContent = '3D-обзор недоступен в этом браузере. Закройте окно, чтобы вернуться к полю.';
      return;
    }

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animation;
    let previous = -Infinity;
    let lastStillFrame;
    let loadingSoftware = false;
    const firstFrame = performance.now();

    function draw(now) {
      if (!dialog.open) return;
      if (now - previous < (renderer.backend === 'WebGL' ? 42 : 125)) {
        animation = requestAnimationFrame(draw);
        return;
      }
      previous = now;

      let W = game.size;
      let H = game.height;
      let ships;
      if (selector.value === 'all') {
        const afloat = game.myShips.filter(ship => ship.cells.length &&
          (game.phase === 'setup' || ship.cells.some(([r, c]) => game.myGrid[r]?.[c] !== 4)));
        ships = afloat.map(ship => position(ship, ship.id));
        status.textContent = ships.length ? '' : 'На поле нет кораблей на плаву.';
      } else {
        const n = modelFor(selector.value);
        const model = fleet.get(n);
        W = Math.max(4, model.width + 2);
        H = Math.max(4, model.height + 2);
        ships = [{ n, id: 0, x: (W - model.width) / 2, y: (H - model.height) / 2, r: 0 }];
        status.textContent = '';
      }
      const width = Math.max(280, Math.min(1000, Math.round(canvas.clientWidth)));
      const height = Math.max(240, Math.round(width * 0.55));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const software = renderer.backend !== "WebGL" && ships.length > 8;
      const frameKey = reducedMotion ? JSON.stringify([width,height,tilt.value,camera,ships]) : null;
      if (frameKey && frameKey === lastStillFrame && !loadingSoftware) {
        animation = requestAnimationFrame(draw);
        return;
      }
      lastStillFrame = frameKey;
      try {
        const ratio = width / Math.max(1, canvas.clientWidth);
        const options = {
          width,height,W,H,ships,fleet,angle:Number(tilt.value),yaw:camera.yaw,zoom:camera.zoom,
          panX:camera.panX*ratio,panY:camera.panY*ratio,grid:false,
          animated:!reducedMotion,time:reducedMotion?0:(now-firstFrame)/1000
        };
        if (software) loadingSoftware = paintSoftwareOverview(renderer,ctx,options);
        else {
          ctx.drawImage(renderer.render(options),0,0);
          loadingSoftware = false;
        }
      } catch (error) {
        console.error(error);
        status.textContent = 'Не удалось отобразить 3D. Игровое поле доступно после закрытия окна.';
        return;
      }
      animation = requestAnimationFrame(draw);
    }

    dialog.addEventListener('close', () => cancelAnimationFrame(animation), { once: true });
    animation = requestAnimationFrame(draw);
  };
})();
