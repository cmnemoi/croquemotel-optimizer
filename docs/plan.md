# Plan d'implémentation

Ce plan découpe `docs/specs/placement.md` en lots. Chaque lot se termine par
un état vert, poussé sur `main`.

## Règles communes à tous les lots

- Une règle de la spec à la fois : test rouge (pour la bonne raison), code
  minimal, vert, refactoring, commit.
- Avant et après chaque règle : `npm test` et `npm run typecheck`.
- Chaque test et chaque code cite son ID avec `@spec`. Quand une règle devient
  verte, son ID sort de la liste « en attente » (`trace.pending-shrinks`).
- Les scénarios passent par le DSL métier. Un test direct est permis seulement
  pour un value object ou un outil (architecture, traçabilité).
- Le skill `micro-design` s'applique à tout code écrit ou modifié.
- AGENTS.md demande de livrer le plus tôt possible : le userscript utilisable
  arrive au lot 5, avant les règles avancées.

---

## Lot 1 — Outillage, architecture, traçabilité ✅

**But.** Le dépôt refuse tout seul une erreur d'architecture et une règle sans
test ou sans code.

**IDs.** `arch.core-is-isolated`, `arch.domain-does-not-know-application`,
`trace.every-id-has-code-and-test`, `trace.no-unknown-id`,
`trace.pending-shrinks`.

**Étapes.**
1. ✅ TypeScript 5.9, `node:test` (TypeScript exécuté directement par Node),
   `dependency-cruiser`. Tests d'architecture avec un fixture qui viole chaque
   règle.
2. ✅ Fonctions pures de traçabilité dans `tools/traceability.ts` : lire les
   `{#id}` de la spec, lire les `@spec` d'un ensemble de fichiers, calculer
   les IDs sans test, sans code, inconnus, et les IDs « en attente » déjà
   couverts. Testées sur des exemples en mémoire (faute de frappe, ID couvert
   seulement par un test, etc.).
3. ✅ Test de traçabilité réel sur le dépôt, avec `test/traceability/pending-ids.txt`
   qui liste tous les IDs pas encore faits.

**Fichiers.** `architecture.config.ts`, `tsconfig.core.json`,
`tools/`, `test/architecture/`, `test/traceability/`.

**Fini quand.** `npm test` échoue si : le core importe l'infrastructure ou un
paquet, le core utilise `window`, un ID n'a pas de test ou de code, un `@spec`
désigne un ID inconnu, ou un ID couvert reste « en attente ».

**Commits.** 1 par étape.

---

## Lot 2 — Évaluer un hôtel ✅

**But.** Pour une photo donnée, le core calcule la satisfaction et le gain de
chaque client logé, exactement comme le serveur. C'est la base de tout le
reste, et c'est aussi le contrôle `oracle.compare`.

**IDs.** `value.*`, `satisfaction.*`, `isolation.*`, `hysteria.*`, `gain.*`.

**Étapes.**
1. Value objects un par un : `Satisfaction`, `RawScore`, `Money`, `Tokens`,
   `Damage`, `RoomLevel`, `Probability`, `Effects`. Tests directs sur les
   bornes (B) et la lecture du masque de bits (I).
2. Modèle de la photo dans `core/domain` : `HotelSnapshot`, `Bedroom`,
   `Guest`, `GuestFamily`, `Equipment`. Seulement les champs que les règles
   lisent.
3. Premier scénario du DSL et driver `in-memory` :
   - `hotel.hasBedroom(alias, { floor, position, level?, damages?, equipment? })`
   - `hotel.hasLodgedGuest(alias, { room, family?, likes?, dislikes?, emits?, vip? … })`
   - `hotel.hasResearch({ … })`, `hotel.atLevel(n)`
   - `hotel.thenSatisfactionIs(alias, n)`, `hotel.thenNightGainIs(alias, n)`
   - Le cas d'usage `assessHotel(snapshot)` dans `core/application`.
4. Règles `satisfaction.*` dans l'ordre de la spec : base, goûts, voisins en
   croix, Fantôme, Zombie, VIP, bonus, dégâts, borne. Un scénario par cas
   ZOMBIES.
5. `isolation.*`, puis `hysteria.*` (seuil, cascade, malus, pas elle-même).
6. `gain.*` : facteur, niveau de chambre (cas 41,999 → 42), Blob, maîtrise,
   Lit de diamants, Colis suspect.

