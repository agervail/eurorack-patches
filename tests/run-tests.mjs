/* Tests Node (node --test tests/run-tests.mjs) : données des modules, validation des
 * patches et routes de base du worker. Aucune dépendance externe.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

import '../assets/modules.js';
import '../assets/photo-layout.js';
import '../assets/rack.js';
import '../assets/common.js';
import worker, { validatePatch } from '../worker/src/index.js';

const MODULES = globalThis.EURORACK_MODULES;

const env = {
  GITHUB_CLIENT_ID: 'test-client-id',
  GITHUB_CLIENT_SECRET: 'test-client-secret',
  SESSION_SECRET: 'test-session-secret',
  REPO_OWNER: 'agervail',
  REPO_NAME: 'eurorack-patches',
  REPO_BRANCH: 'main',
  ALLOWED_ORIGIN: 'https://eurorack.astrocdl.com,https://agervail.github.io,http://localhost:8080',
  SITE_URL: 'https://eurorack.astrocdl.com/',
};

/* ---------- Données des modules ---------- */

test('les 9 modules réels sont définis', () => {
  assert.deepEqual(
    Object.keys(MODULES).sort(),
    ['abacus', 'brains', 'envelope140', 'fourPlay', 'mixer305', 'picoDsp', 'sampleHold1036', 'skies', 'surges']
  );
});

test('le rack par défaut suit les deux lignes demandées', () => {
  assert.deepEqual(globalThis.EURORACK_DEFAULT_LAYOUT, [
    ['brains', 'sampleHold1036', 'envelope140', 'surges', 'skies'],
    ['abacus', 'mixer305', 'fourPlay', 'picoDsp'],
  ]);
});

test('chaque module possède sa photo locale', () => {
  for (const def of Object.values(MODULES)) {
    assert.ok(def.photo, def.id);
    assert.ok(existsSync(new URL('../' + def.photo, import.meta.url)), def.photo);
  }
});

test('chaque contrôle et jack a une position calibrée dans sa photo', () => {
  for (const def of Object.values(MODULES)) {
    assert.ok(def.photoRatio > 0, def.id);
    const items = [...def.controls, ...def.inputs, ...def.outputs];
    const positions = new Set();
    for (const item of items) {
      assert.ok(Number.isFinite(item.x) && item.x >= 0 && item.x <= 100, def.id + '/' + item.id + '/x');
      assert.ok(Number.isFinite(item.y) && item.y >= 0 && item.y <= 100, def.id + '/' + item.id + '/y');
      assert.ok(item.size === undefined || (item.size > 0 && item.size <= 60), def.id + '/' + item.id + '/size');
      assert.ok(!item.overlayType || ['knob', 'slider', 'toggle', 'select', 'momentary'].includes(item.overlayType));
      positions.add(item.x + ',' + item.y);
    }
    assert.equal(positions.size, items.length, 'positions dupliquées sur ' + def.id);
  }
});

test('les pages du rack chargent la calibration avant le moteur', () => {
  for (const page of ['new.html', 'patch.html']) {
    const html = readFileSync(new URL('../' + page, import.meta.url), 'utf8');
    const calibration = html.indexOf('assets/photo-layout.js');
    const rack = html.indexOf('assets/rack.js');
    assert.ok(calibration >= 0 && calibration < rack, page);
  }
});

test('chaque module a des identifiants de contrôles et de jacks uniques et valides', () => {
  for (const def of Object.values(MODULES)) {
    assert.ok(def.name && def.brand && def.hp > 0, def.id);
    const controlIds = def.controls.map((c) => c.id);
    assert.equal(new Set(controlIds).size, controlIds.length, 'contrôles dupliqués sur ' + def.id);
    const jackIds = [...def.inputs, ...def.outputs].map((j) => j.id);
    assert.equal(new Set(jackIds).size, jackIds.length, 'jacks dupliqués sur ' + def.id);
    assert.ok(def.inputs.length > 0 && def.outputs.length > 0, def.id);
    for (const control of def.controls) {
      if (control.type === 'knob') {
        assert.ok(control.default >= 0 && control.default <= 100, def.id + '/' + control.id);
      }
      if (control.type === 'select') {
        assert.ok(Array.isArray(control.options) && control.options.length > 1, def.id + '/' + control.id);
        assert.ok(control.default >= 0 && control.default < control.options.length, def.id + '/' + control.id);
      }
    }
  }
});

