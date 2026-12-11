'use strict';

window.createSpecialBoar = function createSpecialBoar() {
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

  const vertex = 'attribute vec3 p; attribute vec3 n; attribute vec3 color;' +
    'uniform float facing, roll, lift; varying vec3 tone;' +
    'void main(){float c=cos(facing),s=sin(facing),u=cos(roll),v=sin(roll);' +
    'vec3 q=vec3(c*p.x+s*p.z,p.y+lift,c*p.z-s*p.x);' +
    'q.xy=mat2(u,v,-v,u)*q.xy;' +
    'vec3 normal=normalize(vec3(c*n.x+s*n.z,n.y,c*n.z-s*n.x));' +
    'float light=max(0.0,dot(normal,normalize(vec3(-0.5,0.85,0.45))));' +
    'tone=pow(color*(0.60+0.53*light),vec3(0.4545));' +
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
  const attributes = ['p', 'n', 'color'].map(name => gl.getAttribLocation(program, name));
  for (const index of attributes) gl.enableVertexAttribArray(index);
  const uniforms = Object.fromEntries(['facing', 'roll', 'lift'].map(name => [name, gl.getUniformLocation(program, name)]));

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
  let frame = null;

  function draw(name, facing, lift) {
    const { buffer, count } = geometry[name];
    gl.uniform1f(uniforms.facing, facing);
    gl.uniform1f(uniforms.lift, lift);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    attributes.forEach((attribute, i) => gl.vertexAttribPointer(attribute, 3, gl.FLOAT, false, 36, i * 12));
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  return {
    draw(carrier, time) {
      const key = carrier + ':' + Math.floor(time / 90);
      if (key === frame) return canvas;
      frame = key;
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uniforms.roll, Math.sin(time / 1050) * .045);
      draw(carrier, carrier === 'barrel' ? 0.25 : 0, 0);
      draw('boar', -0.48, (carrier === 'barrel' ? .54 : .171) + Math.sin(time / 720) * .017);
      return canvas;
    },
    destroy() {
      for (const mesh of Object.values(geometry)) gl.deleteBuffer(mesh.buffer);
      gl.deleteProgram(program);
    }
  };
};
