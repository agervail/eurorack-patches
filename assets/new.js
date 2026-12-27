/* Création d'un patch : palette des modules réels, rack câblable,
 * sauvegarde via le worker (authentification GitHub requise).
 */
(function () {
  const common = window.EurorackCommon;
  const MODULES = window.EURORACK_MODULES;
  common.renderHeader('new');

  const gate = document.getElementById('auth-gate');
  const saveButton = document.getElementById('save-button');
  const saveStatus = document.getElementById('save-status');
  const saveError = document.getElementById('save-error');
  const nameInput = document.getElementById('patch-name');
  const descriptionInput = document.getElementById('patch-description');

  const rack = window.EurorackRack.create(document.getElementById('rack'), {
    readonly: false,
    onChange: function () {
      saveStatus.textContent = '';
    },
  });

  /* Bascule entre vue rack épurée et mode édition */
  const rackToolbar = document.createElement('div');
  rackToolbar.className = 'rack-toolbar';
  const editToggle = document.createElement('button');
  editToggle.type = 'button';
  editToggle.className = 'button button-secondary button-small';
  editToggle.textContent = '✏️ Mode édition';
  editToggle.addEventListener('click', () => {
    const next = !rack.isEditMode();
    rack.setEditMode(next);
    editToggle.textContent = next ? '👁️ Vue rack' : '✏️ Mode édition';
    editToggle.classList.toggle('button-active', next);
  });
  rackToolbar.appendChild(editToggle);
  const rackContainer = document.getElementById('rack');
  rackContainer.parentNode.insertBefore(rackToolbar, rackContainer);

  let defaultInstanceCounter = 0;
  const defaultModules = window.EURORACK_DEFAULT_LAYOUT.flatMap((row, rowIndex) =>
    row.map((moduleId) => ({
      instanceId: 'm' + (defaultInstanceCounter += 1),
      moduleId: moduleId,
      row: rowIndex,
      controls: {},
    }))
  );
  rack.loadPatch({ modules: defaultModules, connections: [] });

  /* Palette des modules réels */
  const palette = document.getElementById('palette');
  const moduleOrder = window.EURORACK_DEFAULT_LAYOUT.flat();
  Object.values(MODULES)
    .sort((a, b) => moduleOrder.indexOf(a.id) - moduleOrder.indexOf(b.id))
    .forEach((def) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'palette-button';
      button.innerHTML =
        '＋ ' + common.escapeHtml(def.name) +
        '<small>' + common.escapeHtml(def.category) + ' · ' + def.hp + ' HP</small>';
      button.title = def.description;
      button.addEventListener('click', () => rack.addModule(def.id));
      palette.appendChild(button);
    });

  /* Contrôle d'authentification */
  function setSaveEnabled(enabled, reason) {
    saveButton.disabled = !enabled;
    saveButton.title = enabled ? '' : reason || '';
  }

  if (!common.workerConfigured()) {
    gate.innerHTML =
      '<div class="notice notice-warning">La sauvegarde en ligne n’est pas encore configurée : ' +
      'le worker d’authentification doit être déployé puis renseigné dans <code>assets/config.js</code>. ' +
      'Consulte <code>docs/DEPLOYMENT.md</code>. En attendant, tu peux construire ton patch ici et ' +
      'l’exporter en JSON.</div>';
    setSaveEnabled(false, 'Worker non configuré');
    addExportButton();
  } else {
    common.getMe().then((user) => {
      if (user) {
        gate.innerHTML =
          '<div class="notice">Connecté en tant que <strong>' + common.escapeHtml(user.login) +
          '</strong> — la sauvegarde créera un fichier JSON dans le dossier <code>patches/</code> du repo.</div>';
        setSaveEnabled(true);
      } else {
        gate.innerHTML =
          '<div class="notice notice-warning">La sauvegarde est réservée aux collaborateurs du repo. ' +
          '<a href="' + common.loginUrl() + '">Connecte-toi avec GitHub</a> pour enregistrer ton patch. ' +
          'Tu peux malgré tout composer ton patch et l’exporter en JSON.</div>';
        setSaveEnabled(false, 'Connexion GitHub requise');
        addExportButton();
      }
    });
  }

  function addExportButton() {
    const exportButton = document.createElement('button');
    exportButton.type = 'button';
    exportButton.className = 'button button-secondary';
    exportButton.textContent = '⬇ Exporter en JSON';
    exportButton.addEventListener('click', exportJson);
    saveButton.parentNode.appendChild(exportButton);
  }

  function buildPatch() {
    const rackState = rack.getPatch();
    return {
      format: 1,
      name: nameInput.value.trim(),
      description: descriptionInput.value.trim(),
      modules: rackState.modules,
      connections: rackState.connections,
    };
  }

  function exportJson() {
    const patch = buildPatch();
    if (!patch.name) {
      saveError.innerHTML = '<div class="notice notice-error">Donne un nom au patch avant d’exporter.</div>';
      return;
    }
    const blob = new Blob([JSON.stringify(patch, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = patch.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.json';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  saveButton.addEventListener('click', async () => {
    saveError.innerHTML = '';
    const patch = buildPatch();
    if (!patch.name) {
      saveError.innerHTML = '<div class="notice notice-error">Le nom du patch est obligatoire.</div>';
      nameInput.focus();
      return;
    }
    if (!patch.modules.length) {
      saveError.innerHTML = '<div class="notice notice-error">Ajoute au moins un module au rack.</div>';
      return;
    }
    saveButton.disabled = true;
    saveStatus.textContent = 'Sauvegarde en cours…';
    try {
      const response = await common.api('/api/patches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Erreur ' + response.status + ' lors de la sauvegarde.');
      }
      if (!data.id) throw new Error('Identifiant de patch manquant dans la réponse du worker.');
      saveStatus.textContent = 'Patch sauvegardé ! Publication sur GitHub Pages en cours…';
      const published = await common.waitForPatchPublication(data.id);
      if (published) {
        saveStatus.textContent = 'Patch publié ! Redirection…';
        window.location.href = common.patchPageUrl(data.id);
      } else {
        saveStatus.textContent = 'Patch sauvegardé, mais GitHub Pages met plus de temps que prévu. ';
        const link = document.createElement('a');
        link.href = common.patchPageUrl(data.id);
        link.textContent = 'Ouvrir le patch';
        saveStatus.appendChild(link);
        setSaveEnabled(true);
      }
    } catch (error) {
      saveError.innerHTML =
        '<div class="notice notice-error">' + common.escapeHtml(error.message) + '</div>';
      saveStatus.textContent = '';
      setSaveEnabled(true);
    }
  });
})();