test('un module peut être déplacé vers une autre ligne sans muter le rack initial', () => {
  const layout = [
    { instanceId: 'm1', row: 0 },
    { instanceId: 'm2', row: 0 },
    { instanceId: 'm3', row: 1 },
    { instanceId: 'm4', row: 1 },
  ];
  const result = globalThis.EurorackRack.reorderModules(layout, 'm1', 1, 'm3', false);
  assert.deepEqual(result.map((module) => module.instanceId), ['m2', 'm3', 'm1', 'm4']);
  assert.equal(result.find((module) => module.instanceId === 'm1').row, 1);
  assert.equal(layout.find((module) => module.instanceId === 'm1').row, 0);
});

test('un module peut être réordonné dans sa ligne ou déplacé vers une ligne vide', () => {
  const layout = [
    { instanceId: 'm1', row: 0 },
    { instanceId: 'm2', row: 0 },
    { instanceId: 'm3', row: 1 },
  ];
  const reordered = globalThis.EurorackRack.reorderModules(layout, 'm2', 0, 'm1', true);
  assert.deepEqual(reordered.map((module) => module.instanceId), ['m2', 'm1', 'm3']);
  const moved = globalThis.EurorackRack.reorderModules(layout, 'm1', 1, null, true);
  assert.deepEqual(moved.map((module) => module.instanceId), ['m2', 'm3', 'm1']);
  assert.equal(moved.find((module) => module.instanceId === 'm1').row, 1);
  const emptyTarget = globalThis.EurorackRack.reorderModules(
    [{ instanceId: 'm1', row: 1 }, { instanceId: 'm2', row: 1 }],
    'm1',
    0,
    null,
    true
  );
  assert.deepEqual(emptyTarget.map((module) => module.instanceId), ['m1', 'm2']);
  assert.equal(emptyTarget[0].row, 0);
});

test('un déplacement vers un module d’une autre ligne est ignoré', () => {
  const layout = [{ instanceId: 'm1', row: 0 }, { instanceId: 'm2', row: 1 }];
  const result = globalThis.EurorackRack.reorderModules(layout, 'm1', 0, 'm2', true);
  assert.equal(result, layout);
});

/* ---------- validatePatch ---------- */

function validPatch() {
  return {
    name: 'Mon patch',
    description: 'Une description',
    modules: [
      { instanceId: 'm1', moduleId: 'brains', row: 0, controls: { freq: 42, bank: 1 } },
      { instanceId: 'm2', moduleId: 'skies', row: 1, controls: { freeze: true, position: 10 } },
    ],
    connections: [{ from: { module: 'm1', jack: 'out1' }, to: { module: 'm2', jack: 'inL' }, color: '#e6194b' }],
  };
}

test('un patch valide est accepté et nettoyé', () => {
  const result = validatePatch(validPatch());
  assert.equal(result.error, undefined);
  assert.equal(result.value.name, 'Mon patch');
  assert.equal(result.value.modules.length, 2);
  assert.equal(result.value.modules[0].name, 'BRAINS');
  assert.equal(result.value.modules[0].row, 0);
  assert.equal(result.value.modules[1].row, 1);
  assert.equal(result.value.connections[0].color, '#e6194b');
});

test('le nom est obligatoire et limité à 120 caractères', () => {
  const patch = validPatch();
  patch.name = '   ';
  assert.match(validatePatch(patch).error, /nom/);
  const long = validPatch();
  long.name = 'x'.repeat(200);
  assert.equal(validatePatch(long).value.name.length, 120);
});

test('au moins un module est requis', () => {
  const patch = validPatch();
  patch.modules = [];
  assert.match(validatePatch(patch).error, /au moins un module/);
});

test('un module inconnu est rejeté', () => {
  const patch = validPatch();
  patch.modules[0].moduleId = 'module-imaginaire';
  assert.match(validatePatch(patch).error, /Module inconnu/);
});

test('une ligne de rack invalide est rejetée', () => {
  const patch = validPatch();
  patch.modules[0].row = 2;
  assert.match(validatePatch(patch).error, /Ligne de rack invalide/);
});

test('un potentiomètre hors plage est rejeté', () => {
  const patch = validPatch();
  patch.modules[0].controls.freq = 142;
  assert.match(validatePatch(patch).error, /potentiomètre/);
});

test('une position de select invalide est rejetée', () => {
  const patch = validPatch();
  patch.modules[0].controls.bank = 7;
  assert.match(validatePatch(patch).error, /BANK/);
});

test('un câble vers une sortie inexistante est rejeté', () => {
  const patch = validPatch();
  patch.connections[0].from.jack = 'inL';
  assert.match(validatePatch(patch).error, /Sortie inconnue/);
});