**Fichiers.** `src/core/domain/values/`, `src/core/domain/satisfaction.ts`,
`src/core/domain/gain.ts`, `src/core/application/assess-hotel.ts`,
`test/dsl/`, `test/drivers/in-memory/`, `test/scenarios/assess-hotel/`.

**Fini quand.** Tous les cas ZOMBIES de ces IDs sont verts. Le test
« le core compile sans API du navigateur » n'est plus marqué « à faire ».

**Commits.** 1 par value object, puis 1 par règle.

---

## Lot 3 — Proposer et appliquer un plan ✅

**But.** Le core propose le meilleur placement de la file et l'applique par
le port `HotelGateway`.

**IDs.** `stay.payments`, `objective.*`, `room.*`, `collect.always`,
`assign.*`, `search.exact-first`, `search.deterministic`, `plan.ordered`,
`apply.stale-check`, `apply.sequential`, `apply.stop-on-failure`.

**Fait.** Branch and bound amorcé par un plan glouton ; comparaison à une
force brute sur 200 hôtels aléatoires (graine fixe) ; rejeu de chaque plan sur
une passerelle en mémoire qui refuse comme le serveur ; plan périmé recalculé ;
arrêt au premier refus.

---

## Lot 4 — Modèle objet riche et mutation testing ✅

**But.** Le domaine devient un modèle objet : chaque objet porte son
comportement. Aucun comportement ne change : c'est un pur refactoring, fait
seulement sur du vert, testé par les scénarios existants.

**Étapes.**
1. Mutation testing avec Stryker : mesure de départ sur `src/core`.
2. Value objects du temps de jeu : `GameHour`, `GameDay` (fin du `dayOf`
   isolé, heure de départ à 10 h nommée).
3. `Money` : addition, multiplication, comparaison, somme, tolérance d'égalité.
4. `Stay` : séjour en file ou en chambre, paiements restants.
5. `Guest` et `Bedroom` deviennent des classes : `isCrossNeighbourOf`,
   `isIsolated`, `acceptsGuestAt`, `withGuest`, etc.
6. `Hotel` devient l'agrégat : voisins d'une chambre, chambres libres,
   `after(action)`, description pour le contrôle de plan périmé.
7. `Action` devient polymorphe : `CollectAction`, `AssignAction`, chacune sait
   s'appliquer à un `Hotel` et se décrire.
8. `Outcome.isBetterThan(other)`.
9. Mutation testing : même score ou mieux qu'à l'étape 1 ; les mutants
   survivants sont listés et traités.

**Fini quand.** Tous les tests restent verts à chaque étape, et le score de
mutation n'a pas baissé.

**Bilan.** Score de mutation : 82 % au départ, 91,8 % à la fin
(`npm run test:mutation`). Nombres fondamentaux `Integer` et `Real`
(ensembles composables), `HotelLevel`, comptes entiers vérifiés dans la photo.
Survivants acceptés : libellés des messages d'erreur ; élagage et borne de la
recherche (vitesse seulement, couverts par le test de budget du lot 8) ;
mutants équivalents (`× 1` de la joie du Zombie, limite exacte de tolérance
de `Money`).

---

## Lot 5 — Première version en jeu ✅

**But.** Le joueur installe le userscript. Il clique sur « Optimiser » et voit
où placer les clients de la file. Il peut appliquer le plan.

**IDs.** `snapshot.*`, `read.*`, `oracle.*`, `panel.open`, `panel.content`,
`apply.confirm`, `apply.single-run`, `apply.refresh`.

**Étapes.**
1. Adaptateur `infrastructure/croquemotel` :
   - lecture de `/api/hotel` et `/api/research/bonuses` vers le `Hotel` ;
     conversion des dates par `gameTime`, jamais par l'horloge du navigateur ;
   - test I 🔥 sur un JSON réel anonymisé, enregistré une fois depuis ta
     partie ;
   - exécution de `collect` et `assign` ;
   - `read.fail-loudly`, `read.unknown-data`.
2. `oracle.compare` et `oracle.show-gaps` : comparaison avec
   `room.satisfaction` et `room.gain`.
