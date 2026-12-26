/* Worker Cloudflare — authentification GitHub et sauvegarde des patches.
 *
 * Routes :
 * - GET  /auth/login     : démarre le flow OAuth GitHub
 * - GET  /auth/callback  : échange le code, vérifie que l'utilisateur est
 *                          collaborateur du repo, crée la session
 * - POST /auth/logout    : supprime la session
 * - GET  /api/me         : utilisateur connecté (ou { authenticated: false })
 * - POST /api/patches    : crée le fichier du patch dans le repo + met à jour
 *                          patches/index.json (commit au nom de l'utilisateur)
 *
 * Secrets (wrangler secret put) : GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET,
 * SESSION_SECRET. Variables : voir wrangler.toml.
 *
 * La session contient le token OAuth GitHub de l'utilisateur, chiffré
 * (AES-GCM) dans un cookie HttpOnly ; il n'est jamais exposé au JavaScript.
 */
import '../../assets/modules.js';

const MODULES = globalThis.EURORACK_MODULES;

const SESSION_COOKIE = 'eurorack_session';
const OAUTH_COOKIE = 'eurorack_oauth';
const SESSION_DURATION_S = 7 * 24 * 3600;
const OAUTH_DURATION_S = 600;
const MAX_BODY_BYTES = 200 * 1024;
const GITHUB_API = 'https://api.github.com';

/* Rate limiting : fenêtre fixe par IP et par route, stockée dans le Cache API
 * (partagé entre les isolats du même datacenter). Les limites sont configurables
 * via les variables d'environnement RATE_LIMIT_* dans wrangler.toml. */
const RATE_LIMIT_WINDOW_S = 60;
const RATE_LIMITS = {
  '/auth/login': { limit: 10, prefix: 'rl_login' },
  '/auth/callback': { limit: 20, prefix: 'rl_callback' },
  '/api/patches': { limit: 5, prefix: 'rl_patches' },
};

/* ---------- Utilitaires ---------- */

function b64urlEncode(bytes) {
  let binary = '';
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function utf8ToBase64(text) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}

function base64ToUtf8(base64) {
  const binary = atob(base64.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function randomHex(bytes) {
  const array = new Uint8Array(bytes);
  crypto.getRandomValues(array);
  return Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('');
}

function parseCookies(request) {
  const cookies = {};
  (request.headers.get('Cookie') || '').split(';').forEach((part) => {
    const index = part.indexOf('=');
    if (index > 0) cookies[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  });
  return cookies;
}

function cookieHeader(name, value, options) {
  const parts = [name + '=' + value, 'Path=/', 'HttpOnly', 'Secure'];
  parts.push('SameSite=' + (options.sameSite || 'Lax'));
  if (options.maxAge !== undefined) parts.push('Max-Age=' + options.maxAge);
  return parts.join('; ');
}

async function sessionKey(env) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.SESSION_SECRET));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function encryptValue(env, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await sessionKey(env);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(JSON.stringify(data))
  );
  return b64urlEncode(iv) + '.' + b64urlEncode(new Uint8Array(ciphertext));
}

async function decryptValue(env, value) {
  const [ivPart, dataPart] = String(value || '').split('.');
  if (!ivPart || !dataPart) return null;
  try {
    const key = await sessionKey(env);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64urlDecode(ivPart) },
      key,
      b64urlDecode(dataPart)
    );
    return JSON.parse(new TextDecoder().decode(plain));
  } catch (error) {
    return null;
  }
}

async function getSession(request, env) {
  const value = parseCookies(request)[SESSION_COOKIE];
  if (!value) return null;
  const session = await decryptValue(env, value);
  if (!session || !session.exp || session.exp < Date.now() / 1000) return null;
  return session;
}

/* ---------- Rate limiting ---------- */

/* Compteur en mémoire utilisé quand le Cache API n'est pas disponible
 * (tests Node.js, wrangler dev local). En production, le Cache API est
 * partagé entre les isolats du même datacenter. */
const memoryRateLimitStore = new Map();

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
}

