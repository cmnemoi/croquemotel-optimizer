# CroqueMotel Optimizer

Un userscript Tampermonkey pour [CroqueMotel](https://croquemotel.eternaltwin.org/game) :
il place les clients de la file d'attente là où ils rapportent le plus, sur tout
leur séjour, et applique le plan si tu le confirmes.

## Installer

```bash
npm ci
npm run build
```

Ouvre Tampermonkey, crée un nouveau script, et colle le contenu de
`dist/croquemotel-optimizer.user.js`. Sur la page du jeu, un bouton
« Optimiser » apparaît en bas à droite.

Le panneau compare aussi, à chaque ouverture, ses calculs avec ceux du
serveur. S'il affiche un écart, les règles du jeu ont changé : ne fais pas
confiance au plan.

## Développer

- `npm test` : architecture, traçabilité de la spec, scénarios métier.
- `npm run typecheck` : types.
- `npm run test:mutation` : mutation testing (Stryker).
- `docs/specs/placement.md` : les règles ; `docs/plan.md` : les lots.
