/* Visualisation d'un patch sauvegardé : rack en lecture seule avec les
 * modules réels, les réglages et les câbles.
 */
(function () {
  const common = window.EurorackCommon;
  const MODULES = window.EURORACK_MODULES;
  common.renderHeader('home');

  const page = document.getElementById('patch-page');

  function instanceLabels(patch) {
    const labels = {};
    const counts = {};
    (patch.modules || []).forEach((m) => {
      counts[m.moduleId] = (counts[m.moduleId] || 0) + 1;
    });
    const seen = {};
    (patch.modules || []).forEach((m) => {
      seen[m.moduleId] = (seen[m.moduleId] || 0) + 1;
      const def = MODULES[m.moduleId];
      const base = m.name || (def ? def.name : m.moduleId);
      labels[m.instanceId] = counts[m.moduleId] > 1 ? base + ' ' + seen[m.moduleId] : base;
    });
    return labels;
  }

  function jackLabel(moduleId, jackId, direction) {
    const def = MODULES[moduleId];
    if (!def) return jackId;
    const jacks = direction === 'out' ? def.outputs : def.inputs;
    const jack = jacks.find((j) => j.id === jackId);
    return jack ? jack.label : jackId;
  }

  function controlLabel(def, controlId) {
    const control = def.controls.find((c) => c.id === controlId);
    return control ? control.label : controlId;
  }

  function controlValue(def, controlId, value) {
    const control = def.controls.find((c) => c.id === controlId);
    if (!control) return String(value);
    if (control.type === 'knob') return value + ' %';
    if (control.type === 'toggle') return value ? 'ON' : 'OFF';
    if (control.type === 'select') return control.options[value] || String(value);
    return String(value);
  }

  function render(patch) {
    const labels = instanceLabels(patch);
    document.title = patch.name + ' — Eurorack Patches';
    page.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'patch-header';
    header.innerHTML =
      '<h1>' + common.escapeHtml(patch.name) + '</h1>' +
      '<div class="muted">par ' + common.escapeHtml(patch.author || 'inconnu') +
      ' · ' + common.escapeHtml(common.formatDate(patch.createdAt)) + '</div>';
    page.appendChild(header);

    if (patch.description) {
      const description = document.createElement('div');
      description.className = 'patch-details';
      description.textContent = patch.description;
      page.appendChild(description);
    }

    const rackContainer = document.createElement('div');
    rackContainer.id = 'rack';
    page.appendChild(rackContainer);
    const rack = window.EurorackRack.create(rackContainer, { readonly: true });
    rack.loadPatch(patch);

    if (!patch.modules || !patch.modules.length) {
      rackContainer.innerHTML = '<div class="rack-empty">Ce patch ne contient aucun module.</div>';
    }

    /* Liste des connexions */
    if (patch.connections && patch.connections.length) {
      const section = document.createElement('section');
      section.className = 'connection-list';
      let rows = '';
      patch.connections.forEach((c) => {
        const fromModule = (patch.modules || []).find((m) => m.instanceId === c.from.module);
        const toModule = (patch.modules || []).find((m) => m.instanceId === c.to.module);
        rows +=
          '<tr><td><span class="connection-dot" style="background:' + common.escapeHtml(c.color || '#888') + '"></span>' +
          common.escapeHtml(labels[c.from.module] || c.from.module) + ' · ' +
          common.escapeHtml(jackLabel(fromModule && fromModule.moduleId, c.from.jack, 'out')) +
          '</td><td>→</td><td>' +
          common.escapeHtml(labels[c.to.module] || c.to.module) + ' · ' +
          common.escapeHtml(jackLabel(toModule && toModule.moduleId, c.to.jack, 'in')) +
          '</td></tr>';
      });
      section.innerHTML =
        '<h2>Câblage (' + patch.connections.length + ')</h2>' +
        '<table><tbody>' + rows + '</tbody></table>';
      page.appendChild(section);
    }

    /* Réglages des modules */
    if (patch.modules && patch.modules.length) {
      const section = document.createElement('section');
      section.className = 'settings-list';
      section.innerHTML = '<h2>Réglages</h2>';
      patch.modules.forEach((m) => {
        const def = MODULES[m.moduleId];
        if (!def) return;
        const details = document.createElement('details');
        const rows = Object.entries(m.controls || {})
          .map(
            ([controlId, value]) =>
              '<tr><td>' + common.escapeHtml(controlLabel(def, controlId)) + '</td><td>' +
              common.escapeHtml(controlValue(def, controlId, value)) + '</td></tr>'
          )
          .join('');
        details.innerHTML =
          '<summary>' + common.escapeHtml(labels[m.instanceId] || m.instanceId) +
          ' <span class="muted">(' + common.escapeHtml(def.category) + ')</span></summary>' +
          '<table><tbody>' + rows + '</tbody></table>';
        section.appendChild(details);
      });
      page.appendChild(section);
    }

    const back = document.createElement('p');
    back.innerHTML = '<a href="index.html">← Retour à la liste des patches</a>';
    page.appendChild(back);
  }

  function renderError(message) {
    page.innerHTML =
      '<div class="notice notice-error">' + common.escapeHtml(message) + '</div>' +
      '<p><a href="index.html">← Retour à la liste des patches</a></p>';
  }

  const id = new URLSearchParams(window.location.search).get('id') || '';
  if (!/^[A-Za-z0-9._-]+$/.test(id)) {
    renderError('Identifiant de patch invalide.');
    return;
  }
  fetch('patches/' + encodeURIComponent(id) + '.json', { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error('Patch introuvable (' + response.status + ').');
      return response.json();
    })
    .then(render)
    .catch((error) => renderError(error.message));
})();
