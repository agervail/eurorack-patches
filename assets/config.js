/* Configuration du site. Renseigner workerUrl après déploiement du worker
 * (voir docs/DEPLOYMENT.md). Tant que workerUrl est vide, le site fonctionne
 * en lecture seule : consultation des patches, sans connexion ni sauvegarde.
 */
window.EURORACK_CONFIG = {
  workerUrl: 'https://eurorack-patches.eurorack-patches.workers.dev',
  repoUrl: 'https://github.com/agervail/eurorack-patches',
};
