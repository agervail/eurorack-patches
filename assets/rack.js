/* Rendu du rack modulaire : panneaux des modules réels, réglages des
 * potentiomètres et câblage des entrées/sorties par câbles SVG.
 * Utilisé en édition (new.html) et en lecture seule (patch.html).
 */
(function (global) {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function knobAngle(value) {
    return -135 + (clamp(value, 0, 100) / 100) * 270;
  }

  function create(container, options) {
    const opts = Object.assign({ readonly: false, onChange: function () {} }, options || {});
    const modules = global.EURORACK_MODULES;
    const colors = global.EURORACK_CABLE_COLORS;

    const state = { modules: [], connections: [] };
    let pending = null; // { module, jack, direction }
    let mouse = null;
    let instanceCounter = 0;
    let connectionCounter = 0;

    container.classList.add('rack');
    container.classList.toggle('rack-readonly', opts.readonly);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.classList.add('rack-cables');
    const modulesLayer = document.createElement('div');
    modulesLayer.className = 'rack-modules';
    container.appendChild(modulesLayer);
    container.appendChild(svg);

    function emitChange() {
      opts.onChange(getPatch());
    }

    function moduleDefinition(instance) {
      return modules[instance.moduleId];
    }

    function instanceLabel(instance) {
      const sameType = state.modules.filter((m) => m.moduleId === instance.moduleId);
      const index = sameType.indexOf(instance) + 1;
      const def = moduleDefinition(instance);
      return sameType.length > 1 ? def.name + ' ' + index : def.name;
    }

    function defaultControls(def) {
      const values = {};
      def.controls.forEach((control) => {
        if (control.type === 'momentary') return;
        values[control.id] = control.default !== undefined ? control.default : control.type === 'knob' ? 50 : 0;
      });
      return values;
    }

    function findInstance(instanceId) {
      return state.modules.find((m) => m.instanceId === instanceId);
    }

    function jackElement(moduleId, jackId, direction) {
      return modulesLayer.querySelector(
        '.jack[data-module="' + moduleId + '"][data-jack="' + jackId + '"][data-direction="' + direction + '"]'
      );
    }

    /* ---------- Câbles ---------- */

    function jackCenter(el) {
      const rect = el.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      return {
        x: rect.left - containerRect.left + rect.width / 2 + container.scrollLeft,
        y: rect.top - containerRect.top + rect.height / 2 + container.scrollTop,
      };
    }

    function cablePath(x1, y1, x2, y2) {
      const droop = 50 + Math.abs(x2 - x1) * 0.12 + Math.abs(y2 - y1) * 0.08;
      return 'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + (y1 + droop) + ', ' + x2 + ' ' + (y2 + droop) + ', ' + x2 + ' ' + y2;
    }

    function drawCables() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      svg.setAttribute('width', Math.max(container.scrollWidth, container.clientWidth));
      svg.setAttribute('height', Math.max(container.scrollHeight, container.clientHeight));

      state.connections.forEach((connection) => {
        const fromEl = jackElement(connection.from.module, connection.from.jack, 'out');
        const toEl = jackElement(connection.to.module, connection.to.jack, 'in');
        if (!fromEl || !toEl) return;
        const a = jackCenter(fromEl);
        const b = jackCenter(toEl);
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', cablePath(a.x, a.y, b.x, b.y));
        path.setAttribute('stroke', connection.color);
        path.setAttribute('class', 'cable');
        path.dataset.connection = connection.id;
        if (!opts.readonly) {
          const title = document.createElementNS(SVG_NS, 'title');
          title.textContent = 'Cliquer pour débrancher';
          path.appendChild(title);
        }
        svg.appendChild(path);
      });

      if (pending && mouse) {
        const el = jackElement(pending.module, pending.jack, pending.direction);
        if (el) {
          const a = jackCenter(el);
          const path = document.createElementNS(SVG_NS, 'path');
          const x2 = pending.direction === 'out' ? mouse.x : a.x;
          const y2 = pending.direction === 'out' ? mouse.y : a.y;
          const x1 = pending.direction === 'out' ? a.x : mouse.x;
          const y1 = pending.direction === 'out' ? a.y : mouse.y;
          path.setAttribute('d', cablePath(x1, y1, x2, y2));
          path.setAttribute('stroke', '#888');
          path.setAttribute('stroke-dasharray', '6 4');
          path.setAttribute('class', 'cable cable-pending');
          svg.appendChild(path);
        }
      }
    }

    function nextColor() {
      return colors[state.connections.length % colors.length];
    }

    function addConnection(from, to) {
      const exists = state.connections.some(
        (c) =>
          c.from.module === from.module &&
          c.from.jack === from.jack &&
          c.to.module === to.module &&
          c.to.jack === to.jack
      );
      if (exists) return;
      connectionCounter += 1;
      state.connections.push({
        id: 'c' + connectionCounter,
        from: from,
        to: to,
        color: nextColor(),
      });
      drawCables();
      emitChange();
    }

    function removeConnection(connectionId) {
      state.connections = state.connections.filter((c) => c.id !== connectionId);
      drawCables();
      emitChange();
    }

    function handleJackClick(event) {
      const jack = event.currentTarget;
      if (opts.readonly) return;
      const ref = { module: jack.dataset.module, jack: jack.dataset.jack };
      const direction = jack.dataset.direction;

      if (!pending) {
        pending = Object.assign({ direction: direction }, ref);
        jack.classList.add('jack-selected');
        return;
      }
      if (pending.module === ref.module && pending.jack === ref.jack) {
        cancelPending();
        return;
      }
      if (pending.direction === direction) {
        cancelPending();
        pending = Object.assign({ direction: direction }, ref);
        jack.classList.add('jack-selected');
        return;
      }
      const from = pending.direction === 'out' ? pending : ref;
      const to = pending.direction === 'out' ? ref : pending;
      cancelPending();
      addConnection({ module: from.module, jack: from.jack }, { module: to.module, jack: to.jack });
    }

    function cancelPending() {
      if (pending) {
        const el = jackElement(pending.module, pending.jack, pending.direction);
        if (el) el.classList.remove('jack-selected');
      }
      pending = null;
      mouse = null;
      drawCables();
    }

    /* ---------- Contrôles ---------- */

    function buildKnob(instance, control) {
      const wrapper = document.createElement('div');
      wrapper.className = 'control control-knob';

      const dial = document.createElement('div');
      dial.className = 'knob-dial';
      const indicator = document.createElement('div');
      indicator.className = 'knob-indicator';
      dial.appendChild(indicator);

      const label = document.createElement('div');
      label.className = 'control-label';
      label.textContent = control.label;

      const value = document.createElement('div');
      value.className = 'knob-value';

      function current() {
        return instance.controls[control.id];
      }

      function refresh() {
        dial.style.transform = 'rotate(' + knobAngle(current()) + 'deg)';
        value.textContent = current() + '%';
        dial.title = control.label + ' : ' + current() + '%';
      }

      if (!opts.readonly) {
        dial.classList.add('knob-editable');
        dial.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          dial.setPointerCapture(event.pointerId);
          const startY = event.clientY;
          const startValue = current();
          function onMove(moveEvent) {
            const next = clamp(Math.round(startValue + (startY - moveEvent.clientY) * 0.6), 0, 100);
            instance.controls[control.id] = next;
            refresh();
          }
          function onUp() {
            dial.removeEventListener('pointermove', onMove);
            dial.removeEventListener('pointerup', onUp);
            emitChange();
          }
          dial.addEventListener('pointermove', onMove);
          dial.addEventListener('pointerup', onUp);
        });
        dial.addEventListener('dblclick', () => {
          instance.controls[control.id] = control.default !== undefined ? control.default : 50;
          refresh();
          emitChange();
        });
      }

      wrapper.appendChild(dial);
      wrapper.appendChild(label);
      wrapper.appendChild(value);
      refresh();
      return wrapper;
    }

    function buildToggle(instance, control) {
      const wrapper = document.createElement('div');
      wrapper.className = 'control control-toggle';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'toggle-button';
      const label = document.createElement('div');
      label.className = 'control-label';
      label.textContent = control.label;

      function refresh() {
        const on = Boolean(instance.controls[control.id]);
        button.classList.toggle('toggle-on', on);
        button.textContent = on ? 'ON' : 'OFF';
        button.setAttribute('aria-pressed', String(on));
      }

      if (!opts.readonly) {
        button.addEventListener('click', () => {
          instance.controls[control.id] = !instance.controls[control.id];
          refresh();
          emitChange();
        });
      } else {
        button.disabled = true;
      }
      wrapper.appendChild(button);
      wrapper.appendChild(label);
      refresh();
      return wrapper;
    }

    function buildSelect(instance, control) {
      const wrapper = document.createElement('div');
      wrapper.className = 'control control-select';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'select-button';
      const label = document.createElement('div');
      label.className = 'control-label';
      label.textContent = control.label;

      function refresh() {
        button.textContent = control.options[instance.controls[control.id] || 0];
      }

      if (!opts.readonly) {
        button.addEventListener('click', () => {
          const current = instance.controls[control.id] || 0;
          instance.controls[control.id] = (current + 1) % control.options.length;
          refresh();
          emitChange();
        });
      } else {
        button.disabled = true;
      }
      wrapper.appendChild(button);
      wrapper.appendChild(label);
      refresh();
      return wrapper;
    }

    function buildMomentary(control) {
      const wrapper = document.createElement('div');
      wrapper.className = 'control control-momentary';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'momentary-button';
      button.textContent = control.label;
      button.disabled = true;
      button.title = 'Bouton poussoir sur le module réel (non mémorisé dans le patch)';
      wrapper.appendChild(button);
      return wrapper;
    }

    function buildJack(instance, jack, direction) {
      const el = document.createElement('div');
      el.className = 'jack jack-' + direction;
      el.dataset.module = instance.instanceId;
      el.dataset.jack = jack.id;
      el.dataset.direction = direction;
      el.title = instanceLabel(instance) + ' — ' + jack.label;

      const hole = document.createElement('span');
      hole.className = 'jack-hole';
      const label = document.createElement('span');
      label.className = 'jack-label';
      label.textContent = jack.label;
      el.appendChild(hole);
      el.appendChild(label);

      if (!opts.readonly) {
        el.classList.add('jack-editable');
        el.addEventListener('click', handleJackClick);
      }
      return el;
    }

    /* ---------- Modules ---------- */

    function renderModule(instance) {
      const def = moduleDefinition(instance);
      const panel = document.createElement('section');
      panel.className = 'module module-' + def.id;
      panel.dataset.instance = instance.instanceId;
      panel.style.setProperty('--hp', def.hp);

      const header = document.createElement('header');
      header.className = 'module-header';
      const title = document.createElement('h3');
      title.textContent = instanceLabel(instance);
      const meta = document.createElement('span');
      meta.className = 'module-meta';
      meta.textContent = def.brand + ' · ' + def.hp + ' HP';
      header.appendChild(title);
      header.appendChild(meta);

      if (!opts.readonly) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'module-remove';
        remove.title = 'Retirer ce module du patch';
        remove.textContent = '×';
        remove.addEventListener('click', () => removeModule(instance.instanceId));
        header.appendChild(remove);
      }

      const controls = document.createElement('div');
      controls.className = 'module-controls';
      def.controls.forEach((control) => {
        let el;
        if (control.type === 'knob') el = buildKnob(instance, control);
        else if (control.type === 'toggle') el = buildToggle(instance, control);
        else if (control.type === 'select') el = buildSelect(instance, control);
        else el = buildMomentary(control);
        controls.appendChild(el);
      });

      const io = document.createElement('div');
      io.className = 'module-io';
      const inputs = document.createElement('div');
      inputs.className = 'jacks jacks-inputs';
      const outputs = document.createElement('div');
      outputs.className = 'jacks jacks-outputs';
      def.inputs.forEach((jack) => inputs.appendChild(buildJack(instance, jack, 'in')));
      def.outputs.forEach((jack) => outputs.appendChild(buildJack(instance, jack, 'out')));
      io.appendChild(inputs);
      io.appendChild(outputs);

      panel.appendChild(header);
      panel.appendChild(controls);
      panel.appendChild(io);
      return panel;
    }

    function renderModules() {
      modulesLayer.innerHTML = '';
      state.modules.forEach((instance) => modulesLayer.appendChild(renderModule(instance)));
      drawCables();
    }

    function addModule(moduleId) {
      const def = modules[moduleId];
      if (!def) throw new Error('Module inconnu : ' + moduleId);
      instanceCounter += 1;
      const instance = {
        instanceId: 'm' + instanceCounter,
        moduleId: moduleId,
        controls: defaultControls(def),
      };
      state.modules.push(instance);
      modulesLayer.appendChild(renderModule(instance));
      drawCables();
      emitChange();
      return instance.instanceId;
    }

    function removeModule(instanceId) {
      state.modules = state.modules.filter((m) => m.instanceId !== instanceId);
      state.connections = state.connections.filter(
        (c) => c.from.module !== instanceId && c.to.module !== instanceId
      );
      cancelPending();
      renderModules();
      emitChange();
    }

    /* ---------- État ---------- */

    function getPatch() {
      return {
        modules: state.modules.map((m) => ({
          instanceId: m.instanceId,
          moduleId: m.moduleId,
          name: moduleDefinition(m).name,
          controls: Object.assign({}, m.controls),
        })),
        connections: state.connections.map((c) => ({
          from: Object.assign({}, c.from),
          to: Object.assign({}, c.to),
          color: c.color,
        })),
      };
    }

    function loadPatch(patch) {
      state.modules = [];
      state.connections = [];
      cancelPending();
      (patch.modules || []).forEach((m) => {
        const def = modules[m.moduleId];
        if (!def) return;
        instanceCounter += 1;
        const instance = {
          instanceId: m.instanceId || 'm' + instanceCounter,
          moduleId: m.moduleId,
          controls: Object.assign(defaultControls(def), m.controls || {}),
        };
        state.modules.push(instance);
      });
      (patch.connections || []).forEach((c) => {
        const fromOut = state.modules.some((m) => m.instanceId === c.from.module);
        const toIn = state.modules.some((m) => m.instanceId === c.to.module);
        if (!fromOut || !toIn) return;
        connectionCounter += 1;
        state.connections.push({
          id: 'c' + connectionCounter,
          from: { module: c.from.module, jack: c.from.jack },
          to: { module: c.to.module, jack: c.to.jack },
          color: c.color || nextColor(),
        });
      });
      renderModules();
    }

    /* ---------- Événements globaux ---------- */

    svg.addEventListener('click', (event) => {
      const path = event.target.closest ? event.target.closest('path.cable') : null;
      if (path && !opts.readonly && path.dataset.connection) {
        removeConnection(path.dataset.connection);
      }
    });

    container.addEventListener('pointermove', (event) => {
      if (!pending) return;
      const rect = container.getBoundingClientRect();
      mouse = {
        x: event.clientX - rect.left + container.scrollLeft,
        y: event.clientY - rect.top + container.scrollTop,
      };
      drawCables();
    });

    container.addEventListener('scroll', drawCables);
    global.addEventListener('resize', drawCables);
    global.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') cancelPending();
    });

    return {
      addModule: addModule,
      removeModule: removeModule,
      getPatch: getPatch,
      loadPatch: loadPatch,
      drawCables: drawCables,
      cancelPending: cancelPending,
      isReadonly: opts.readonly,
    };
  }

  global.EurorackRack = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
