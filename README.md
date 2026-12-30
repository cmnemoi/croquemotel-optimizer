# CroqueMotel Optimizer

[![CI](https://github.com/cmnemoi/croquemotel-optimizer/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/cmnemoi/croquemotel-optimizer/actions/workflows/ci.yml) [![Release](https://github.com/cmnemoi/croquemotel-optimizer/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/cmnemoi/croquemotel-optimizer/actions/workflows/release.yml) [![Couverture](https://codecov.io/gh/cmnemoi/croquemotel-optimizer/graph/badge.svg)](https://codecov.io/gh/cmnemoi/croquemotel-optimizer) [![Mutation](https://img.shields.io/endpoint?style=flat&url=https%3A%2F%2Fbadge-api.stryker-mutator.io%2Fgithub.com%2Fcmnemoi%2Fcroquemotel-optimizer%2Fmain)](https://dashboard.stryker-mutator.io/reports/github.com/cmnemoi/croquemotel-optimizer/main)

Un userscript Tampermonkey pour [CroqueMotel](https://croquemotel.eternaltwin.org/game) :
il place les clients de la file d'attente là où ils rapportent le plus, sur tout
leur séjour, et applique le plan si tu le confirmes.

## Installer

1. Installe l'extension [Tampermonkey](https://www.tampermonkey.net/).
2. Ouvre [la dernière version du script](https://github.com/cmnemoi/croquemotel-optimizer/releases/latest/download/croquemotel-optimizer.user.js) :
   Tampermonkey propose de l'installer.
3. Sur la page du jeu, un bouton « Optimiser » apparaît en bas à droite.

Tampermonkey propose ensuite seul chaque nouvelle version.

Avec la case « Répondre aux demandes de service tout seul », décochée par
défaut, le script sert le linge, les chaussures, etc. dès qu'une machine est
libre. Le talent « Boule de cristal » lui donne l'heure exacte des prochaines
demandes. Un onglet du jeu doit rester ouvert : fermé, rien n'est servi.

Le panneau compare aussi, à chaque ouverture, ses calculs avec ceux du
serveur. S'il affiche un écart, les règles du jeu ont changé : ne fais pas
confiance au plan.

## Diagnostiquer un calcul lent

Ouvre **Diagnostic du calcul** sous le plan, puis **Télécharger le diagnostic (.json)**
avant d’appliquer le plan. Le fichier reste sur ton appareil. Il contient la configuration
de jeu utilisée par le solveur, avec des alias pour les chambres et les clients,
les réglages et les mesures. Un résultat en cache conserve le calcul initial.

Depuis la racine du dépôt, lance `node tools/replay.ts croquemotel-diagnostic.json`
avec Node 24 pour comparer le plan et ses temps au calcul initial. Le rejeu utilise
le code local, sans réseau ni navigateur. La machine et le budget peuvent modifier
le résultat quand la recherche s’interrompt avant la preuve.

## Développer

- `npm test` : architecture, traçabilité de la spec, et chaque scénario métier
  sur deux drivers : `unit` (le core en mémoire) et `e2e` (le userscript dans
  le jeu d'un vrai serveur du remake, sous Chrome), ainsi que les tests de
  performance et de propriétés. La première fois, le remake est cloné et construit
  dans `.cache/` (quelques minutes).
- `npm run test:unit` : les tests unitaires (quelques secondes) ;
  `npm run test:e2e` : les scénarios sur le driver `e2e`.
- `npm run test:performance` : les garde-fous de performance seuls (temps CPU
  et qualité des plans, hôtels petit et maximal). Ils ont leur propre étape
  dans la CI à chaque PR.
- `npm run test:properties` : les tests de propriétés.
- `npm run test:coverage` : les tests unitaires avec la couverture de `src/`
  (rapport dans `coverage/lcov.info`, envoyé à Codecov par la CI).
- `npm run typecheck` : types.
- `npm run build` : construit `dist/croquemotel-optimizer.user.js`.
- `npm run test:mutation` : mutation testing (Stryker) ; à chaque push sur
  `main`, la campagne tourne à part et son rapport part au tableau de bord
  Stryker.
- `docs/specs/placement.md` : les règles ; `docs/plan.md` : les lots.

Les commits suivent [Conventional Commits](https://www.conventionalcommits.org/) :
release-please en tire la version et le `CHANGELOG.md`.

## Licence

Le code est sous licence [Apache-2.0](LICENSE).

Les règles et les tables du jeu qu'il reproduit (gains, poids de tirage,
effets) viennent de CroqueMotel, © Motion Twin, publiées dans les
[Motion Twin Web Games Archives](https://github.com/motion-twin/WebGamesArchives)
sous [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), et
du [remake d'Eternaltwin](https://gitlab.com/eternaltwin/croquemotel/croquemotel).
Elles restent sous leur propre licence.