3. Userscript : en-tête Tampermonkey, bouton, panneau, composition. Build avec
   `esbuild` vers `dist/croquemotel-optimizer.user.js`.
4. Vérification manuelle dans ton navigateur : l'oracle ne montre aucun écart
   sur ta vraie partie.

Les règles d'interface (`panel.*`, `apply.confirm`, `apply.single-run`,
`apply.refresh`) restent « en attente » jusqu'au driver `userscript` du lot 6.

**Fini quand.** Tu installes le fichier dans Tampermonkey, tu obtiens un plan
pour ta file, et le panneau n'affiche aucun écart avec le serveur.

**Bilan.** Sur le JSON réel de la partie, le core retrouve exactement la
satisfaction et le gain du serveur. Injecté dans le jeu, le panneau n'affiche
aucun écart. Recherche encore sur le fil principal, budget fixe de 2 s : le
Web Worker et les réglages arrivent au lot 8.

**Risques.**
- Le panneau peut gêner l'interface du jeu : position fixe, repliable.
- Le jeu ne voit pas nos appels : `apply.refresh` utilise le store Nuxt
  s'il est accessible, sinon recharge la page.

---

## Lot 5 bis — CI et CD ✅

**But.** Chaque push sur `main` est vérifié ; chaque release publie le
userscript, et Tampermonkey se met à jour seul.

**IDs.** `ci.main`, `cd.release`, `cd.userscript-asset`, `cd.auto-update`.

**Fait.** GitHub Actions (types, tests, build) ; release-please (version et
`CHANGELOG.md` tirés des commits conventionnels) ; le userscript est attaché à
chaque release, et son en-tête pointe vers la dernière release. Licence
Apache-2.0.

---

## Lot 6 — Drivers profonds ✅

**Bilan.** `npm test` enregistre chaque scénario une fois par driver :
`unit` (le core en mémoire) et `e2e` (le userscript dans le vrai jeu, sous
Chrome, contre un vrai serveur du remake). Le remake est
préparé une fois (`--test-global-setup`) ; chaque fichier de test a son bac à
sable (port et base à lui) et son Chrome. Les règles du panneau ont enfin leurs
scénarios.

**But.** Les mêmes scénarios tournent contre un vrai serveur du remake et dans
un vrai navigateur, à chaque push.

**IDs.** `ci.main`, `ci.deep-cache`.

**Étapes.**
1. Script `test/deep/remake.ts` : clone du remake au commit fixé dans
   `.cache/`, `npm ci`, build si absent, base jetable (outils du remake),
   serveur avec `DEV_AUTH=1`.
2. Driver `croquemotel` : `hotel.has…` écrit en base du bac à sable ; les
   actions et les lectures passent par le vrai `HotelGateway` HTTP ; les
   assertions de satisfaction lisent la valeur du serveur.
3. Driver `userscript` : Playwright ouvre le jeu local avec le userscript
   injecté ; il clique sur « Optimiser », lit le panneau, clique sur
   « Appliquer ».
4. `npm run test:deep` : lance les scénarios des lots 2, 3 et 5 sur les deux
   drivers.
5. Ajouter `npm run test:deep` au workflow de CI, avec cache du build du
   remake.

**Fini quand.** Un push sur `main` lance tout, et les trois drivers sont
verts sur les mêmes scénarios.

**Risques.**
- Le schéma de base du remake change : le commit fixé protège ; on le monte à
  la main.
- Un scénario du DSL ne se traduit pas sur un driver : on corrige le DSL, pas
  le scénario.

**Commits.** 1 par étape.

---

## Lot 7 — Séjour complet, départs, équipements, objets ✅

