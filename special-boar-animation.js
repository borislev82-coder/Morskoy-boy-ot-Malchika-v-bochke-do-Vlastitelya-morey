'use strict';

(() => {
  const ASSET = './assets/special/morskoy-khryak.glb';
  const CLIPS = ['LookThroughSpyglass', 'ScanHorizon', 'ReadMap'];
  const widths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const defaults = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
  const unit = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  let model;

  async function source() {
    if (!model) model = fetch(ASSET).then(async response => {
      if (!response.ok) throw new Error('3D model unavailable');
      const bytes = await response.arrayBuffer();
      const header = new DataView(bytes);
      if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
          header.getUint32(16, true) !== 0x4e4f534a) throw new Error('Invalid 3D model');
      const jsonBytes = header.getUint32(12, true);
      const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonBytes)));
      const bin = 20 + jsonBytes;
      if (header.getUint32(bin + 4, true) !== 0x004e4942) throw new Error('Missing model geometry');
      return { doc, data: new Uint8Array(bytes, bin + 8, header.getUint32(bin, true)) };
    }).catch(error => { model = null; throw error; });
    return model;
  }

  function product(a, b) {
    const m = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      for (let row = 0; row < 4; row++) {
        for (let k = 0; k < 4; k++) m[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
      }
    }
    return m;
  }

  function transform(node) {
    if (node.matrix) return node.matrix;
    const [x, y, z, w] = node.rotation ?? defaults.rotation;
    const [sx, sy, sz] = node.scale ?? defaults.scale;
    const [tx, ty, tz] = node.translation ?? defaults.translation;
    return new Float32Array([
      (1 - 2 * (y*y + z*z)) * sx, 2 * (x*y + z*w) * sx, 2 * (x*z - y*w) * sx, 0,
      2 * (x*y - z*w) * sy, (1 - 2 * (x*x + z*z)) * sy, 2 * (y*z + x*w) * sy, 0,
      2 * (x*z + y*w) * sz, 2 * (y*z - x*w) * sz, (1 - 2 * (x*x + y*y)) * sz, 0,
      tx, ty, tz, 1
    ]);
  }

  function normalMatrix(matrix) {
    const x = matrix.subarray(0, 3);
    const y = matrix.subarray(4, 7);
    const z = matrix.subarray(8, 11);
    const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
    const m = [...cross(y,z), ...cross(z,x), ...cross(x,y)];
    const determinant = x[0]*m[0] + x[1]*m[1] + x[2]*m[2];
    return new Float32Array(Math.abs(determinant) > 1e-9 ? m.map(value => value / determinant) : [1,0,0,0,1,0,0,0,1]);
  }

  function sample(times, samples, components, t, quaternion) {
    let low = 0;
    let high = times.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (times[mid] <= t) low = mid;
      else high = mid;
    }
    if (t <= times[0]) high = 0;
    if (t >= times.at(-1)) low = high = times.length - 1;
    const amount = low === high ? 0 : (t - times[low]) / (times[high] - times[low]);
    const from = samples.subarray(low * components, (low + 1) * components);
    const to = samples.subarray(high * components, (high + 1) * components);
    const sign = quaternion && from.reduce((dot, value, k) => dot + value * to[k], 0) < 0 ? -1 : 1;
    if (!quaternion) return from.map((value, k) => value + amount * (to[k] - value));
    const dot = Math.min(1, Math.abs(from.reduce((sum, value, k) => sum + value * to[k], 0)));
    const angle = Math.acos(dot);
    const denom = Math.sin(angle);
    const a = denom < .001 ? 1 - amount : Math.sin((1 - amount) * angle) / denom;
    const b = denom < .001 ? amount : Math.sin(amount * angle) / denom;
    const result = from.map((value, k) => a * value + b * sign * to[k]);
    const norm = Math.hypot(...result);
    return result.map(value => value / norm);
  }

  function extend(bounds, matrix, minimum, maximum) {
    for (const x of [minimum[0], maximum[0]]) {
      for (const y of [minimum[1], maximum[1]]) {
        for (const z of [minimum[2], maximum[2]]) {
          for (let axis = 0; axis < 3; axis++) {
            const value = matrix[axis] * x + matrix[axis + 4] * y + matrix[axis + 8] * z + matrix[axis + 12];
            bounds.min[axis] = Math.min(bounds.min[axis], value);
            bounds.max[axis] = Math.max(bounds.max[axis], value);
          }
        }
      }
    }
  }

  window.loadSpecialBoarAnimation = async function loadSpecialBoarAnimation(gl, inputs) {
    const { doc, data } = await source();
    const views = doc.bufferViews;
    const nodes = doc.nodes;
    const roots = doc.scenes[doc.scene ?? 0].nodes;
    const content = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const buffers = new Map();

    function viewFor(id, target) {
      const key = id + ':' + target;
      if (buffers.has(key)) return buffers.get(key);
      const { byteOffset = 0, byteLength } = views[id];
      const buffer = gl.createBuffer();
      gl.bindBuffer(target, buffer);
      gl.bufferData(target, data.subarray(byteOffset, byteOffset + byteLength), gl.STATIC_DRAW);
      buffers.set(key, buffer);
      return buffer;
    }

    function floats(id) {
      const accessor = doc.accessors[id];
      if (accessor.componentType !== 5126) throw new Error('Invalid animation sampler');
      const view = views[accessor.bufferView];
      const first = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      const width = widths[accessor.type];
      const stride = view.byteStride ?? width * 4;
      return Float32Array.from({ length: accessor.count * width }, (_, i) =>
        content.getFloat32(first + Math.floor(i / width) * stride + i % width * 4, true));
    }

    function attribute(id, location, fallback) {
      if (id === undefined) {
        gl.disableVertexAttribArray(location);
        gl.vertexAttrib4fv(location, fallback);
        return;
      }
      const a = doc.accessors[id];
      gl.bindBuffer(gl.ARRAY_BUFFER, viewFor(a.bufferView, gl.ARRAY_BUFFER));
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, widths[a.type], a.componentType, Boolean(a.normalized),
        views[a.bufferView].byteStride ?? 0, a.byteOffset ?? 0);
    }

    const scans = doc.animations.filter(clip => CLIPS.includes(clip.name)).map(clip => {
      const tracks = clip.channels.map(channel => {
        const sampler = clip.samplers[channel.sampler];
        return { ...channel.target, times: floats(sampler.input), values: floats(sampler.output),
          components: widths[doc.accessors[sampler.output].type] };
      });
      return { name: clip.name, length: Math.max(...tracks.map(track => track.times.at(-1))), tracks };
    });
    const clips = CLIPS.map(name => scans.find(clip => clip.name === name)).filter(Boolean);
    if (!clips.some(clip => clip.name === CLIPS[0])) throw new Error('Spyglass animation missing');
    const duration = clips.reduce((sum, clip) => sum + clip.length, 0);
    const inverse = doc.skins.map(skin => ({
      joints: skin.joints, matrices: floats(skin.inverseBindMatrices)
    }));
    const renderables = nodes.map((node, id) => ({ id, mesh: doc.meshes[node.mesh], skin: node.skin })).filter(node => node.mesh);

    function world(animated) {
      const pose = new Array(nodes.length);
      function visit(id, parent) {
        const node = nodes[id];
        const matrix = product(parent, transform(animated[id] ? { ...node, ...animated[id] } : node));
        pose[id] = matrix;
        for (const child of node.children ?? []) visit(child, matrix);
      }
      for (const id of roots) visit(id, unit);
      return pose;
    }

    const initial = world([]);
    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const { id, mesh } of renderables) {
      if (nodes[id].scale?.every(value => value === 0)) continue;
      for (const primitive of mesh.primitives) {
        const { min, max } = doc.accessors[primitive.attributes.POSITION];
        extend(bounds, initial[id], min, max);
      }
    }
    const [x, y, z] = bounds.min;
    const [maxX,, maxZ] = bounds.max;
    const scale = .76 / Math.max(maxX - x, maxZ - z);
    const chartSpace = transform({ translation: [-scale * (x + maxX) / 2, -scale * y, -scale * (z + maxZ) / 2],
      scale: [scale, scale, scale] });

    return {
      draw(time, reducedMotion) {
        let t = reducedMotion ? clips[0].length * .5 : (time / 1000) % duration;
        let clip = clips[0];
        for (const candidate of clips) {
          clip = candidate;
          if (t < candidate.length) break;
          t -= candidate.length;
        }
        const animated = [];
        for (const { node, path, times, values, components } of clip.tracks) {
          (animated[node] ??= {})[path] = sample(times, values, components, t, path === 'rotation');
        }
        const pose = world(animated);
        const matrices = inverse.map(skin => skin.joints.map((id, k) =>
          product(pose[id], skin.matrices.subarray(k * 16, (k + 1) * 16))));
        const { attrib: a, uniform: u } = inputs;
        for (const { id, mesh, skin } of renderables) {
          if (animated[id]?.scale?.every(value => value < .001)) continue;
          const matrix = skin === undefined ? product(chartSpace, pose[id]) : chartSpace;
          gl.uniformMatrix4fv(u.model, false, matrix);
          gl.uniformMatrix3fv(u.normalModel, false, normalMatrix(matrix));
          gl.uniform1f(u.rigged, skin === undefined ? 0 : 1);
          if (skin !== undefined) {
            gl.uniformMatrix4fv(u.chest, false, matrices[skin][0]);
            gl.uniformMatrix4fv(u.head, false, matrices[skin][1]);
          }
          for (const primitive of mesh.primitives) {
            const { POSITION, NORMAL, COLOR_0, JOINTS_0, WEIGHTS_0 } = primitive.attributes;
            attribute(POSITION, a.p, [0, 0, 0, 1]);
            attribute(NORMAL, a.n, [0, 1, 0, 1]);
            attribute(COLOR_0, a.color, [1, 1, 1, 1]);
            attribute(JOINTS_0, a.joints, [0, 0, 0, 0]);
            attribute(WEIGHTS_0, a.weights, [1, 0, 0, 0]);
            const tint = doc.materials[primitive.material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
            gl.uniform3f(u.tint, tint[0], tint[1], tint[2]);
            if (primitive.indices === undefined) gl.drawArrays(gl.TRIANGLES, 0, doc.accessors[POSITION].count);
            else {
              const idx = doc.accessors[primitive.indices];
              gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, viewFor(idx.bufferView, gl.ELEMENT_ARRAY_BUFFER));
              gl.drawElements(gl.TRIANGLES, idx.count, idx.componentType, idx.byteOffset ?? 0);
            }
          }
        }
        return clip.name;
      },
      destroy() { for (const buffer of buffers.values()) gl.deleteBuffer(buffer); }
    };
  };
})();
