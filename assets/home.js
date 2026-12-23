/* Page d'accueil : liste des patches sauvegardés dans le repo. */
(function () {
  const common = window.EurorackCommon;
  common.renderHeader('home');

  const list = document.getElementById('patch-list');

  function render(patches) {
    if (!patches.length) {
      list.innerHTML =
        '<div class="notice">Aucun patch sauvegardé pour le moment. ' +
        '<a href="new.html">Crée ton premier patch !</a></div>';
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'patch-grid';
    patches.forEach((patch) => {
      const card = document.createElement('article');
      card.className = 'patch-card';
      const modules = (patch.modules || [])
        .map((m) => '<span class="module-chip">' + common.escapeHtml(m) + '</span>')
        .join('');
      card.innerHTML =
        '<h2><a href="' + common.patchPageUrl(patch.id) + '">' + common.escapeHtml(patch.name) + '</a></h2>' +
        '<div class="patch-modules">' + modules + '</div>' +
        '<p class="patch-description">' + common.escapeHtml(patch.description || '') + '</p>' +
        '<div class="patch-meta">par ' + common.escapeHtml(patch.author || 'inconnu') +
        ' · ' + common.escapeHtml(common.formatDate(patch.createdAt)) + '</div>';
      grid.appendChild(card);
    });
    list.innerHTML = '';
    list.appendChild(grid);
  }

  common.loadIndex().then((index) => render(index.patches));
})();