**Bilan.** Le plan voit tout le séjour, nuit par nuit : à chaque minuit les
objets de nuit agissent (Matelalala, Feux d'artifice), puis le client paie ; le
départ paie avec la dernière satisfaction. La valeur du plan retire les coûts
de départ (réparations, destruction, Bombe, Pyromane) et ajoute ce que les
objets rapportent ou évitent : objet oublié moyen de l'Armoire labyrinthique,
réparations évitées par le Vitaclou. Tous les objets valent leur prix du
Supermarché, au taux C€/jeton que le joueur règle dans le panneau. Une passe
gloutonne, après la recherche exacte des placements, pose les équipements et
utilise Cadeaux et Vitaclous.

**But.** Le plan pose les équipements et utilise les objets, et il compte les
coûts de départ.

**IDs.** `stay.night-items-before-payment`, `stay.departure-payment`,
`departure.*`, `item.*`, `equip.*`, `objective.instant-t`,
`objective.known-consequences`, `panel.departure-costs`, `panel.use-label`,
`panel.token-rate`.

**Étapes.**
1. ✅ Séjour nuit par nuit : chaque minuit applique les objets de nuit, puis
   paie ; le départ paie avec l'état de la dernière minuit.
2. ✅ `departure.repair-cost`, `departure.destruction-cost`,
   `departure.zero-satisfaction`, `departure.bomb`, `departure.pyromaniac`.
3. ✅ `item.value`, `item.expected-drop`.
4. ✅ `equip.*` dans l'ordre de la spec, avec le cas 🔥 de l'Hystérique calmée.
5. ✅ `item.present`, `item.mattress`, `item.fireworks`, `item.wallet`,
   `item.cupboard`, `item.repair-kit`, `item.isolation`.
6. ✅ Adaptateur : actions `equip` et `use`.
7. ✅ Panneau : coûts de départ prévus ; réglage « Valeur d'un jeton »
   (`panel.token-rate`, gardé d'une visite à l'autre). Le budget de temps et
   le plafond de déménagements (`panel.settings`) passent au lot 8.

**Fini quand.** Tous les cas ZOMBIES de ces IDs sont verts sur les deux
drivers.

**Limites connues.**
- La passe gloutonne n'est pas une recherche exacte : avec un équipement ou un
  objet en stock, seuls les placements sont garantis optimaux. Le lot 9 rend
  la pose exacte.
- Elle ignore le budget de temps, qui lui garde 15 % : 0,15 à 0,3 s sur
  l'hôtel maximal depuis le lot 8 (5,5 s avant).
- Pendant le séjour simulé, l'hôtel est figé : pas de nouvel arrivant, et un
  client parti reste compté comme voisin.
- Le Pyromane compte un incendie probable (espérance), pas un tirage.
- Un objet ramassé n'entre pas encore dans l'inventaire du plan
  (`collect.always` 🔥).
- La valeur d'un objet dépend du taux C€/jeton choisi par le joueur : c'est une
  estimation, pas un prix du jeu.

**Risque.** La recherche exacte ralentit avec les objets : elle bascule sur la
recherche approchée du lot 8 ; d'ici là, le budget arrête la recherche et le
plan est marqué « meilleur trouvé ».

---

## Lot 8 — Déménagements et grands hôtels ✅

**But.** Le plan déménage des clients, et il reste rapide sur un hôtel
maximal.

**IDs.** `move.*`, `plan.cycle-buffer`, `search.fallback`, `search.budget`,
`search.in-worker`, `panel.settings`.

**Étapes.**
1. ✅ Évaluation incrémentale : un mouvement ne recalcule que la chambre, ses
   quatre voisins et les Hystériques. Refactoring livré seul, avant les
   déménagements : il accélère déjà les placements et la pose des
   équipements, qui dépassent le budget sur l'hôtel maximal. Sur trois
   hôtels maximaux synthétiques (≈ 140 logés, 15 en file, 25 objets), la pose
   gloutonne passe de 3–5,5 s à 0,5–1 s, et la recherche exacte explore 8 à
   10 fois plus de nœuds dans son budget. Un test compare, sur 300 hôtels
   aléatoires chargés, l'évaluation gardée d'action en action à la simulation
   complète nuit par nuit (`test/support/reference-stays.ts`).
2. ✅ `move.not-last-day`, `move.free-destination`, `move.sets-penalty`,
   `move.staff-follows`, `move.cap`, `move.worth-for-neighbors`. Après la
   recherche exacte des placements, une passe gloutonne propose des
   déménagements (avec, au besoin, un client de la file dans la chambre
   libérée), puis une recherche exacte sur « où finit chaque client » tente
   de le prouver avec le reste du budget. Sa borne supérieure plafonne la
   satisfaction de chaque client d'après ce qui peut encore changer autour
   de lui ; elle corrige au passage deux trous de la borne des placements
   (objets de nuit, Armoire). Mesures : un 2×4 est prouvé en ≈ 1,8 s ; dès
   8 clients déplaçables, la preuve ne finit pas dans les 2 s et le panneau
   dit « déménagements au mieux » ; sur un 5×10 (≈ 30 logés), la valeur du
   plan double grâce aux déménagements. Sur l'hôtel maximal, la recherche
   des placements épuise le budget : pas de déménagement avant la recherche
   tabou. Le plafond de 10 déménagements est une option de la recherche ;
   son réglage arrive avec l'étape 6.
3. ✅ `plan.cycle-buffer` : cycles par une chambre tampon (un déménagement de
   plus, compté dans le plafond).
4. ✅ Recherche tabou avec perturbations, graine fixe (`search.fallback`).
   Elle tourne avant la recherche exacte, qui part de son plan pour tenter
   la preuve : un bon plan de départ coupe plus de branches, et les petits
   hôtels restent prouvés. Elle remplace la passe gloutonne des
   déménagements. Sur 200 petits hôtels, elle seule trouve l'optimum 197
   fois (le glouton : 125). Sur les trois hôtels maximaux, la valeur du plan
   gagne 30 % (9 000 à 10 300 contre 6 300 à 7 700), dix déménagements
   compris ; sur un 3×7, ≈ 45 % ; sur un 5×10, autant que l'ancienne passe
   gloutonne suivie de la recherche exacte.
5. ✅ `search.budget` : test sur l'hôtel maximal. La recherche des
   placements et celle du colis s'arrêtent à 85 % du budget, pour laisser
   finir la pose des équipements. Celle-ci garde d'un tour à l'autre le gain
   des poses que le dernier équipement ne touche pas (sauf près d'une
   Hystérique) : sur l'hôtel maximal, elle passe de 0,5–0,9 s à
   0,15–0,3 s. L'hôtel maximal répond en ≈ 1,9 s de calcul pour 2 s de
   budget ; le test mesure le temps de calcul du fil, pas l'horloge, pour ne
   pas dépendre de la charge de la machine.
6. ✅ Web Worker dans le userscript (`search.in-worker`) : la page envoie
   au worker les réponses du jeu qu'elle a lues, il en refait l'hôtel, vérifie
   que c'est le même, cherche et renvoie le plan en données simples. Le
   worker est inclus dans le fichier du userscript. Si le navigateur le
   refuse, s'il échoue ou se tait, la page cherche elle-même. ✅ Réglages du
   budget (0,5 à 60 s, 2 s par défaut) et du plafond de déménagements (10
   par défaut), gardés dans le `localStorage` comme le taux du jeton.
   Changer le plafond fait refaire le plan au lieu de reprendre celui du
   cache.
7. ✅ Adaptateur : action `move` (`POST /api/guest/move`), livrée avec
   l'étape 2.

**Fini quand.** L'hôtel maximal donne un plan dans le budget + 200 ms, et la
liste « en attente » est vide.

**Bilan.** Fini : l'hôtel maximal répond en ≈ 1,9 s pour 2 s de budget, la
liste « en attente » est vide. Le plan déménage des clients, cycles compris,
et la recherche tabou donne un bien meilleur plan aux grands hôtels.

**Limites connues.**
- Au-delà d'une dizaine de clients déplaçables, les déménagements ne sont
  plus prouvés optimaux : le panneau le dit.
- La recherche tabou tire ses changements au hasard (graine fixe) : d'un
  budget à l'autre, ou d'une machine plus lente à une plus rapide, le plan
  d'un grand hôtel peut changer.
- La pose des équipements reste gloutonne (lot 9).
- Le Worker relit l'hôtel dans les dernières réponses du jeu : si deux
  calculs se croisent, le second peut tomber sur l'hôtel de l'autre ; le
  worker refuse alors et la page cherche elle-même.

---

## Lot 8 bis — Une seule recherche, une preuve minimale ✅

**But.** Le panneau répond à une seule question : le plan est-il optimal ?
Oui seulement quand c'est prouvé, sinon « meilleur plan trouvé ». La
machinerie de preuve du lot 8 (branch and bound, bornes supérieures, quatre
niveaux d'optimalité) disparaît : elle ne finissait que sur de petits hôtels
sans objet (aucun des 200 hôtels chargés 3×4 prouvé en 3 s), et dès un 3×5
la recherche tabou seule trouvait la même valeur.

**IDs.** `search.exact-first` (réécrit : énumération des petits hôtels),
`search.fallback`, `search.equipment-not-guaranteed` (devenu
`search.whole-proof`), `panel.search-status`
(deux statuts).

**Étapes.**
1. ✅ Spec et panneau : deux statuts, « Plan optimal » et « Meilleur plan
   trouvé, sans garantie qu'il soit optimal ». `Optimality` devient
   `"proven" | "best-found"`.
2. ✅ Preuve minimale : au plus 50 000 dispositions (≈ 25 µs chacune, soit
   ≈ 1,1 s au seuil), comptées avant de chercher, et un inventaire vide →
   le plan les essaie toutes, déménagements compris, et se dit optimal s'il
   finit dans le budget. L'énumération passe après la recherche tabou et
   part de son plan : si elle déborde sur une machine lente, le plan de la
   tabou reste.
3. ✅ Suppression du branch and bound des placements et des déménagements,
   de `upperBound`, `satisfactionCeiling`, `wardrobeCeilingOf` et de leur
   test : 80 lignes de moins au total.
4. ✅ Quatre recherches tabou, chacune avec ses tirages, au lieu d'une : la
   tabou seule retrouve la force brute sur les 200 petits hôtels (197 avec
   une seule), en ≈ 0,1 à 0,25 s sur un 2×4.

**Mesures** (budget 2 s, hôtels synthétiques à 70 % logés, 3 en file).

| Hôtel | Lot 8 | Lot 8 bis |
|---|---|---|
| 2×4 #1 | 396 | 384 (−3 %) |
| 2×4 #2 | 279, prouvé | 279 |
| 3×5 #1 / #2 | 691 / 1005 | 743 / 1005 |
| 3×7 #1 / #2 | 1258 / 1303 | 1258 / 1347 |
| 5×10 #1 / #2 | 3270 / 3609 | 3270 / 3609 |

**Limites connues.**
- Un 2×4 avec 4 clients déplaçables et 3 en file compte 122 640
  dispositions : au-dessus du seuil, il n'est plus prouvé, et la tabou peut
  y perdre quelques pour cent (−3 % sur le #1).
- Avec un inventaire, aucun plan n'est jamais « optimal » (lot 9).

## Lot 9 — Équipements dans la recherche locale ✅

**But.** Le glouton laisse du gain d'équipement sur la table, faute de voir
les paires (une cliente qui partirait à 0 a besoin de deux objets pour
remonter ; un seul ne rapporte rien et coûte) et faute de pouvoir reprendre
un objet posé trop tôt. Pas de preuve : un plan avec un inventaire reste
« meilleur plan trouvé ».

**IDs.** `equip.local-search` (nouveau), `equip.greedy` (devient le point de
départ), `search.budget` (partage du temps).

**Étapes.**
1. ✅ Spec, plan, scénario de la paire et test de propriété contre une force
   brute des poses sur les mêmes placements, avec deux à quatre objets en
   stock : le glouton seul la retrouve 194 fois sur 200.
2. ✅ `Outcome.rearrangedTo` : une issue dont on change les poses d'une
   chambre sans rejouer le plan, les objets consommés recomptés.
3. ✅ Recherche tabou des poses sur les vraies valeurs : poser un objet ou
   une paire, ne plus en poser un, le remplacer ; l'objet vient du stock ou
   d'une autre chambre. Seule, elle n'apporte rien sur les grands hôtels :
   une chambre tirée au hasard parmi 147, un changement par pas, ne
   retrouve pas les réallocations en chaîne.
4. ✅ Table des gains, chambre par chambre, de chaque équipement et de
   chaque paire (≈ 80 ms pour 1 500 poses), et recherche locale itérée sur
   la table, où une chambre reprend l'objet qui lui manque à celle qui en
   tire le moins. Mesurée contre un solveur exact (HiGHS) du même modèle,
   sans cadeaux ni effets entre chambres : égale ou mieux sur 5 hôtels sur
   9, à 3,3 % au plus sur les 4 autres. Ses poses,
   complétées par le glouton, puis polies par la tabou, remplacent le
   glouton quand elles valent plus.
5. ✅ Partage du budget : les placements s'arrêtent à 85 % de la part de
   recherche quand le stock a de quoi poser, le reste va aux poses ; sans
   stock, rien ne change. Le second glouton s'arrête au budget.

**Mesures.** Gain des équipements sur les mêmes placements (hôtels
synthétiques 7×21, 95 % logés, 15 en file), glouton → lot 9, et poses
exactes du solveur pour repère :

| Hôtel | 10 objets | 25 objets | 40 objets |
|---|---|---|---|
| #1 | 1361 → 1554 (exact 1554) | 2638 → 2847 (2875) | 3589 → 3910 (3930) |
| #2 | 1295 → 1509 (1509) | 2575 → 2716 (2557) | 4090 → 4090 (3878) |
| #3 | 1353 → 1628 (1598) | 2602 → 3256 (3279) | 4115 → 4298 (4443) |

Plan complet en 1,7 s, 18 hôtels 7×21 (6 graines × 10, 25, 40 objets) :
+0,75 % en moyenne, de −1,1 % à +3,5 %. Les pertes viennent des placements,
qui ont moins de temps : l'ancien glouton débordait du budget (1,73 à
1,90 s), le lot 9 le tient (1,70 s). Hôtels sans stock : inchangés.

**Limites connues.**
- La table ignore ce qu'un équipement fait aux voisins (Hystériques
  calmées, Caisson d'isolation) : la tabou sur les vraies valeurs et le
  glouton le rattrapent, sans garantie.
- La tabou sur les vraies valeurs n'apporte presque plus rien après la
  table ; elle reste pour les cadeaux, les kits et les effets entre
  chambres.

## Lot 10 — Petites attentions ✅

**But.** Un larbin libre dans le hall ne rapporte rien. Envoyé chez un
client, il coûte 10 C€ et réussit 4 fois sur 10 : +1 de satisfaction pour
le reste du séjour. Le plan dit chez qui l'envoyer, en valeur moyenne.

**IDs.** `attend.expected-value`, `attend.too-late`, `attend.idle-staff`,
`attend.best-expected`, `attend.ongoing`, `snapshot.staff`, `apply.attend`,
`panel.attend-label`, `plan.ordered` et `search.equipment-not-guaranteed`
(étendus, devenu `search.whole-proof`), `snapshot.research-bonuses` (trois talents).

**Étapes.**
1. Spec, plan, scénarios rouges.
2. Domaine : les talents d'attention, les larbins libres de l'hôtel, l'heure
   de fin d'une attention portée par le client (elle le suit s'il
   déménage), l'action `attend`. Le séjour d'un client attendu est calculé
   deux fois, sans et avec le +1 à partir des paiements qui suivent la fin ;
   sa ligne mélange les deux selon la chance, et l'action coûte son prix.
3. Recherche : après les poses, la valeur moyenne de chaque attention
   possible, chacune seule ; les n meilleures si elles rapportent.
4. Photo (larbins libres, attentions en cours, talents), envoi par
   `/api/staff/assign`, driver en mémoire et bac à sable e2e.
5. Panneau : « Petites attentions pour Alice, chambre 101 (+4 C€ en
   moyenne) ».

**Fini quand** les scénarios passent sur les deux drivers et que le plus
gros hôtel, avec des larbins libres, tient dans le budget.

**Mesures.**
- Le plus gros hôtel avec 10 larbins libres tient dans le budget : 1,9 s
  de calcul pour 2 s.
- Une attention coûte 10 C€ et ne rapporte qu'en moyenne (4 chances sur
  10). Elle n'est rentable que sur un séjour long, à satisfaction moyenne
  ou haute sans être au plafond :

  | Séjour | Bonus | Gain moyen |
  |---|---|---|
  | 1 nuit | 6 | −2 C€ |
  | 3 nuits | 6 | +6 C€ |
  | 5 nuits | 6 | +14 C€ |
  | 5 nuits | 3 | +2 C€ |
  | n'importe lequel | 9 | −10 C€ |

