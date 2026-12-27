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

  function reorderModules(items, instanceId, targetRow, targetInstanceId, before) {
    const current = items.find((item) => item.instanceId === instanceId);
    const target = items.find((item) => item.instanceId === targetInstanceId);
    const row = targetRow === 1 ? 1 : 0;
    if (!current || current.instanceId === targetInstanceId || (target && target.row !== row)) {
      return items;
    }
    const moved = Object.assign({}, current, { row: row });
    const remaining = items.filter((item) => item.instanceId !== instanceId);
    let index;
    if (target) {
      index = remaining.indexOf(target) + (before ? 0 : 1);
    } else {
      const rowItems = remaining.filter((item) => item.row === row);
      if (rowItems.length) {
        index = remaining.indexOf(rowItems[rowItems.length - 1]) + 1;
      } else {
        const firstOtherRow = remaining.find((item) => item.row !== row);
        index = row === 0 && firstOtherRow ? remaining.indexOf(firstOtherRow) : remaining.length;
      }
    }
    remaining.splice(index, 0, moved);
    return remaining;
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
    let draggedInstanceId = null;
    let editMode = false;

    container.classList.add('rack');
    container.classList.toggle('rack-readonly', opts.readonly);
    container.classList.toggle('rack-clean', !editMode);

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

    function positionOverlay(el, def, item, kind) {
      const defaults = def.overlayDefaults || { knob: 14, jack: 10, button: 10, slider: 7 };
      const size = item.size || defaults[kind] || defaults.knob;
      el.style.left = item.x + '%';
      el.style.top = item.y + '%';
      el.style.setProperty('--overlay-size', size + 'cqw');
      if (kind === 'slider') el.style.setProperty('--overlay-height', size * 4 + 'cqw');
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
        if (!opts.readonly && editMode) {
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

      const value = document.createElement('div');
      value.className = 'overlay-value';

      function current() {
        return instance.controls[control.id];
      }

      function refresh() {
        dial.style.transform = 'rotate(' + knobAngle(current()) + 'deg)';
        value.textContent = current() + '%';
        dial.title = control.label + ' : ' + current() + '%';
        dial.setAttribute('aria-valuenow', String(current()));
        dial.setAttribute('aria-valuetext', current() + '%');
      }

      dial.setAttribute('role', 'slider');
      dial.setAttribute('aria-label', control.label);
      dial.setAttribute('aria-valuemin', '0');
      dial.setAttribute('aria-valuemax', '100');
      if (!opts.readonly) dial.tabIndex = 0;

      if (!opts.readonly) {
        dial.classList.add('knob-editable');
        dial.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          wrapper.classList.add('control-active');
          dial.setPointerCapture(event.pointerId);
          const startY = event.clientY;
          const startValue = current();
          function onMove(moveEvent) {
            const next = clamp(Math.round(startValue + (startY - moveEvent.clientY) * 0.6), 0, 100);
            instance.controls[control.id] = next;
            refresh();
          }
          function onUp() {
            wrapper.classList.remove('control-active');
            dial.removeEventListener('pointermove', onMove);
            dial.removeEventListener('pointerup', onUp);
            dial.removeEventListener('pointercancel', onUp);
            emitChange();
          }
          dial.addEventListener('pointermove', onMove);
          dial.addEventListener('pointerup', onUp);
          dial.addEventListener('pointercancel', onUp);
        });
        dial.addEventListener('dblclick', () => {
          instance.controls[control.id] = control.default !== undefined ? control.default : 50;
          refresh();
          emitChange();
        });
        dial.addEventListener('keydown', (event) => {
          if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const currentValue = current();
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? 100 :
            clamp(currentValue + (event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 1 : -1), 0, 100);
          instance.controls[control.id] = next;
          refresh();
          emitChange();
        });
      }

      wrapper.appendChild(dial);
      wrapper.appendChild(value);
      refresh();
      return wrapper;
    }

    function buildSlider(instance, control) {
      const wrapper = document.createElement('div');
      wrapper.className = 'control control-slider';
      const track = document.createElement('div');
      track.className = 'slider-track';
      const handle = document.createElement('div');
      handle.className = 'slider-handle';
      track.appendChild(handle);
      const value = document.createElement('div');
      value.className = 'overlay-value';

      function current() {
        return instance.controls[control.id];
      }

      function refresh() {
        handle.style.top = 100 - current() + '%';
        value.textContent = current() + '%';
        track.title = control.label + ' : ' + current() + '%';
        track.setAttribute('aria-valuenow', String(current()));
        track.setAttribute('aria-valuetext', current() + '%');
      }

      track.setAttribute('role', 'slider');
      track.setAttribute('aria-label', control.label);
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '100');
      if (!opts.readonly) track.tabIndex = 0;

      if (!opts.readonly) {
        track.classList.add('slider-editable');
        track.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          wrapper.classList.add('control-active');
          track.setPointerCapture(event.pointerId);
          const startY = event.clientY;
          const startValue = current();
          function onMove(moveEvent) {
            instance.controls[control.id] = clamp(Math.round(startValue + (startY - moveEvent.clientY) * 0.6), 0, 100);
            refresh();
          }
          function onUp() {
            wrapper.classList.remove('control-active');
            track.removeEventListener('pointermove', onMove);
            track.removeEventListener('pointerup', onUp);
            track.removeEventListener('pointercancel', onUp);
            emitChange();
          }
          track.addEventListener('pointermove', onMove);
          track.addEventListener('pointerup', onUp);
          track.addEventListener('pointercancel', onUp);
        });
        track.addEventListener('dblclick', () => {
          instance.controls[control.id] = control.default !== undefined ? control.default : 50;
          refresh();
          emitChange();
        });
        track.addEventListener('keydown', (event) => {
          if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const currentValue = current();
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? 100 :
            clamp(currentValue + (event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 1 : -1), 0, 100);
          instance.controls[control.id] = next;
          refresh();
          emitChange();
        });
      }

      wrapper.appendChild(track);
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
      button.setAttribute('aria-label', control.label);

      function refresh() {
        const on = Boolean(instance.controls[control.id]);
        button.classList.toggle('toggle-on', on);
        button.dataset.value = on ? 'ON' : 'OFF';
        button.title = control.label + ' : ' + button.dataset.value;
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
      refresh();
      return wrapper;
    }

    function buildSelect(instance, control) {
      const wrapper = document.createElement('div');
      wrapper.className = 'control control-select';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'select-button';
      button.setAttribute('aria-label', control.label);

      function refresh() {
        button.dataset.value = control.options[instance.controls[control.id] || 0];
        button.title = control.label + ' : ' + button.dataset.value;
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
      refresh();
      return wrapper;
    }

    function buildMomentary(control) {
      const wrapper = document.createElement('div');
      wrapper.className = 'control control-momentary';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'momentary-button';
      button.disabled = true;
      button.setAttribute('aria-label', control.label);
      button.title = control.label + ' — bouton poussoir sur le module réel (non mémorisé dans le patch)';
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
      el.setAttribute('aria-label', el.title);

      const hole = document.createElement('span');
      hole.className = 'jack-hole';
      el.appendChild(hole);

      if (!opts.readonly) {
        el.classList.add('jack-editable');
        el.setAttribute('role', 'button');
        el.tabIndex = 0;
        el.addEventListener('click', handleJackClick);
        el.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          handleJackClick({ currentTarget: el });
        });
      }
      return el;
    }

    /* ---------- Modules ---------- */

    function renderModule(instance) {
      const def = moduleDefinition(instance);
      const panel = document.createElement('section');
      panel.className = 'module module-' + def.id;
      panel.dataset.instance = instance.instanceId;
      panel.dataset.row = instance.row;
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

      if (!opts.readonly && editMode) {
        const drag = document.createElement('button');
        drag.type = 'button';
        drag.className = 'module-drag-handle';
        drag.draggable = true;
        drag.title = 'Glisser pour changer la position du module';
        drag.setAttribute('aria-label', 'Déplacer ' + instanceLabel(instance));
        drag.textContent = '⠿';
        drag.addEventListener('dragstart', (event) => {
          draggedInstanceId = instance.instanceId;
          panel.classList.add('module-dragging');
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', instance.instanceId);
          }
        });
        drag.addEventListener('dragend', () => {
          draggedInstanceId = null;
          panel.classList.remove('module-dragging');
          clearDropIndicators();
        });
        header.insertBefore(drag, title);

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'module-remove';
        remove.title = 'Retirer ce module du patch';
        remove.textContent = '×';
        remove.addEventListener('click', () => removeModule(instance.instanceId));
        header.appendChild(remove);
      }

      const photo = document.createElement('div');
      photo.className = 'module-photo';
      photo.style.setProperty('--photo-ratio', def.photoRatio);
      const image = document.createElement('img');
      image.src = def.photo;
      image.alt = 'Façade de ' + def.brand + ' ' + def.name;
      image.loading = 'lazy';
      image.draggable = false;
      image.addEventListener('load', drawCables);
      photo.appendChild(image);

      const layoutControls = document.createElement('div');
      layoutControls.className = 'module-layout-controls';
      if (!opts.readonly && editMode) {
        const rowItems = state.modules.filter((item) => item.row === instance.row);
        const position = rowItems.indexOf(instance);
        [
          { direction: 'left', label: '←', title: 'Déplacer vers la gauche', disabled: position <= 0 },
          { direction: 'right', label: '→', title: 'Déplacer vers la droite', disabled: position === rowItems.length - 1 },
          { direction: 'up', label: '↑', title: 'Déplacer vers la ligne du haut', disabled: instance.row === 0 },
          { direction: 'down', label: '↓', title: 'Déplacer vers la ligne du bas', disabled: instance.row === 1 },
        ].forEach((action) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = action.label;
          button.title = action.title;
          button.setAttribute('aria-label', action.title + ' : ' + instanceLabel(instance));
          button.disabled = action.disabled;
          button.addEventListener('click', () => moveModuleRelative(instance.instanceId, action.direction));
          layoutControls.appendChild(button);
        });
      }

      def.controls.forEach((control) => {
        const type = control.overlayType || control.type;
        let el;
        if (type === 'knob') el = buildKnob(instance, control);
        else if (type === 'slider') el = buildSlider(instance, control);
        else if (type === 'toggle') el = buildToggle(instance, control);
        else if (type === 'select') el = buildSelect(instance, control);
        else el = buildMomentary(control);
        const kind = type === 'slider' ? 'slider' : type === 'knob' ? 'knob' : 'button';
        positionOverlay(el, def, control, kind);
        photo.appendChild(el);
      });

      def.inputs.forEach((jack) => {
        const el = buildJack(instance, jack, 'in');
        positionOverlay(el, def, jack, 'jack');
        photo.appendChild(el);
      });
      def.outputs.forEach((jack) => {
        const el = buildJack(instance, jack, 'out');
        positionOverlay(el, def, jack, 'jack');
        photo.appendChild(el);
      });

      if (!opts.readonly && editMode) header.appendChild(layoutControls);
      panel.appendChild(header);
      panel.appendChild(photo);
      return panel;
    }

    function clearDropIndicators() {
      modulesLayer.querySelectorAll('.rack-drop-before, .rack-drop-after, .rack-drop-active').forEach((el) => {
        el.classList.remove('rack-drop-before', 'rack-drop-after', 'rack-drop-active');
      });
    }

    function dropTarget(event) {
      const panel = event.target.closest ? event.target.closest('.module') : null;
      if (!panel) return { instanceId: null, before: false };
      const rect = panel.getBoundingClientRect();
      return {
        instanceId: panel.dataset.instance,
        before: event.clientX < rect.left + rect.width / 2,
      };
    }

    function renderModules() {
      modulesLayer.innerHTML = '';
      for (let row = 0; row < 2; row += 1) {
        const rowItems = state.modules.filter((instance) => instance.row === row);
        const rowElement = document.createElement('section');
        rowElement.className = 'rack-row';
        rowElement.dataset.row = row;
        const tag = document.createElement('div');
        tag.className = 'rack-row-tag';
        const hp = rowItems.reduce((total, instance) => total + moduleDefinition(instance).hp, 0);
        tag.textContent = 'LIGNE ' + (row + 1) + ' · ' + hp + ' HP';
        const rowModules = document.createElement('div');
        rowModules.className = 'rack-row-modules';
        rowItems.forEach((instance) => rowModules.appendChild(renderModule(instance)));
        if (!rowItems.length) {
          const empty = document.createElement('div');
          empty.className = 'rack-row-empty';
          empty.textContent = opts.readonly ? 'Ligne vide' : 'Dépose un module ici';
          rowModules.appendChild(empty);
        }
        rowElement.appendChild(tag);
        rowElement.appendChild(rowModules);
        modulesLayer.appendChild(rowElement);

        if (!opts.readonly && editMode) {
          rowElement.addEventListener('dragover', (event) => {
            if (!draggedInstanceId) return;
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
            clearDropIndicators();
            const target = dropTarget(event);
            if (target.instanceId && target.instanceId !== draggedInstanceId) {
              const panel = rowModules.querySelector('[data-instance="' + target.instanceId + '"]');
              if (panel) panel.classList.add(target.before ? 'rack-drop-before' : 'rack-drop-after');
            } else {
              rowElement.classList.add('rack-drop-active');
            }
          });
          rowElement.addEventListener('drop', (event) => {
            event.preventDefault();
            const target = dropTarget(event);
            const instanceId = draggedInstanceId ||
              (event.dataTransfer ? event.dataTransfer.getData('text/plain') : '');
            draggedInstanceId = null;
            clearDropIndicators();
            moveModule(instanceId, row, target.instanceId, target.before);
          });
        }
      }
      drawCables();
    }

    function moveModule(instanceId, targetRow, targetInstanceId, before) {
      if (opts.readonly || !instanceId) return;
      const reordered = reorderModules(state.modules, instanceId, targetRow, targetInstanceId, before);
      if (reordered === state.modules) return;
      state.modules = reordered;
      cancelPending();
      renderModules();
      emitChange();
    }

    function moveModuleRelative(instanceId, direction) {
      const instance = findInstance(instanceId);
      if (!instance) return;
      const rowItems = state.modules.filter((item) => item.row === instance.row);
      const position = rowItems.indexOf(instance);
      if (direction === 'left' || direction === 'right') {
        const target = rowItems[position + (direction === 'left' ? -1 : 1)];
        if (target) moveModule(instanceId, instance.row, target.instanceId, direction === 'left');
        return;
      }
      const targetRow = instance.row + (direction === 'up' ? -1 : 1);
      if (targetRow < 0 || targetRow > 1) return;
      const targetItems = state.modules.filter((item) => item.row === targetRow && item.instanceId !== instanceId);
      const target = targetItems[Math.min(position, targetItems.length)];
      moveModule(instanceId, targetRow, target ? target.instanceId : null, true);
    }

    function addModule(moduleId, row) {
      const def = modules[moduleId];
      if (!def) throw new Error('Module inconnu : ' + moduleId);
      instanceCounter += 1;
      const targetRow = row === 0 || row === 1
        ? row
        : state.modules.filter((item) => item.row === 0).length <= state.modules.filter((item) => item.row === 1).length ? 0 : 1;
      const instance = {
        instanceId: 'm' + instanceCounter,
        moduleId: moduleId,
        row: targetRow,
        controls: defaultControls(def),
      };
      state.modules.push(instance);
      state.modules.sort((a, b) => a.row - b.row);
      renderModules();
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
          row: m.row,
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
      const patchModules = patch.modules || [];
      const middle = Math.ceil(patchModules.length / 2);
      patchModules.forEach((m, index) => {
        const def = modules[m.moduleId];
        if (!def) return;
        instanceCounter += 1;
        const instance = {
          instanceId: m.instanceId || 'm' + instanceCounter,
          moduleId: m.moduleId,
          row: m.row === 0 || m.row === 1 ? m.row : index < middle ? 0 : 1,
          controls: Object.assign(defaultControls(def), m.controls || {}),
        };
        state.modules.push(instance);
      });
      state.modules.sort((a, b) => a.row - b.row);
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

    function setEditMode(value) {
      const next = Boolean(value);
      if (next === editMode) return;
      editMode = next;
      container.classList.toggle('rack-clean', !editMode);
      cancelPending();
      renderModules();
    }

    function isEditMode() {
      return editMode;
    }

    return {
      addModule: addModule,
      removeModule: removeModule,
      moveModule: moveModule,
      moveModuleRelative: moveModuleRelative,
      getPatch: getPatch,
      loadPatch: loadPatch,
      drawCables: drawCables,
      cancelPending: cancelPending,
      isReadonly: opts.readonly,
      setEditMode: setEditMode,
      isEditMode: isEditMode,
    };
  }

  global.EurorackRack = { create: create, reorderModules: reorderModules };
})(typeof window !== 'undefined' ? window : globalThis);