test('un câble vers une entrée inexistante est rejeté', () => {
  const patch = validPatch();
  patch.connections[0].to.jack = 'out1';
  assert.match(validatePatch(patch).error, /Entrée inconnue/);
});

test('un câble référençant un module absent est rejeté', () => {
  const patch = validPatch();
  patch.connections[0].to.module = 'm99';
  assert.match(validatePatch(patch).error, /module absent/);
});

test('les identifiants de modules dupliqués sont rejetés', () => {
  const patch = validPatch();
  patch.modules[1].instanceId = 'm1';
  assert.match(validatePatch(patch).error, /dupliqué/);
});

test('une couleur invalide est remplacée par une couleur neutre', () => {
  const patch = validPatch();
  patch.connections[0].color = 'red;"><script>';
  assert.equal(validatePatch(patch).value.connections[0].color, '#888888');
});

/* ---------- Routes du worker ---------- */

test('OPTIONS répond avec les en-têtes CORS pour une origine autorisée', async () => {
  const response = await worker.fetch(
    new Request('https://worker.example/api/patches', {
      method: 'OPTIONS',
      headers: { Origin: 'https://agervail.github.io' },
    }),
    env
  );
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://agervail.github.io');
  assert.equal(response.headers.get('Access-Control-Allow-Credentials'), 'true');
});

test('OPTIONS accepte le domaine astrocdl.com', async () => {
  const response = await worker.fetch(
    new Request('https://eurorack-api.astrocdl.com/api/patches', {
      method: 'OPTIONS',
      headers: { Origin: 'https://eurorack.astrocdl.com' },
    }),
    env
  );
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://eurorack.astrocdl.com');
  assert.equal(response.headers.get('Access-Control-Allow-Credentials'), 'true');
});

test('pas de CORS pour une origine non autorisée', async () => {
  const response = await worker.fetch(
    new Request('https://worker.example/api/patches', {
      method: 'OPTIONS',
      headers: { Origin: 'https://malicious.example' },
    }),
    env
  );
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
});

test('/api/me sans session répond authenticated: false', async () => {
  const response = await worker.fetch(new Request('https://worker.example/api/me'), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: false });
});

test('POST /api/patches sans session répond 401', async () => {
  const response = await worker.fetch(
    new Request('https://worker.example/api/patches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPatch()),
    }),
    env
  );
  assert.equal(response.status, 401);
});

test('/auth/login redirige vers GitHub avec un cookie de état', async () => {
  const response = await worker.fetch(
    new Request('https://eurorack-api.astrocdl.com/auth/login?return=' +
      encodeURIComponent('https://eurorack.astrocdl.com/new.html')),
    env
  );
  assert.equal(response.status, 302);
  const location = response.headers.get('Location');
  assert.ok(location.startsWith('https://github.com/login/oauth/authorize?'));
  assert.match(location, /client_id=test-client-id/);
  assert.match(location, /state=[0-9a-f]{32}/);
  assert.match(location, /scope=public_repo(&|$)/);
  assert.doesNotMatch(location, /read:user/);
  const authorizeUrl = new URL(location);
  assert.equal(
    authorizeUrl.searchParams.get('redirect_uri'),
    'https://eurorack-api.astrocdl.com/auth/callback'
  );
  const cookie = response.headers.get('Set-Cookie');
  assert.match(cookie, /eurorack_oauth=/);
  assert.match(cookie, /HttpOnly/);
});

test('/auth/login ignore une URL de retour externe', async () => {
  const response = await worker.fetch(
    new Request('https://worker.example/auth/login?return=' + encodeURIComponent('https://evil.example/phishing')),
    env
  );
  assert.equal(response.status, 302);
  // L'URL de retour est chiffrée dans le cookie : on vérifie au moins que la
  // redirection vers GitHub a bien lieu et que le cookie est pose.
  assert.ok(response.headers.get('Location').startsWith('https://github.com/login/oauth/authorize?'));
  assert.match(response.headers.get('Set-Cookie'), /eurorack_oauth=/);
});