- Sur l'hôtel réel de la fixture, les 4 clients éligibles partent dans
  2 nuits au plus : aucune attention n'est proposée (gains de −10 à
  −7,6 C€).
- Sur l'hôtel maximal généré, tous les clients sont à satisfaction 0
  (bornée), où le +1 ne change rien : aucune attention non plus.
- Un larbin libre empêche toujours de dire « optimal », comme un stock
  non vide.

## Lot 11 — Réparations par les larbins ✅

**But.** Une chambre abîmée coûte 1 point de satisfaction par dégât (2 pour
un VIP) à tout son séjour. Un larbin libre la répare en 2 min 30 par point.
Le plan dit quelles chambres réparer avant d'y placer un client, et
l'application se fait en deux temps : les réparations partent, le
placement attend le plan suivant.

**IDs.** `repair.value`, `repair.before-midnight`, `repair.idle-staff`,
`repair.deferred-placement`, `snapshot.repairs`, `apply.repair`,
`apply.deferred`, `panel.repair-label`, `plan.ordered` et
`search.equipment-not-guaranteed` (étendus, devenu `search.whole-proof`).

**Étapes.**
1. Spec, plan, scénarios rouges.
2. Domaine : l'action `repair` (chambre à 0, larbin au travail jusqu'à la
   fin, coût des points), une chambre en réparation acceptée pour un
   placement différé, et le choix des larbins : réparations et attentions
   confondues, par valeur.
