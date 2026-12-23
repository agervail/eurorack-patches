# Mise en service

Quatre étapes : activer GitHub Pages, créer une OAuth App GitHub, déployer le worker Cloudflare,
puis renseigner son URL dans le front. Compte requis : un compte Cloudflare (gratuit) et les
droits d'administration sur ce repo.

## 1. Activer GitHub Pages

Sur GitHub : **Settings → Pages → Build and deployment → Source : "Deploy from a branch" →
Branch : `main` / `(root)` → Save**.

Ou en ligne de commande :

```bash
gh api repos/agervail/eurorack-patches/pages \
  -X POST -f "source[branch]=main" -f "source[path]=/"
```

Le site sera disponible sur **https://agervail.github.io/eurorack-patches/** (quelques minutes
d'attende à chaque push).

## 2. Créer l'OAuth App GitHub

1. Sur GitHub : **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Remplir :
   - **Application name** : `Eurorack Patches`
   - **Homepage URL** : `https://agervail.github.io/eurorack-patches/`
   - **Authorization callback URL** : `https://eurorack-patches.<ton-sous-domaine>.workers.dev/auth/callback`
     (l'URL exacte du worker sera confirmée à l'étape 3 ; tu pourras modifier ce champ ensuite).
3. Récupère le **Client ID** et génère un **Client Secret**. Ce secret ne doit jamais être commité.

L'app demande les scopes `public_repo` (écrire les fichiers des patches dans ce repo public) et
`read:user` (lire le login et l'avatar). **Seuls les collaborateurs du repo avec droits d'écriture
pourront se connecter et sauvegarder** : le worker vérifie la permission à chaque connexion.

## 3. Déployer le worker Cloudflare

Prérequis : Node.js 18+ et un compte Cloudflare.

```bash
cd worker
npx wrangler login

# Secrets (valeurs saisies de façon interactive, jamais stockées dans le repo)
npx wrangler secret put GITHUB_CLIENT_ID      # coller le Client ID de l'OAuth App
npx wrangler secret put GITHUB_CLIENT_SECRET  # coller le Client Secret
npx wrangler secret put SESSION_SECRET        # générer avec : openssl rand -hex 32

# Vérifier/adopter les variables dans wrangler.toml :
#   ALLOWED_ORIGIN = "https://agervail.github.io,http://localhost:8080"
#   SITE_URL       = "https://agervail.github.io/eurorack-patches/"

npx wrangler deploy
```

Note l'URL déployée (`https://eurorack-patches.<ton-sous-domaine>.workers.dev`) :

- reporte-la dans le champ **Authorization callback URL** de l'OAuth App (étape 2) ;
- renseigne-la à l'étape 4.

## 4. Connecter le front au worker

Dans [`assets/config.js`](../assets/config.js) :

```js
window.EURORACK_CONFIG = {
  workerUrl: 'https://eurorack-patches.<ton-sous-domaine>.workers.dev',
  repoUrl: 'https://github.com/agervail/eurorack-patches',
};
```

Commit et push : le bouton « Se connecter avec GitHub » apparaît alors sur le site.

## 5. Autoriser des utilisateurs

**Settings → Collaborators → Add people**. Seuls les collaborateurs avec le rôle **Write** (ou
Maintain/Admin) peuvent sauvegarder ; les autres verront une page « Accès refusé » après login.
La consultation des patches reste publique.

## Vérification

1. Ouvre le site, clique sur **Nouveau patch** puis **Se connecter avec GitHub**.
2. Autorise l'OAuth App : tu dois revenir sur le site connecté avec ton login.
3. Compose un patch (modules + câbles) et sauvegarde : deux commits doivent apparaître dans
   l'historique du repo (`patches/<id>.json` et `patches/index.json`), à ton nom.
4. Recharge la page d'accueil : le patch apparaît (prévoir ~1 minute de déploiement Pages).

## Dépannage

- **Erreur CORS dans la console** : l'origine du site doit figurer dans `ALLOWED_ORIGIN`
  (wrangler.toml), sans `/` final, puis `npx wrangler deploy` à nouveau.
- **Le cookie de session n'est pas conservé** : le cookie de session utilise
  `SameSite=None; Secure`, ce qui exige du **HTTPS** partout (GitHub Pages et workers.dev le
  sont). En local, `wrangler dev` en HTTP ne permet pas de tester la session complète.
- **« Accès refusé » après login** : l'utilisateur n'est pas collaborateur avec droits d'écriture.
- **Le patch est créé mais n'apparaît pas en accueil** : l'index `patches/index.json` n'a pas pu
  être mis à jour (le message d'avertissement est renvoyé par l'API). Vérifier les logs
  `npx wrangler tail` ; le fichier du patch existe toujours et reste consultable via son URL.
- **Modifications non visibles** : GitHub Pages met environ une minute à déployer chaque push.