async function getRateLimitCount(cacheKey) {
  if (typeof caches !== 'undefined' && caches.default) {
    try {
      const cached = await caches.default.match(cacheKey);
      if (cached) return Number(await cached.text()) || 0;
      return 0;
    } catch (error) {
      /* fall through to memory store */
    }
  }
  const entry = memoryRateLimitStore.get(cacheKey);
  if (!entry || entry.expires < Date.now()) return 0;
  return entry.count;
}

async function setRateLimitCount(cacheKey, count) {
  if (typeof caches !== 'undefined' && caches.default) {
    try {
      await caches.default.put(cacheKey, new Response(String(count), {
        headers: { 'Cache-Control': 'max-age=' + (RATE_LIMIT_WINDOW_S * 2) },
      }));
      return;
    } catch (error) {
      /* fall through to memory store */
    }
  }
  memoryRateLimitStore.set(cacheKey, {
    count,
    expires: Date.now() + RATE_LIMIT_WINDOW_S * 2 * 1000,
  });
}

async function checkRateLimit(request, env, path) {
  const config = RATE_LIMITS[path];
  if (!config) return null;

  const envLimit = env[config.prefix.toUpperCase() + '_LIMIT'];
  const limit = envLimit !== undefined && envLimit !== '' ? Number(envLimit) : config.limit;
  if (limit <= 0) return null; // rate limiting désactivé

  const ip = clientIp(request);
  const window = Math.floor(Date.now() / 1000 / RATE_LIMIT_WINDOW_S);
  const cacheKey = 'https://rate-limit.internal/' + config.prefix + '/' + ip + '/' + window;

  const previous = await getRateLimitCount(cacheKey);
  const count = previous + 1;
  await setRateLimitCount(cacheKey, count);

  if (count > limit) {
    const retryAfter = RATE_LIMIT_WINDOW_S - (Math.floor(Date.now() / 1000) % RATE_LIMIT_WINDOW_S);
    return json(request, env, { error: 'Trop de requêtes. Réessaie dans ' + retryAfter + ' secondes.' }, 429, {
      'Retry-After': String(retryAfter),
    });
  }
  return null;
}

/* ---------- CORS ---------- */

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  if (origin && allowedOrigins(env).includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
  }
  return {};
}

function json(request, env, data, status, extraHeaders) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign(
      { 'Content-Type': 'application/json; charset=utf-8' },
      corsHeaders(request, env),
      extraHeaders || {}
    ),
  });
}

function htmlPage(request, env, title, message, returnTo) {
  const body =
    '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>' + title + '</title>' +
    '<style>body{font-family:system-ui;background:#14161a;color:#e8eaf0;display:flex;justify-content:center;padding:4rem 1rem}' +
    'main{max-width:32rem;border:1px solid #3a4150;border-radius:10px;padding:2rem;background:#1e2128}' +
    'a{color:#42d4f4}</style></head><body><main><h1>' + title + '</h1><p>' + message + '</p>' +
    (returnTo ? '<p><a href="' + returnTo + '">← Retour au site</a></p>' : '') +
    '</main></body></html>';
  return new Response(body, {
    status: 400,
    headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, corsHeaders(request, env)),
  });
}

function isAllowedReturnUrl(env, url) {
  if (!url) return false;
  if (env.SITE_URL && url.startsWith(env.SITE_URL)) return true;
  try {
    return allowedOrigins(env).includes(new URL(url).origin);
  } catch (error) {
    return false;
  }
}

/* ---------- API GitHub ---------- */