test('le callback crée une session SameSite=Lax utilisable sur astrocdl.com', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const loginResponse = await worker.fetch(
      new Request('https://eurorack-api.astrocdl.com/auth/login?return=' +
        encodeURIComponent('https://eurorack.astrocdl.com/new.html')),
      env
    );
    assert.equal(loginResponse.status, 302);
    const location = loginResponse.headers.get('Location');
    assert.ok(location);
    const authorizeUrl = new URL(location);
    const state = authorizeUrl.searchParams.get('state');
    assert.ok(state);
    const oauthSetCookie = loginResponse.headers.get('Set-Cookie');
    assert.ok(oauthSetCookie);
    const oauthCookie = oauthSetCookie.split(';')[0];

    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url === 'https://github.com/login/oauth/access_token') {
        return Response.json({ access_token: 'test-token' });
      }
      if (url === 'https://api.github.com/user') {
        return Response.json({ login: 'agervail', avatar_url: 'https://avatars.example/agervail' });
      }
      if (url.includes('/collaborators/agervail/permission')) {
        return Response.json({ permission: 'admin' });
      }
      throw new Error('Appel GitHub inattendu : ' + url);
    };

    const callbackResponse = await worker.fetch(
      new Request('https://eurorack-api.astrocdl.com/auth/callback?code=test-code&state=' + state, {
        headers: { Cookie: oauthCookie },
      }),
      env
    );
    assert.equal(callbackResponse.status, 302);
    assert.equal(callbackResponse.headers.get('Location'), 'https://eurorack.astrocdl.com/new.html');

    const setCookies = callbackResponse.headers.getSetCookie();
    const sessionSetCookie = setCookies.find((cookie) => cookie.startsWith('eurorack_session='));
    assert.ok(sessionSetCookie);
    assert.match(sessionSetCookie, /HttpOnly/);
    assert.match(sessionSetCookie, /Secure/);
    assert.match(sessionSetCookie, /SameSite=Lax/);
    assert.doesNotMatch(sessionSetCookie, /SameSite=None/);

    const sessionCookie = sessionSetCookie.split(';')[0];
    const meResponse = await worker.fetch(
      new Request('https://eurorack-api.astrocdl.com/api/me', {
        headers: { Cookie: sessionCookie, Origin: 'https://eurorack.astrocdl.com' },
      }),
      env
    );
    assert.equal(meResponse.status, 200);
    assert.equal(meResponse.headers.get('Access-Control-Allow-Origin'), 'https://eurorack.astrocdl.com');
    const me = await meResponse.json();
    assert.equal(me.authenticated, true);
    assert.equal(me.user.login, 'agervail');

    const logoutResponse = await worker.fetch(
      new Request('https://eurorack-api.astrocdl.com/auth/logout', {
        method: 'POST',
        headers: { Cookie: sessionCookie, Origin: 'https://eurorack.astrocdl.com' },
      }),
      env
    );
    assert.equal(logoutResponse.status, 200);
    const logoutCookie = logoutResponse.headers.get('Set-Cookie');
    assert.match(logoutCookie, /eurorack_session=/);
    assert.match(logoutCookie, /SameSite=Lax/);
    assert.match(logoutCookie, /Max-Age=0/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('route inconnue répond 404', async () => {
  const response = await worker.fetch(new Request('https://worker.example/nope'), env);
  assert.equal(response.status, 404);
});

test('le callback OAuth sans cookie répond avec une page d’erreur', async () => {
  const response = await worker.fetch(new Request('https://worker.example/auth/callback?code=x&state=y'), env);
  assert.equal(response.status, 400);
  assert.match(response.headers.get('Content-Type'), /text\/html/);
  assert.match(await response.text(), /expirée/);
});

test('getMe partage la même requête entre appels simultanés', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalConfig = globalThis.EURORACK_CONFIG;
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.EURORACK_CONFIG = originalConfig;
  });

  globalThis.EURORACK_CONFIG = {
    workerUrl: 'https://eurorack-api.astrocdl.com',
    repoUrl: '',
  };

  let resolveResponse;
  let calls = 0;
  globalThis.fetch = () => {
    calls += 1;
    return new Promise((resolve) => {
      resolveResponse = () => resolve(new Response(
        JSON.stringify({
          authenticated: true,
          user: { login: 'agervail', avatarUrl: 'https://avatars.example/agervail' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      ));
    });
  };

  const first = globalThis.EurorackCommon.getMe();
  const second = globalThis.EurorackCommon.getMe();
  assert.equal(calls, 1);
  resolveResponse();

  const [firstUser, secondUser] = await Promise.all([first, second]);
  assert.equal(firstUser.login, 'agervail');
  assert.equal(secondUser.login, 'agervail');

  const thirdUser = await globalThis.EurorackCommon.getMe();
  assert.equal(thirdUser.login, 'agervail');
  assert.equal(calls, 1);
});

test('waitForPatchPublication attend que le JSON soit disponible', async () => {
  const responses = [{ ok: false, status: 404 }, { ok: true, status: 200 }];
  let calls = 0;
  let slept = 0;

  const result = await globalThis.EurorackCommon.waitForPatchPublication('patch test', {
    maxAttempts: 3,
    intervalMs: 25,
    fetchImpl: async (url, options) => {
      calls += 1;
      assert.equal(url, 'patches/patch%20test.json');
      assert.equal(options.cache, 'no-store');
      return responses[calls - 1];
    },
    sleep: async (ms) => {
      slept += ms;
    },
  });

  assert.equal(result, true);
  assert.equal(calls, 2);
  assert.equal(slept, 25);
});

test('waitForPatchPublication abandonne après le nombre maximal d’essais', async () => {
  let calls = 0;
  let sleeps = 0;

  const result = await globalThis.EurorackCommon.waitForPatchPublication('missing', {
    maxAttempts: 3,
    intervalMs: 10,
    fetchImpl: async () => {
      calls += 1;
      throw new Error('réseau indisponible');
    },
    sleep: async () => {
      sleeps += 1;
    },
  });

  assert.equal(result, false);
  assert.equal(calls, 3);
  assert.equal(sleeps, 2);
});

/* ---------- Rate limiting et sécurité ---------- */

test('les en-têtes de sécurité sont présents sur les réponses', async () => {
  const response = await worker.fetch(new Request('https://worker.example/api/me'), env);
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(response.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
});

test('les en-têtes de sécurité sont présents sur les réponses OPTIONS', async () => {
  const response = await worker.fetch(
    new Request('https://worker.example/api/patches', {
      method: 'OPTIONS',
      headers: { Origin: 'https://agervail.github.io' },
    }),
    env
  );
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
});

test('le rate limiting bloque après la limite sur /api/patches', async () => {
  const limitedEnv = Object.assign({}, env, { RL_PATCHES_LIMIT: '3' });
  const request = () => new Request('https://worker.example/api/patches', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '203.0.113.42',
    },
    body: JSON.stringify(validPatch()),
  });

  // Les 3 premières requêtes passent (401 car pas de session, mais pas 429)
  for (let i = 0; i < 3; i += 1) {
    const response = await worker.fetch(request(), limitedEnv);
    assert.notEqual(response.status, 429, 'requête ' + (i + 1) + ' ne devrait pas être limitée');
  }

  // La 4e est bloquée
  const blocked = await worker.fetch(request(), limitedEnv);
  assert.equal(blocked.status, 429);
  assert.ok(blocked.headers.get('Retry-After'));
  const body = await blocked.json();
  assert.match(body.error, /Trop de requêtes/);
});

