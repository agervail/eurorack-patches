# 🎛️ Eurorack Patches

Site statique (GitHub Pages) pour **sauvegarder et consulter les patches** créés sur mon synthé
modulaire Eurorack. Chaque patch est enregistré sous forme de **fichier JSON dans ce repo**
(dossier [`patches/`](patches/)), avec une interface qui affiche les **vrais modules** du rack :
panneaux, potentiomètres et câblage des entrées/sorties.

## Modules supportés

| Module | Type | HP |
| --- | --- | --- |
| Behringer BRAINS | Oscillateur multi-moteurs (24 moteurs, OLED) | 16 |
| Behringer 1036 SAMPLE & HOLD | Double sample & hold, tensions aléatoires et horloges VCO (ARP 2500) | 16 |
| Behringer 140 DUAL ENVELOPE / LFO | 2 enveloppes ADSR + LFO 5 formes d'onde (System 100M) | 16 |
| Behringer SURGES | Filtre multimode HP/BP/LP 2 ou 4 pôles (type Ripples) | 8 |
| Behringer SKIES | Processeur granulaire stéréo (type Clouds) | 18 |
| Behringer ABACUS | Analogue music computer (rise/fall, cycling, SUM/OR/INV) | 20 |
| Behringer 305 EQ / MIXER / OUTPUT | EQ 4 bandes, mixeur stéréo, oscillateur et sortie casque | 24 |
| Behringer FOUR PLAY | Quadruple VCA et mixeur | 12 |
| Erica Synths PICO DSP | Multi-effets stéréo numérique (8 effets) | 3 |

Les contrôles et jacks affichés reprennent les façades réelles des modules (d'après les guides de
démarrage rapide des fabricants). Les photos de façade sont stockées dans
[`assets/modules/`](assets/modules/) et proviennent des pages produits officielles Behringer et
Erica Synths. La définition se trouve dans [`assets/modules.js`](assets/modules.js) : ajouter un
module = ajouter une entrée dans ce fichier et dans la disposition par défaut.

## Fonctionnalités

- **Consultation libre** : liste des patches, rack en lecture seule avec câbles colorés, liste du
  câblage et réglages de chaque module.
- **Création de patch réservée aux collaborateurs** : connexion par **compte GitHub** (OAuth), le
  worker vérifie que l'utilisateur a les droits d'écriture sur le repo, puis commit le fichier du
  patch **au nom de l'utilisateur connecté**.
- **Éditeur de rack** : les 9 modules sont présents par défaut sur deux lignes, avec photos de
  façade. Glisser-déposer ou flèches pour changer leur ordre et leur ligne ; la disposition est
  sauvegardée dans le patch. Ajout d'exemplaires supplémentaires, réglages des potentiomètres à la
  souris (glisser verticalement, double-clic = valeur par défaut), câblage en cliquant sur une sortie
  puis une entrée, suppression d'un câble en cliquant dessus.
- **Export JSON** de secours quand la sauvegarde en ligne n'est pas configurée.

## Architecture

```
index.html / new.html / patch.html   Pages statiques (GitHub Pages)
assets/                              CSS, données des modules, moteur de rack, scripts des pages
patches/                             Un fichier JSON par patch + index.json (liste pour l'accueil)
worker/                              Cloudflare Worker : OAuth GitHub + commits via l'API GitHub
docs/DEPLOYMENT.md                   Mise en service (Pages, OAuth App, worker, secrets)
```

Le front est 100 % statique. La sauvegarde passe par le worker, car un token GitHub ne peut pas
être stocké dans du JavaScript côté client. Le token OAuth de l'utilisateur est chiffré (AES-GCM)
dans un cookie `HttpOnly` et n'est jamais exposé au navigateur.

## Format d'un patch

```json
{
  "format": 1,
  "id": "20250101-120000-a1b2c3",
  "name": "Nuages granuleux",
  "description": "BRAINS vers SKIES, enveloppe 140 sur la densité…",
  "author": "agervail",
  "createdAt": "2025-01-01T12:00:00.000Z",
  "modules": [
    { "instanceId": "m1", "moduleId": "brains", "name": "BRAINS", "row": 0, "controls": { "freq": 50 } }
  ],
  "connections": [
    { "from": { "module": "m1", "jack": "out1" }, "to": { "module": "m2", "jack": "inL" }, "color": "#e6194b" }
  ]
}
```

La propriété optionnelle `row` vaut `0` pour la ligne du haut et `1` pour celle du bas. L'ordre du
tableau `modules` donne l'ordre dans chaque ligne. Les anciens patches sans `row` restent lisibles et
sont répartis automatiquement sur deux lignes.

## Développement local

```bash
# Front (depuis la racine du repo)
python3 -m http.server 8080
# puis http://localhost:8080

# Worker (dans worker/, nécessite wrangler et les secrets configurés)
npx wrangler dev
```

## Mise en service

Voir **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** : activation de GitHub Pages, création de
l'OAuth App GitHub, déploiement du worker Cloudflare et configuration de `assets/config.js`.