async function githubFetch(token, method, path, body) {
  const response = await fetch(GITHUB_API + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'eurorack-patches-worker',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

/* ---------- Validation d'un patch ---------- */

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const JACK_RE = /^[A-Za-z0-9_-]{1,60}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function cleanString(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export function validatePatch(input) {
  if (!input || typeof input !== 'object') return { error: 'Corps JSON invalide.' };
  const name = cleanString(input.name, 120);
  if (!name) return { error: 'Le nom du patch est obligatoire (120 caractères max).' };
  const description = cleanString(input.description, 5000);

  if (!Array.isArray(input.modules) || input.modules.length === 0) {
    return { error: 'Le patch doit contenir au moins un module.' };
  }
  if (input.modules.length > 50) return { error: '50 modules maximum par patch.' };

  const modules = [];
  const instanceIds = new Set();
  for (const raw of input.modules) {
    if (!raw || !ID_RE.test(raw.instanceId || '') || instanceIds.has(raw.instanceId)) {
      return { error: 'Identifiant de module invalide ou dupliqué.' };
    }
    const def = MODULES[raw.moduleId];
    if (!def) return { error: 'Module inconnu : ' + cleanString(raw.moduleId, 40) };
    const controls = {};
    for (const control of def.controls) {
      if (control.type === 'momentary') continue;
      const value = raw.controls ? raw.controls[control.id] : undefined;
      if (value === undefined) continue;
      if (control.type === 'knob') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
          return { error: 'Valeur invalide pour le potentiomètre ' + control.label + '.' };
        }
        controls[control.id] = Math.round(value);
      } else if (control.type === 'toggle') {
        controls[control.id] = Boolean(value);
      } else if (control.type === 'select') {
        if (!Number.isInteger(value) || value < 0 || value >= control.options.length) {
          return { error: 'Valeur invalide pour ' + control.label + '.' };
        }
        controls[control.id] = value;
      }
    }
    if (raw.row !== undefined && raw.row !== 0 && raw.row !== 1) {
      return { error: 'Ligne de rack invalide pour ' + def.name + '.' };
    }
    instanceIds.add(raw.instanceId);
    const cleanedModule = { instanceId: raw.instanceId, moduleId: raw.moduleId, name: def.name, controls };
    if (raw.row !== undefined) cleanedModule.row = raw.row;
    modules.push(cleanedModule);
  }

  if (input.connections !== undefined && !Array.isArray(input.connections)) {
    return { error: 'connections doit être une liste.' };
  }
  const rawConnections = input.connections || [];
  if (rawConnections.length > 200) return { error: '200 câbles maximum par patch.' };

  const connections = [];
  for (const raw of rawConnections) {
    const from = raw && raw.from;
    const to = raw && raw.to;
    if (!from || !to || !ID_RE.test(from.module || '') || !ID_RE.test(to.module || '')) {
      return { error: 'Connexion invalide.' };
    }
    if (!instanceIds.has(from.module) || !instanceIds.has(to.module)) {
      return { error: 'Un câble référence un module absent du patch.' };
    }
    if (!JACK_RE.test(from.jack || '') || !JACK_RE.test(to.jack || '')) {
      return { error: 'Nom de jack invalide.' };
    }
    const fromDef = MODULES[modules.find((m) => m.instanceId === from.module).moduleId];
    const toDef = MODULES[modules.find((m) => m.instanceId === to.module).moduleId];
    if (!fromDef.outputs.some((j) => j.id === from.jack)) {
      return { error: 'Sortie inconnue : ' + from.jack };
    }
    if (!toDef.inputs.some((j) => j.id === to.jack)) {
      return { error: 'Entrée inconnue : ' + to.jack };
    }
    connections.push({
      from: { module: from.module, jack: from.jack },
      to: { module: to.module, jack: to.jack },
      color: COLOR_RE.test(raw.color || '') ? raw.color : '#888888',
    });
  }

  return { value: { name, description, modules, connections } };
}

/* ---------- Routes ---------- */

async function handleLogin(request, env) {
  const url = new URL(request.url);
  const requestedReturn = url.searchParams.get('return') || '';
  const returnTo = isAllowedReturnUrl(env, requestedReturn) ? requestedReturn : env.SITE_URL || '/';
  const state = randomHex(16);

  const oauthData = await encryptValue(env, {
    state,
    returnTo,
    exp: Math.floor(Date.now() / 1000) + OAUTH_DURATION_S,
  });

  const callbackUrl = new URL('/auth/callback', url).toString();
  const authorize = new URL('https://github.com/login/oauth/authorize');
  authorize.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  authorize.searchParams.set('redirect_uri', callbackUrl);
  authorize.searchParams.set('scope', 'public_repo');
  authorize.searchParams.set('state', state);

  return new Response(null, {
    status: 302,
    headers: {
      Location: authorize.toString(),
      'Set-Cookie': cookieHeader(OAUTH_COOKIE, oauthData, { maxAge: OAUTH_DURATION_S }),
    },
  });
}

async function handleCallback(request, env) {
  const url = new URL(request.url);
  const cookies = parseCookies(request);
  const oauthData = await decryptValue(env, cookies[OAUTH_COOKIE]);
  const clearOauth = cookieHeader(OAUTH_COOKIE, '', { maxAge: 0 });

  if (!oauthData || oauthData.exp < Date.now() / 1000) {
    return htmlPage(request, env, 'Session OAuth expirée', 'Recommence la connexion.', env.SITE_URL);
  }
  if (!url.searchParams.get('state') || url.searchParams.get('state') !== oauthData.state) {
    return htmlPage(request, env, 'Erreur de sécurité', 'État OAuth invalide (protection CSRF).', oauthData.returnTo);
  }
  const code = url.searchParams.get('code');
  if (!code) {
    return htmlPage(request, env, 'Connexion refusée', 'GitHub n’a pas fourni de code d’autorisation.', oauthData.returnTo);
  }

  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: new URL('/auth/callback', url).toString(),
    }),
  });
  const tokenData = await tokenResponse.json().catch(() => ({}));
  if (!tokenData.access_token) {
    return htmlPage(request, env, 'Échec de la connexion', 'Impossible d’échanger le code OAuth.', oauthData.returnTo);
  }
  const token = tokenData.access_token;

  const userResult = await githubFetch(token, 'GET', '/user');
  if (userResult.status !== 200) {
    return htmlPage(request, env, 'Erreur GitHub', 'Impossible de lire le profil utilisateur.', oauthData.returnTo);
  }
  const user = userResult.data;

  const permissionResult = await githubFetch(
    token,
    'GET',
    '/repos/' + env.REPO_OWNER + '/' + env.REPO_NAME + '/collaborators/' + encodeURIComponent(user.login) + '/permission'
  );
  const permission = permissionResult.data.permission;
  if (permissionResult.status !== 200 || !['admin', 'maintain', 'push'].includes(permission)) {
    return htmlPage(
      request,
      env,
      'Accès refusé',
      'Seuls les collaborateurs du repo <strong>' + env.REPO_OWNER + '/' + env.REPO_NAME +
        '</strong> avec droits d’écriture peuvent sauvegarder des patches. ' +
        'Demande au propriétaire du repo de t’y ajouter.',
      oauthData.returnTo
    );
  }

  const session = await encryptValue(env, {
    token,
    login: user.login,
    avatarUrl: user.avatar_url,
    exp: Math.floor(Date.now() / 1000) + SESSION_DURATION_S,
  });

  return new Response(null, {
    status: 302,
    headers: [
      ['Location', oauthData.returnTo],
      ['Set-Cookie', cookieHeader(SESSION_COOKIE, session, { sameSite: 'Lax', maxAge: SESSION_DURATION_S })],
      ['Set-Cookie', clearOauth],
    ],
  });
}

