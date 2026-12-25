# Instructions pour les agents

## CI et livraison sur `main`

Sauf indication contraire de l’utilisateur, une pull request peut être mergée sur `main` après que l’agent a surveillé sa CI et vérifié que tous les checks requis sont terminés avec succès. Utiliser de préférence un merge en squash, puis surveiller les workflows déclenchés par le merge et rendre compte de leur résultat.

Ne pas merger si un check requis échoue ou est encore en attente.
