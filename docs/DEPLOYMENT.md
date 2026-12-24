# Mise en service

Quatre étapes : activer GitHub Pages et son domaine, créer une OAuth App GitHub, déployer le
worker Cloudflare sur son domaine, puis renseigner son URL dans le front. Comptes requis : un
compte Cloudflare et les droits d'administration sur ce repo.

## 1. Activer GitHub Pages et le domaine du front

Sur GitHub : **Settings → Pages → Build and deployment → Source : "Deploy from a branch" →
Branch : `main` / `(root)` → Save**.

Le fichier [`CNAME`](../CNAME) à la racine contient :

```text
eurorack.astrocdl.com
```

Dans la zone DNS Cloudflare de `astrocdl.com`, créer l'enregistrement du front :

- **Type** : `CNAME` ;
- **Name** : `eurorack` ;
- **Target** : `agervail.github.io` ;
- **Proxy status** : **DNS only** pour simplifier la validation et le certificat GitHub Pages.

Le site sera disponible sur **https://eurorack.astrocdl.com/** après propagation DNS et déploiement
Pages. L'adresse **https://agervail.github.io/eurorack-patches/** reste utilisable pendant la
migration.

## 2. Créer ou mettre à jour l'OAuth App GitHub

1. Sur GitHub : **Settings → Developer settings → OAuth Apps**.
2. Utiliser ces URL :
   - **Application name** : `Eurorack Patches` ;
   - **Homepage URL** : `https://eurorack.astrocdl.com/` ;
   - **Authorization callback URL** : `https://eurorack-api.astrocdl.com/auth/callback`.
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

npx wrangler deploy
```

La configuration [`worker/wrangler.toml`](../worker/wrangler.toml) contient :

```toml
ALLOWED_ORIGIN = "https://eurorack.astrocdl.com,https://agervail.github.io,http://localhost:8080"
SITE_URL = "https://eurorack.astrocdl.com/"

[[routes]]
pattern = "eurorack-api.astrocdl.com"
custom_domain = true
```

Le déploiement crée le Custom Domain **https://eurorack-api.astrocdl.com**, son record DNS et son
certificat. L'ancienne origine GitHub Pages reste dans `ALLOWED_ORIGIN` pendant la migration.

## 4. Connecter le front au worker

Dans [`assets/config.js`](../assets/config.js) :

```js
window.EURORACK_CONFIG = {
  workerUrl: 'https://eurorack-api.astrocdl.com',
  repoUrl: 'https://github.com/agervail/eurorack-patches',
};
```

Commit et push : le bouton « Se connecter avec GitHub » apparaît alors sur le site.

## 5. Autoriser des utilisateurs

**Settings → Collaborators → Add people**. Seuls les collaborateurs avec le rôle **Write** (ou
Maintain/Admin) peuvent sauvegarder ; les autres verront une page « Accès refusé » après login.
La consultation des patches reste publique.

## Vérification

1. Ouvre **https://eurorack.astrocdl.com/new.html**, clique sur **Nouveau patch** puis sur
   **Se connecter avec GitHub**.
2. Autorise l'OAuth App : tu dois revenir sur le site connecté avec ton login, y compris dans
   Firefox avec sa protection contre le pistage activée.
3. Teste la déconnexion. Pour tester une sauvegarde réelle, compose un patch puis sauvegarde :
   deux commits doivent apparaître dans l'historique du repo (`patches/<id>.json` et
   `patches/index.json`), à ton nom.
4. Recharge la page d'accueil : le patch apparaît après le déploiement Pages.

## Dépannage

- **Erreur CORS dans la console** : l'origine exacte du site doit figurer dans `ALLOWED_ORIGIN`
  (wrangler.toml), sans `/` final, puis `npx wrangler deploy` à nouveau.
- **Le cookie de session n'est pas conservé** : le cookie utilise `SameSite=Lax; Secure; HttpOnly`.
  Le front et l'API doivent être sur le même site (`astrocdl.com`) et utiliser HTTPS. En local,
  `wrangler dev` en HTTP ne permet pas de tester la session complète.
- **« Accès refusé » après login** : l'utilisateur n'est pas collaborateur avec droits d'écriture.
- **Le callback GitHub échoue** : vérifier que l'Authorization callback URL de l'OAuth App est
  exactement `https://eurorack-api.astrocdl.com/auth/callback`.
- **Le patch est créé mais n'apparaît pas en accueil** : l'index `patches/index.json` n'a pas pu
  être mis à jour. Vérifier les logs `npx wrangler tail` ; le fichier du patch existe toujours.
- **Modifications non visibles** : GitHub Pages met environ une minute à déployer chaque push.