async function handleCreatePatch(request, env, session) {
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return json(request, env, { error: 'Patch trop volumineux.' }, 413);
  }
  let input;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json(request, env, { error: 'Patch trop volumineux.' }, 413);
    input = JSON.parse(text);
  } catch (error) {
    return json(request, env, { error: 'JSON invalide.' }, 400);
  }

  const validation = validatePatch(input);
  if (validation.error) return json(request, env, { error: validation.error }, 400);
  const patch = validation.value;

  const now = new Date();
  const id =
    now.toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-') +
    '-' +
    randomHex(3);
  const record = {
    format: 1,
    id,
    name: patch.name,
    description: patch.description,
    author: session.login,
    createdAt: now.toISOString(),
    modules: patch.modules,
    connections: patch.connections,
  };

  const repoPath = '/repos/' + env.REPO_OWNER + '/' + env.REPO_NAME;
  const branch = env.REPO_BRANCH || 'main';
  const filePath = 'patches/' + id + '.json';

  const createResult = await githubFetch(session.token, 'PUT', repoPath + '/contents/' + filePath, {
    message: 'Ajout du patch « ' + patch.name + ' » via eurorack-patches',
    content: utf8ToBase64(JSON.stringify(record, null, 2) + '\n'),
    branch,
  });
  if (createResult.status !== 200 && createResult.status !== 201) {
    return json(request, env, {
      error: 'GitHub a refusé la création du fichier : ' + (createResult.data.message || createResult.status),
    }, 502);
  }

  /* Mise à jour de l'index (le fichier du patch reste la source de vérité
   * si cette étape échoue : l'index pourra être reconstruit). */
  let indexWarning = null;
  try {
    const current = await githubFetch(session.token, 'GET', repoPath + '/contents/patches/index.json?ref=' + branch);
    let index = { patches: [] };
    let sha;
    if (current.status === 200) {
      sha = current.data.sha;
      index = JSON.parse(base64ToUtf8(current.data.content));
      if (!Array.isArray(index.patches)) index.patches = [];
    }
    index.patches.unshift({
      id,
      name: record.name,
      description: record.description,
      author: record.author,
      createdAt: record.createdAt,
      modules: record.modules.map((m) => m.name),
    });
    const indexResult = await githubFetch(session.token, 'PUT', repoPath + '/contents/patches/index.json', {
      message: 'Index : ajout de « ' + patch.name + ' »',
      content: utf8ToBase64(JSON.stringify(index, null, 2) + '\n'),
      branch,
      ...(sha ? { sha } : {}),
    });
    if (indexResult.status !== 200 && indexResult.status !== 201) {
      indexWarning = 'index non mis à jour : ' + (indexResult.data.message || indexResult.status);
    }
  } catch (error) {
    indexWarning = 'index non mis à jour : ' + error.message;
  }

  return json(request, env, { ok: true, id, file: filePath, warning: indexWarning }, 201);
}