3. Photo (réparations en cours), envoi, application qui saute les
   placements différés, drivers.
4. Panneau : libellés de la réparation et du placement différé.

**Fini quand** les scénarios passent sur les deux drivers, que le plus gros
hôtel avec des larbins libres tient dans le budget, et que la perte face à
une force brute sur les réparations est mesurée sur de petits hôtels.

**Mesures.**
- Choisir les réparations une fois les clients placés, comme les
  attentions, perdait 1 % de la valeur face à une force brute honnête
  (6 hôtels sur 300, jusqu'à 111 C€) : la recherche, ignorant qu'une
  chambre abîmée pouvait être réparée, déménageait un client pour libérer
  une chambre propre. Elle connaît désormais les chambres en réparation,
  ouvertes à la file seulement, et cherche aussi les placements après
  chaque réparation possible : 0 perte sur 300 petits hôtels abîmés, dont
  56 réparent.
- La première force brute trichait : elle déménageait des clients dans une
  chambre en réparation et choyait des clients pas encore placés. Elle ne
  garde plus que les plans que le jeu accepte.
- Le plus gros hôtel, 10 larbins libres, toutes les chambres vides
  abîmées : 1,9 s de calcul pour 2 s.
- Un client à satisfaction 0 détruit sa chambre au départ : une chambre
  réparée lui coûte alors plus cher (5 points au lieu de 5 moins ses
  dégâts). Le plan ne la répare donc pas pour lui.

## Lot 12 — Preuve sur tout le plan ✅

Un seul objet en stock suffisait à dire « Meilleur plan trouvé », même sur
un petit hôtel calculé en 241 ms. La preuve essaie désormais tout le plan :
chaque ensemble de réparations, chaque disposition, puis pour chaque
chambre chaque pose d'objets qui peuvent changer quelque chose pour son
client, chaque cadeau et chaque kit, puis chaque ensemble d'attentions.
Elle tourne après la recherche, dans le temps qui reste, et n'est pas
tentée au-delà de 50 000 plans comptés d'avance.

**IDs.** `search.whole-proof` (remplace `search.equipment-not-guaranteed`),
`search.exact-first`, `panel.search-status`.

**Mesures.**
- 40 000 à 140 000 plans essayés par seconde : chaque étape prolonge
  l'évaluation de la précédente au lieu de tout recalculer.
- Sur 100 petits hôtels avec objets et larbins, la preuve vaut une force
  brute indépendante ; cinq mutations (cadeaux, paires d'objets,
  réparations, kits, attentions) font échouer le test.
- L'hôtel réel qui a motivé le lot : 32 plans à essayer, prouvé en 70 ms,
  175 C€ au lieu de 153 — Sorcemou placé avec le Climatiseur, que la
  recherche gloutonne des poses manquait.

## Lots suivants — à spécifier

Chacun commence par ajouter ses règles et ses IDs à la spec, avec ses cas
ZOMBIES, avant tout code.

Accessoire, sans priorité :

- **Services dans le plan.** Compter les demandes à venir dans les recettes,
  et servir par gain plutôt que par urgence (`service.most-urgent`).
