/* Mode de calibration visuelle des photos de modules.
 * Permet de déplacer les potentiomètres et jacks superposés sur la photo,
 * puis d'exporter leurs coordonnées au format de assets/photo-layout.js.
 */
(function () {
  const common = window.EurorackCommon;
  const MODULES = window.EURORACK_MODULES;
  common.renderHeader('calibrate');

  const stage = document.getElementById('calibrate-stage');
  const moduleSelect = document.getElementById('module-select');
  const listContainer = document.getElementById('calibrate-list');
  const exportSection = document.getElementById('calibrate-export');
  const exportText = document.getElementById('calibrate-export-text');
  const resetButton = document.getElementById('reset-button');
  const exportButton = document.getElementById('export-button');

  let currentModuleId = null;
  let currentDef = null;
  let selectedItem = null; // { kind: 'controls'|'inputs'|'outputs', id }
  let positions = {}; // { controls: { id: [x, y, size?, type?] }, inputs: {...}, outputs: {...} }
  let overlayElements = {}; // { 'controls:freq': element, ... }

  const KIND_LABELS = { controls: 'Contrôle', inputs: 'Entrée', outputs: 'Sortie' };

  function clonePositions(def) {
    const result = { controls: {}, inputs: {}, outputs: {} };
    ['controls', 'inputs', 'outputs'].forEach((kind) => {
      def[kind].forEach((item) => {
        const entry = [item.x, item.y];
        if (item.size !== undefined) entry.push(item.size);
        if (item.overlayType !== undefined) entry.push(item.overlayType);
        result[kind][item.id] = entry;
      });
    });
    return result;
  }

  function itemLabel(def, kind, item) {
    if (kind === 'controls') return item.label + ' (' + item.type + ')';
    return item.label;
  }

  function overlaySize(def, kind, item) {
    const defaults = def.overlayDefaults || { knob: 14, jack: 10, button: 10, slider: 7 };
    if (item.size !== undefined) return item.size;
    if (kind !== 'controls') return defaults.jack;
    const type = item.overlayType || item.type;
    if (type === 'slider') return defaults.slider;
    if (type === 'knob') return defaults.knob;
    return defaults.button;
  }

  function overlayKind(def, kind, item) {
    if (kind !== 'controls') return 'jack';
    const type = item.overlayType || item.type;
    if (type === 'slider') return 'slider';
    if (type === 'knob') return 'knob';
    return 'button';
  }

  /* ---------- Rendu de la scène ---------- */

  function renderStage() {
    stage.innerHTML = '';
    overlayElements = {};
    if (!currentDef) return;

    const photo = document.createElement('div');
    photo.className = 'module-photo calibrate-photo';
    photo.style.setProperty('--photo-ratio', currentDef.photoRatio);
    photo.style.setProperty('--hp', '40');

    const image = document.createElement('img');
    image.src = currentDef.photo;
    image.alt = 'Façade de ' + currentDef.brand + ' ' + currentDef.name;
    image.draggable = false;
    photo.appendChild(image);

    ['controls', 'inputs', 'outputs'].forEach((kind) => {
      currentDef[kind].forEach((item) => {
        const pos = positions[kind][item.id];
        const el = document.createElement('div');
        const oKind = overlayKind(currentDef, kind, item);
        el.className = 'calibrate-overlay calibrate-overlay-' + oKind +
          (kind === 'inputs' ? ' calibrate-overlay-in' : '') +
          (kind === 'outputs' ? ' calibrate-overlay-out' : '');
        el.dataset.kind = kind;
        el.dataset.id = item.id;
        el.style.left = pos[0] + '%';
        el.style.top = pos[1] + '%';
        const size = pos[2] !== undefined ? pos[2] : overlaySize(currentDef, kind, item);
        el.style.setProperty('--overlay-size', size + 'cqw');
        if (oKind === 'slider') {
          el.style.setProperty('--overlay-height', size * 4 + 'cqw');
        }

        const label = document.createElement('span');
        label.className = 'calibrate-overlay-label';
        label.textContent = item.id;
        el.appendChild(label);

        const key = kind + ':' + item.id;
        overlayElements[key] = el;
        attachDrag(el, kind, item);
        photo.appendChild(el);
      });
    });

    stage.appendChild(photo);
  }

  function renderList() {
    listContainer.innerHTML = '';
    if (!currentDef) return;
    ['controls', 'inputs', 'outputs'].forEach((kind) => {
      const group = document.createElement('div');
      group.className = 'calibrate-group';
      const heading = document.createElement('h3');
      heading.textContent = KIND_LABELS[kind] + 's';
      group.appendChild(heading);
      currentDef[kind].forEach((item) => {
        const pos = positions[kind][item.id];
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'calibrate-item';
        row.dataset.kind = kind;
        row.dataset.id = item.id;
        const size = pos[2] !== undefined ? ' size=' + pos[2] : '';
        const type = pos[3] !== undefined ? ' ' + pos[3] : '';
        row.textContent = item.id + '  [' + pos[0].toFixed(1) + ', ' + pos[1].toFixed(1) + ']' + size + type;
        row.addEventListener('click', () => selectItem(kind, item.id));
        group.appendChild(row);
      });
      listContainer.appendChild(group);
    });
    highlightSelected();
  }

  function highlightSelected() {
    listContainer.querySelectorAll('.calibrate-item').forEach((el) => {
      el.classList.toggle('calibrate-item-selected',
        selectedItem && el.dataset.kind === selectedItem.kind && el.dataset.id === selectedItem.id);
    });
    Object.entries(overlayElements).forEach(([key, el]) => {
      el.classList.toggle('calibrate-overlay-selected',
        selectedItem && key === selectedItem.kind + ':' + selectedItem.id);
    });
  }

  function selectItem(kind, id) {
    selectedItem = { kind: kind, id: id };
    highlightSelected();
    const el = overlayElements[kind + ':' + id];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function updateItemPosition(kind, id, x, y) {
    const pos = positions[kind][id];
    pos[0] = Math.round(Math.min(100, Math.max(0, x)) * 10) / 10;
    pos[1] = Math.round(Math.min(100, Math.max(0, y)) * 10) / 10;
    const el = overlayElements[kind + ':' + id];
    if (el) {
      el.style.left = pos[0] + '%';
      el.style.top = pos[1] + '%';
    }
    updateListRow(kind, id);
  }

  function updateListRow(kind, id) {
    const pos = positions[kind][id];
    const row = listContainer.querySelector('.calibrate-item[data-kind="' + kind + '"][data-id="' + id + '"]');
    if (!row) return;
    const size = pos[2] !== undefined ? ' size=' + pos[2] : '';
    const type = pos[3] !== undefined ? ' ' + pos[3] : '';
    row.textContent = id + '  [' + pos[0].toFixed(1) + ', ' + pos[1].toFixed(1) + ']' + size + type;
  }

  /* ---------- Glisser-déposer ---------- */

  function attachDrag(el, kind, item) {
    el.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      selectItem(kind, item.id);
      el.setPointerCapture(event.pointerId);
      el.classList.add('calibrate-overlay-dragging');

      const photo = el.closest('.calibrate-photo');
      const photoRect = photo.getBoundingClientRect();

      function onMove(moveEvent) {
        const x = ((moveEvent.clientX - photoRect.left) / photoRect.width) * 100;
        const y = ((moveEvent.clientY - photoRect.top) / photoRect.height) * 100;
        updateItemPosition(kind, item.id, x, y);
      }
      function onUp() {
        el.classList.remove('calibrate-overlay-dragging');
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
      }
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
    });

    el.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 5 : 0.5;
      const pos = positions[kind][item.id];
      let dx = 0;
      let dy = 0;
      if (event.key === 'ArrowLeft') dx = -step;
      else if (event.key === 'ArrowRight') dx = step;
      else if (event.key === 'ArrowUp') dy = -step;
      else if (event.key === 'ArrowDown') dy = step;
      else return;
      event.preventDefault();
      updateItemPosition(kind, item.id, pos[0] + dx, pos[1] + dy);
    });
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', item.label + ' — glisser pour déplacer, flèches pour ajuster');
  }

  /* ---------- Chargement d'un module ---------- */

  function loadModule(moduleId) {
    currentModuleId = moduleId;
    currentDef = MODULES[moduleId];
    positions = clonePositions(currentDef);
    selectedItem = null;
    exportSection.hidden = true;
    renderStage();
    renderList();
  }

  /* ---------- Export ---------- */

  function formatNumber(value) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }

  function buildExport() {
    const lines = [];
    lines.push('    ' + currentModuleId + ': {');
    lines.push('      ratio: ' + currentDef.photoRatio + ',');
    const defaults = currentDef.overlayDefaults || {};
    lines.push('      defaults: { knob: ' + (defaults.knob || 14) + ', jack: ' + (defaults.jack || 10) +
      ', button: ' + (defaults.button || 10) + ', slider: ' + (defaults.slider || 7) + ' },');
    ['controls', 'inputs', 'outputs'].forEach((kind) => {
      lines.push('      ' + kind + ': {');
      currentDef[kind].forEach((item, index) => {
        const pos = positions[kind][item.id];
        const parts = [formatNumber(pos[0]), formatNumber(pos[1])];
        if (pos[2] !== undefined) parts.push(String(pos[2]));
        if (pos[3] !== undefined) parts.push("'" + pos[3] + "'");
        const comma = index < currentDef[kind].length - 1 ? ',' : '';
        lines.push('        ' + item.id + ': [' + parts.join(', ') + ']' + comma);
      });
      const isLast = kind === 'outputs';
      lines.push('      }' + (isLast ? '' : ','));
    });
    lines.push('    },');
    return lines.join('\n');
  }

  /* ---------- Événements ---------- */

  Object.values(MODULES)
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((def) => {
      const option = document.createElement('option');
      option.value = def.id;
      option.textContent = def.brand + ' ' + def.name;
      moduleSelect.appendChild(option);
    });

  moduleSelect.addEventListener('change', () => loadModule(moduleSelect.value));

  resetButton.addEventListener('click', () => {
    if (currentModuleId) loadModule(currentModuleId);
  });

  exportButton.addEventListener('click', () => {
    if (!currentDef) return;
    exportText.value = buildExport();
    exportSection.hidden = false;
    exportSection.scrollIntoView({ behavior: 'smooth' });
  });

  document.addEventListener('keydown', (event) => {
    if (!selectedItem || event.target.closest('textarea, input, select')) return;
    const step = event.shiftKey ? 5 : 0.5;
    const pos = positions[selectedItem.kind][selectedItem.id];
    let dx = 0;
    let dy = 0;
    if (event.key === 'ArrowLeft') dx = -step;
    else if (event.key === 'ArrowRight') dx = step;
    else if (event.key === 'ArrowUp') dy = -step;
    else if (event.key === 'ArrowDown') dy = step;
    else return;
    event.preventDefault();
    updateItemPosition(selectedItem.kind, selectedItem.id, pos[0] + dx, pos[1] + dy);
  });

  if (moduleSelect.options.length > 0) {
    moduleSelect.value = 'brains';
    loadModule('brains');
  }
})();