/* ---------- En-têtes de sécurité ---------- */

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
}

/* ---------- Point d'entrée ---------- */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '') || '/';

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: Object.assign(corsHeaders(request, env), securityHeaders()),
      });
    }

    try {
      const rateLimited = await checkRateLimit(request, env, path);
      if (rateLimited) return rateLimited;

      let response;
      if (path === '/auth/login' && request.method === 'GET') {
        response = await handleLogin(request, env);
      } else if (path === '/auth/callback' && request.method === 'GET') {
        response = await handleCallback(request, env);
      } else if (path === '/auth/logout' && request.method === 'POST') {
        response = json(request, env, { ok: true }, 200, {
          'Set-Cookie': cookieHeader(SESSION_COOKIE, '', { sameSite: 'Lax', maxAge: 0 }),
        });
      } else if (path === '/api/me' && request.method === 'GET') {
        const session = await getSession(request, env);
        if (!session) {
          response = json(request, env, { authenticated: false });
        } else {
          response = json(request, env, {
            authenticated: true,
            user: { login: session.login, avatarUrl: session.avatarUrl },
          });
        }
      } else if (path === '/api/patches' && request.method === 'POST') {
        const session = await getSession(request, env);
        if (!session) {
          response = json(request, env, { error: 'Authentification requise.' }, 401);
        } else {
          response = await handleCreatePatch(request, env, session);
        }
      } else {
        response = json(request, env, { error: 'Route introuvable.' }, 404);
      }

      const headers = new Headers(response.headers);
      Object.entries(securityHeaders()).forEach(([key, value]) => headers.set(key, value));
      return new Response(response.body, { status: response.status, headers });
    } catch (error) {
      return json(request, env, { error: 'Erreur interne : ' + error.message }, 500);
    }
  },
};