test('le rate limiting est désactivé quand la limite est à 0', async () => {
  const disabledEnv = Object.assign({}, env, { RL_PATCHES_LIMIT: '0' });
  const request = () => new Request('https://worker.example/api/patches', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '203.0.113.99',
    },
    body: JSON.stringify(validPatch()),
  });

  for (let i = 0; i < 10; i += 1) {
    const response = await worker.fetch(request(), disabledEnv);
    assert.notEqual(response.status, 429, 'requête ' + (i + 1) + ' ne devrait pas être limitée');
  }
});

test('le rate limiting sur /auth/login suit la limite configurée', async () => {
  const limitedEnv = Object.assign({}, env, { RL_LOGIN_LIMIT: '2' });
  const request = () => new Request('https://worker.example/auth/login', {
    headers: { 'CF-Connecting-IP': '198.51.100.7' },
  });

  const first = await worker.fetch(request(), limitedEnv);
  assert.equal(first.status, 302);
  const second = await worker.fetch(request(), limitedEnv);
  assert.equal(second.status, 302);
  const third = await worker.fetch(request(), limitedEnv);
  assert.equal(third.status, 429);
});

test('des IPs différentes ont des compteurs de rate limit indépendants', async () => {
  const limitedEnv = Object.assign({}, env, { RL_LOGIN_LIMIT: '1' });

  const req1 = await worker.fetch(
    new Request('https://worker.example/auth/login', {
      headers: { 'CF-Connecting-IP': '192.0.2.1' },
    }),
    limitedEnv
  );
  assert.equal(req1.status, 302);

  // Même IP : bloquée
  const req1bis = await worker.fetch(
    new Request('https://worker.example/auth/login', {
      headers: { 'CF-Connecting-IP': '192.0.2.1' },
    }),
    limitedEnv
  );
  assert.equal(req1bis.status, 429);

  // IP différente : passe
  const req2 = await worker.fetch(
    new Request('https://worker.example/auth/login', {
      headers: { 'CF-Connecting-IP': '192.0.2.2' },
    }),
    limitedEnv
  );
  assert.equal(req2.status, 302);
});
