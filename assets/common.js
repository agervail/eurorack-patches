/* Helpers partagés : configuration, session GitHub, en-tête, index des patches. */
(function (global) {
  let meCache;
  let meFetched = false;

  function config() {
    return global.EURORACK_CONFIG || { workerUrl: '', repoUrl: '' };
  }

  function workerConfigured() {
    return Boolean(config().workerUrl);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  async function api(path, options) {
    if (!workerConfigured()) throw new Error('Le worker de sauvegarde n’est pas configuré.');
    const response = await fetch(
      config().workerUrl.replace(/\/$/, '') + path,
      Object.assign({ credentials: 'include' }, options || {})
    );
    return response;
  }

  async function getMe() {
    if (meFetched) return meCache;
    meFetched = true;
    meCache = null;
    if (!workerConfigured()) return null;
    try {
      const response = await api('/api/me');
      if (!response.ok) return null;
      const data = await response.json();
      meCache = data.authenticated ? data.user : null;
    } catch (error) {
      meCache = null;
    }
    return meCache;
  }

  function loginUrl() {
    const base = config().workerUrl.replace(/\/$/, '');
    return base + '/auth/login?return=' + encodeURIComponent(global.location.href);
  }

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch (error) {
      /* ignore */
    }
    meCache = null;
    meFetched = false;
    global.location.reload();
  }

  async function loadIndex() {
    try {
      const response = await fetch('patches/index.json', { cache: 'no-store' });
      if (!response.ok) return { patches: [] };
      const data = await response.json();
      return Array.isArray(data.patches) ? data : { patches: [] };
    } catch (error) {
      return { patches: [] };
    }
  }

  function patchPageUrl(id) {
    return 'patch.html?id=' + encodeURIComponent(id);
  }

  function renderHeader(active) {
    const header = document.createElement('header');
    header.className = 'site-header';
    header.innerHTML =
      '<div class="site-header-inner">' +
      '<a class="site-title" href="index.html">🎛️ Eurorack Patches</a>' +
      '<nav class="site-nav">' +
      '<a href="index.html"' + (active === 'home' ? ' class="active"' : '') + '>Patches</a>' +
      '<a href="new.html"' + (active === 'new' ? ' class="active"' : '') + '>Nouveau patch</a>' +
      '<a href="' + escapeHtml(config().repoUrl) + '" target="_blank" rel="noopener">GitHub</a>' +
      '</nav>' +
      '<div class="auth-zone" id="auth-zone"></div>' +
      '</div>';
    document.body.prepend(header);

    const zone = header.querySelector('#auth-zone');
    if (!workerConfigured()) {
      zone.innerHTML =
        '<span class="auth-note" title="Renseigner workerUrl dans assets/config.js après déploiement du worker">Sauvegarde non configurée</span>';
      return;
    }
    getMe().then((user) => {
      if (user) {
        zone.innerHTML =
          '<img class="auth-avatar" src="' + escapeHtml(user.avatarUrl) + '" alt="" width="24" height="24">' +
          '<span class="auth-login">' + escapeHtml(user.login) + '</span>' +
          '<button type="button" class="button button-small" id="logout-button">Déconnexion</button>';
        zone.querySelector('#logout-button').addEventListener('click', logout);
      } else {
        const link = document.createElement('a');
        link.className = 'button button-small button-login';
        link.href = loginUrl();
        link.textContent = 'Se connecter avec GitHub';
        zone.appendChild(link);
      }
    });
  }

  global.EurorackCommon = {
    config: config,
    workerConfigured: workerConfigured,
    escapeHtml: escapeHtml,
    formatDate: formatDate,
    api: api,
    getMe: getMe,
    loginUrl: loginUrl,
    logout: logout,
    loadIndex: loadIndex,
    patchPageUrl: patchPageUrl,
    renderHeader: renderHeader,
  };
})(typeof window !== 'undefined' ? window : globalThis);
