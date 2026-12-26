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

L'app demande uniquement le scope `public_repo` (écrire les fichiers des patches dans ce repo
public). Le login et l'avatar sont lus via `GET /user`, qui retourne les informations publiques
sans scope supplémentaire. **Seuls les collaborateurs du repo avec droits d'écriture pourront se
connecter et sauvegarder** : le worker vérifie la permission à chaque connexion.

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
zone_name = "astrocdl.com"
custom_domain = true
```

`zone_name` indique explicitement la zone racine à Wrangler, qui ne doit pas confondre le sous-domaine
API avec la zone. Le déploiement crée le Custom Domain **https://eurorack-api.astrocdl.com**, son
record DNS et son certificat. L'ancienne origine GitHub Pages reste dans `ALLOWED_ORIGIN` pendant la
migration.

### Déploiement continu avec GitHub Actions

Le workflow [`.github/workflows/worker.yml`](../.github/workflows/worker.yml) exécute les tests sur
chaque PR. Sur `main`, il déploie le worker après la réussite des tests lorsque `worker/`,
`assets/modules.js`, `tests/` ou le workflow change. Les commits qui ajoutent seulement des patches
dans `patches/` ne provoquent donc pas de déploiement. Un déclenchement manuel reste possible depuis
l'onglet **Actions**.

#### 1. Créer le token Cloudflare

1. Dans le [dashboard Cloudflare](https://dash.cloudflare.com/), ouvre le menu de ton profil puis
   **Settings → Account settings → Access management → Account API tokens**.
2. Clique sur **Create token**. Dans **Permission policies**, ouvre le menu **Custom** et choisis
   **Edit Cloudflare Workers**, comme dans la
   [documentation officielle](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/).
3. Nomme le token `github-actions-eurorack-patches`.
4. Limite ses ressources au compte Cloudflare qui héberge le worker et à la zone `astrocdl.com`, qui
   porte le Custom Domain API. Ne laisse pas le token accessible à tous les comptes ou toutes les zones.
5. Vérifie le résumé, crée le token puis copie sa valeur immédiatement : elle n'est affichée qu'une
   seule fois. Ne la colle ni dans le repo, ni dans une issue ou une conversation.

Le modèle proposé par Cloudflare couvre le déploiement et les routes. Si tu crées les règles toi-même,
il faut au minimum le rôle **Editor** sur le worker existant et **Zone → Workers Routes → Write** sur
`astrocdl.com`, car `wrangler.toml` déclare le Custom Domain.

#### 2. Récupérer l'Account ID

Dans le dashboard Cloudflare, ouvre **Workers & Pages**, repère la section **Account Details** puis
clique sur le bouton de copie à côté d'**Account ID**. Tu peux aussi ouvrir la recherche avec
`Ctrl+K` ou `Cmd+K` et chercher `Copy account ID`. Voir
[Find account and zone IDs](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/).

#### 3. Créer les secrets dans GitHub

1. Ouvre le dépôt sur GitHub, puis **Settings → Secrets and variables → Actions**.
2. Dans l'onglet **Secrets**, clique sur **New repository secret**.
3. Crée une première entrée nommée exactement `CLOUDFLARE_API_TOKEN` et colle le token comme valeur.
4. Crée une seconde entrée nommée exactement `CLOUDFLARE_ACCOUNT_ID` avec l'Account ID comme valeur.

Voir aussi [Using secrets in GitHub Actions](https://docs.github.com/en/actions/security-guides/encrypted-secrets).
Elles sont chiffrées côté GitHub et ne sont écrites ni dans le workflow ni dans le repo. Les secrets
OAuth déjà enregistrés dans Cloudflare (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` et `SESSION_SECRET`) sont
conservés lors des déploiements : il ne faut pas les copier dans GitHub.

#### 4. Déployer

Ajoute les deux secrets **avant de merger la PR du workflow**. Le merge dans `main` déclenchera les
tests puis le déploiement. Tu peux aussi ouvrir **Actions → Worker CI/CD → Run workflow** en
sélectionnant `main`. En cas d'erreur d'authentification ou de permission, consulte le journal du job
**Deploy production** ; aucun déploiement n'a lieu si les tests échouent.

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

## Rollback

### Annuler un déploiement du worker

1. **Identifier la version à restaurer** : dans le dashboard Cloudflare, ouvre **Workers & Pages →
   eurorack-patches → Settings → Versions** (ou **Deployments** selon l'interface). Chaque déploiement
   y est listé avec son horodatage.
2. **Redéployer la version précédente** :
   ```bash
   cd worker
   # Lister les versions récentes
   npx wrangler versions list
   # Déployer une version précise (remplacer <version-id>)
   npx wrangler versions deploy <version-id>
   ```
   Ou directement depuis le dashboard : clique sur les **⋯** à côté de la version souhaitée puis
   **Redeploy**.
3. **En urgence, revenir au code précédent** : identifie le commit Git correspondant à la version
   stable, puis :
   ```bash
   git revert <commit-de-la-regression>
   git push origin main
   ```
   Le workflow GitHub Actions redéploiera automatiquement le worker depuis le code reverté.

### Révoquer les sessions en cas de compromission

Si le `SESSION_SECRET` est compromis, génère-en un nouveau et mets-le à jour :

```bash
npx wrangler secret put SESSION_SECRET   # nouvelle valeur : openssl rand -hex 32
```

Toutes les sessions existantes seront invalidées (le chiffrement AES-GCM échouera à la déchiffrement).
Les utilisateurs devront se reconnecter.

### Désactiver temporairement la sauvegarde

Pour mettre le site en lecture seule sans redéployer, ajoute dans `wrangler.toml` :

```toml
RL_PATCHES_LIMIT = "0"
```

puis `npx wrangler deploy`. Les sauvegardes retourneront une erreur 429. Pour réactiver, retire la
ligne et redéploie.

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
