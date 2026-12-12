'use strict';

window.createSpecialBoar = function createSpecialBoar(onLoad) {
  const meshes = window.specialBoarMesh;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  let gl;
  try {
    gl = canvas.getContext('webgl', { alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  if (!gl || !meshes) return null;

  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const identityNormal = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const vertex = 'attribute vec3 p,n,color; attribute vec4 joints,weights;' +
    'uniform mat4 model,chest,head; uniform mat3 normalModel;' +
    'uniform float rigged,facing,roll,lift; uniform vec3 tint; varying vec3 tone;' +
    'void main(){float c=cos(facing),s=sin(facing),u=cos(roll),v=sin(roll);' +
    'vec4 position=vec4(p,1.0); vec3 normal=n;' +
    'if(rigged>.5){float w=dot(joints,weights); mat4 skin=(1.0-w)*chest+w*head; position=skin*position; normal=mat3(skin)*n;}' +
    'vec3 m=(model*position).xyz; normal=normalModel*normal;' +
    'vec3 q=vec3(c*m.x+s*m.z,m.y+lift,c*m.z-s*m.x); q.xy=mat2(u,v,-v,u)*q.xy;' +
    'normal=normalize(vec3(c*normal.x+s*normal.z,normal.y,c*normal.z-s*normal.x));' +
    'float light=max(0.0,dot(normal,normalize(vec3(-.5,.85,.45))));' +
    'tone=pow(max(vec3(0.0),color*tint*(0.59+0.55*light)),vec3(0.4545));' +
    'gl_Position=vec4(q.x*.88,(q.y*.64-q.z*.76)*.88-.20,-.48*(q.y*.76+q.z*.64),1.0);}';
  const fragment = 'precision mediump float; varying vec3 tone; void main(){gl_FragColor=vec4(tone,1.0);}';

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
  }

  const vs = compile(gl.VERTEX_SHADER, vertex);
  const fs = compile(gl.FRAGMENT_SHADER, fragment);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  const attrib = Object.fromEntries(['p', 'n', 'color', 'joints', 'weights'].map(name => [name, gl.getAttribLocation(program, name)]));
  const uniform = Object.fromEntries(['facing', 'roll', 'lift', 'model', 'normalModel', 'rigged', 'chest', 'head', 'tint']
    .map(name => [name, gl.getUniformLocation(program, name)]));

  function upload(encoded) {
    const data = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    const source = new DataView(data.buffer);
    const count = data.length / 15;
    const values = new Float32Array(count * 9);
    for (let at = 0; at < count; at++) {
      for (let i = 0; i < 6; i++) values[at * 9 + i] = source.getInt16(at * 15 + i * 2, true) / (i < 3 ? 10000 : 32760);
      for (let i = 0; i < 3; i++) values[at * 9 + 6 + i] = data[at * 15 + i + 12] / 255;
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    return { buffer, count };
  }

  const geometry = Object.fromEntries(Object.entries(meshes).map(([name, encoded]) => [name, upload(encoded)]));
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);
  gl.viewport(0, 0, canvas.width, canvas.height);
  let previous;
  let animated;
  let disposed = false;

  function drawStatic(name, facing, lift) {
    const { buffer, count } = geometry[name];
    gl.uniform1f(uniform.facing, facing);
    gl.uniform1f(uniform.lift, lift);
    gl.uniform1f(uniform.rigged, 0);
    gl.uniformMatrix4fv(uniform.model, false, identity);
    gl.uniformMatrix3fv(uniform.normalModel, false, identityNormal);
    gl.uniform3f(uniform.tint, 1, 1, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    ['p', 'n', 'color'].forEach((name, i) => {
      gl.enableVertexAttribArray(attrib[name]);
      gl.vertexAttribPointer(attrib[name], 3, gl.FLOAT, false, 36, i * 12);
    });
    gl.disableVertexAttribArray(attrib.joints);
    gl.disableVertexAttribArray(attrib.weights);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  const renderer = {
    clip: null,
    draw(carrier, time, reducedMotion) {
      const key = carrier + ':' + Boolean(animated) + ':' + Math.floor(time / 90);
      if (key === previous) return canvas;
      previous = key;
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uniform.roll, reducedMotion ? 0 : Math.sin(time / 1050) * .045);
      drawStatic(carrier, carrier === 'barrel' ? .25 : 0, 0);
      const lift = (carrier === 'barrel' ? .54 : .171) + (reducedMotion ? 0 : Math.sin(time / 720) * .017);
      if (animated) {
        gl.uniform1f(uniform.facing, -.48);
        gl.uniform1f(uniform.lift, lift);
        renderer.clip = animated.draw(time, reducedMotion);
      } else drawStatic('boar', -.48, lift);
      return canvas;
    },
    destroy() {
      disposed = true;
      animated?.destroy();
      for (const mesh of Object.values(geometry)) gl.deleteBuffer(mesh.buffer);
      gl.deleteProgram(program);
    }
  };

  window.loadSpecialBoarAnimation?.(gl, { attrib, uniform }).then(animation => {
    if (disposed) {
      animation.destroy();
      return;
    }
    animated = animation;
    previous = null;
    onLoad?.();
  }).catch(() => {});
  return renderer;
};
