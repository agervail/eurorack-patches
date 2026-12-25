/* Visualisation d'un patch sauvegardé : rack en lecture seule avec les
 * modules réels, les réglages et les câbles.
 */
(function () {
  const common = window.EurorackCommon;
  common.renderHeader('home');

  const page = document.getElementById('patch-page');

  function render(patch) {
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
