# Spec — Optimiseur de placement CroqueMotel

## Pourquoi

Placer les clients, les équipements et les objets à la main est un casse-tête :
la satisfaction d'un client dépend de ce que dégagent ses quatre voisins en
croix, et l'argent gagné suit une table très non linéaire (un 10 vaut 50, un 9
vaut 40). L'outil propose le plan qui rapporte le plus, et l'applique sur
demande.

Source de vérité des règles : le remake
(`gitlab.com/eternaltwin/croquemotel/croquemotel`), surtout
`server/modules/guest/guest.service.ts`, `server/contracts/gains.ts`,
`server/contracts/staff.ts`, `server/modules/hotel/build.service.ts`. Quand le
wiki diverge, le code fait foi.

## Comment lire cette spec

- Chaque règle métier porte un ID stable : `{#zone.règle}`.
- Chaque ID est cité par au moins un test (`@spec zone.règle`) et au moins un
  endroit du code (`@spec zone.règle`). Un test le vérifie
  (`trace.every-id-has-code-and-test`).
- Sous chaque règle, les cas ZOMBIES qui portent un risque :
  **Z**éro, **O**ne, **M**any, **B**oundary, **I**nterface, **E**xceptional,
  **S**imple. Chaque cas devient un scénario du DSL. 🔥 marque un cas qu'une
  implémentation naïve rate.
- Les noms (« Bob », « chambre A ») sont des alias de test.

## Architecture

```
src/
  core/
    domain/        satisfaction, gain, séjour, optimiseur, HotelSnapshot, Plan
    application/   cas d'usage proposePlan, applyPlan ; port HotelGateway
  infrastructure/
    croquemotel/   HotelGateway : lit /api/hotel et /api/research/bonuses,
                   exécute collect, assign, move, equip, use
    userscript/    panneau, Web Worker, réglages, composition
```

- `{#arch.core-is-isolated}` Aucun fichier de `src/core/` n'importe un fichier
  de `src/infrastructure/`, une API du navigateur, ni un paquet npm.
  Vérifié par `dependency-cruiser`.
  - E 🔥 : un import ajouté dans `core/domain` vers `infrastructure/` fait
    échouer le test.
- `{#arch.domain-does-not-know-application}` `src/core/domain/` n'importe
  rien de `src/core/application/`.

## Valeurs du domaine

Les nombres du jeu sont des value objects : ils portent leur unité et
refusent les valeurs impossibles. Un score brut et une satisfaction bornée
ne se confondent donc jamais.

- `{#value.integer}` `Integer` : un ensemble d'entiers, tous, à partir d'une
  valeur, ou entre deux valeurs. Chaque value object entier déclare le sien.
  - B : `Integer.between(0, 10)` accepte 0 et 10, refuse −1 et 11.
  - E : une fraction, `NaN` et l'infini sont refusés ; le message nomme la
    grandeur et l'ensemble.
- `{#value.real}` `Real` : un ensemble de réels finis, éventuellement bornés.
  - E : `NaN` et l'infini sont refusés.
- `{#value.satisfaction}` `Satisfaction` : entier de 0 à 10.
  - B : 0 et 10 acceptés ; −1, 11 et 4,5 refusés.
- `{#value.raw-score}` `RawScore` : somme non bornée des termes de
  satisfaction ; il devient une `Satisfaction` seulement par bornage.
- `{#value.money}` `Money` : montant en C€, positif ou négatif. Il peut être
  fractionnaire, car un coût moyen (Pyromane) l'est souvent ; un paiement, lui,
  est entier par `gain.factor`.
  - E : `NaN` et l'infini refusés.
- `{#value.tokens}` `Tokens` : nombre entier positif ou nul de jetons ; il
  devient du `Money` seulement par le taux C€/jeton.
  - S : 4 jetons à 3 C€/jeton → 12 C€.
- `{#value.damage}` `Damage` : entier de 0 à 5.
- `{#value.room-level}` `RoomLevel` : 1, 2 ou 3.
- `{#value.game-hour}` `GameHour` : un instant du jeu, en heures de jeu
  comptées comme le serveur. Il compte les minuits jusqu'à un instant plus
  tard.
  - S : de 23 h à 10 h le lendemain → 1 minuit.
  - B : de 8 h à 10 h le même jour → 0 minuit ; à minuit pile → le jour
    suivant a commencé.
  - E : `NaN` et l'infini refusés.
- `{#value.hotel-level}` `HotelLevel` : entier à partir de 1 ; il sait s'il
  est au plus d'un niveau donné.
- `{#value.duration}` `Duration` : un écart de temps réel, en millisecondes.
  Il peut être négatif, pour un instant déjà passé. Il se compare, et se
  divise par un autre (combien d'heures de jeu dans un écart réel).
  - S : entre 10 000 et 12 500 ms → 2,5 s.
  - E : `NaN` et l'infini refusés.
- `{#value.probability}` `Probability` : réel de 0 à 1.
- `{#value.effects}` `Effects` : ensemble d'effets parmi voisinage, humidité,
  chaleur, bruit, odeurs, nourriture ; il se lit depuis le masque de bits du
  serveur.
  - I : masque `20` → odeurs + chaleur ; bit inconnu → erreur.

## Philosophie

- `{#objective.instant-t}` L'outil optimise à l'instant T avec ce qu'il sait à
  l'instant T. On le relance à chaque changement. Il ne prédit ni les
  arrivées, ni les départs, ni les événements.
- `{#objective.known-consequences}` Il compte jusqu'au bout les conséquences
  connues d'un choix : la durée de séjour de chaque client est connue. On
  suppose que l'hôtel ne change plus jusqu'au départ de chaque client.

## Photo de l'hôtel

- `{#snapshot.server-time}` « Maintenant » est l'heure du serveur
  (`gameTime`), jamais celle du navigateur.
  - B 🔥 : navigateur réglé sur un autre fuseau horaire → mêmes décisions.
- `{#snapshot.research-bonuses}` La photo contient les talents du Labo :
  `satisfaction_bonus`, `adaptability`, `spec_bomb`, `spec_aqua`,
  `spec_vegetal`, `spec_fire`, `damage_resist`, `repair_cost`,
  `attend_cost`, `attend_chance`, `attend_duration`.
  - Z : aucun talent → tous à 0.
- `{#snapshot.whole-counts}` Les comptes de la photo sont des entiers :
  étage (à partir de 0), position, nuits réservées (à partir de 1), bonus,
  tracas et niveaux de talents (à partir de 0), malus de déménagement (de −2
  à 0).
  - E : un bonus de 1,5, 0 nuit, un malus de −3 ou un talent négatif sont
    refusés.
- `{#snapshot.from-api}` L'adaptateur traduit `/api/hotel` en photo : famille
  et équipement en texte ou en objet, champs absents à leur valeur neutre.
  - I 🔥 : un JSON réel et anonymisé de `/api/hotel` donne la photo attendue.
- `{#snapshot.staff}` La photo contient les larbins libres : ceux du hall
  (`staffs` de `/api/hotel` sans chambre), puis ceux de l'accueil
  (`job: "lobby"`), que le plan envoie après ceux du hall. Les retirer de
  l'accueil ralentit les arrivées suivantes : le plan ne le compte pas, il
  vaut pour l'instant où le joueur l'applique. La photo contient aussi les
  petites attentions en cours : la chambre et l'heure de fin
  (`job: "attend"`, `jobEndHours`).
  - Z : pas de champ `staffs` → aucun larbin.
- `{#snapshot.repairs}` La photo contient les réparations en cours
  (`job: "housework"`) : la chambre est propre à leur fin, soit
  `jobEndHours` plus 2 min 30 par point restant au-delà du premier.
- `{#snapshot.inventory}` La photo contient l'inventaire (`items` de
  `/api/hotel`) : le nombre d'exemplaires de chaque équipement que le plan
  sait poser (voir `equip.greedy`). Les autres objets connus du jeu sont
  ignorés. Un objet inconnu suit `read.unknown-data`.
  - Z : pas de champ `items` → inventaire vide.
- `{#snapshot.tokens}` La photo contient les jetons en caisse (`tokens` de
  `/api/hotel`).
  - Z : pas de champ → 0, rien n'est acheté.
- `{#snapshot.labs}` La photo contient les Instituts du bonheur (salles
  `type: "special"`, `service: "lab"`) : leur fin de travaux et la fin de
  leurs deux heures de service (`serviceEndAt`), et le talent « Cellule
  capitonnée » (`padded_cell`).
  - Z : aucun Institut → aucun sacrifice.
- `{#snapshot.tax}` La photo contient ce qui reste en caisse une fois payée
  la prochaine taxe du Consortium (`money` − `tax.amount` de `/api/hotel`).
  Ce montant ne sert qu'aux sacrifices : sans Institut, il ne change pas
  l'empreinte de l'hôtel (`panel.plan-cache`).

## Satisfaction

Valeur prévue par le serveur pour un client logé, à un instant donné.

- `{#satisfaction.base}` Base 3.
  - S : aucun voisin, aucun goût → 3.
- `{#satisfaction.vip-base}` Base 1 pour un VIP.
- `{#satisfaction.mastery-base}` `baseHappyBonus` du client s'ajoute.
- `{#satisfaction.liked-present}` Goût aimé présent : +2 **par source**.
  - O : un voisin dégage la chaleur aimée → 5.
  - M : trois voisins dégagent la chaleur aimée → 9.
- `{#satisfaction.liked-absent}` Goût aimé absent : −3.
  - S : aime la chaleur, aucune source → 0.
- `{#satisfaction.disliked-present}` Goût détesté présent : −3 **par source**.
  - M : deux voisins dégagent l'odeur détestée, et un troisième la chaleur
    aimée → 3 − 6 + 2 = −1, borné à 0 ; avec deux sources de chaleur → 1.
- `{#satisfaction.disliked-absent}` Goût détesté absent : +2.
- `{#satisfaction.neighbor-effects}` Les effets d'un client vont à ses quatre
  voisins en croix : positions ±1 sur le même étage, même position à l'étage
  du dessus et du dessous.
  - B : positions 0 et 2 sur le même étage → pas voisins.
  - B : position −1 existe et touche la position 0.
  - B : étage 1 et accueil au rez-de-chaussée → pas voisins.
- `{#satisfaction.no-self-effect}` Un client ne reçoit jamais son propre effet.
  - 🔥 : dégage la chaleur et l'aime, seul → −3 pour chaleur absente.
- `{#satisfaction.multi-effect-sources}` Une Plante dégage deux effets ; le DJ
  porte bruit + chaleur ; le Buffet d'il y a un an porte nourriture + odeurs.
  Chaque effet compte comme une source.
- `{#satisfaction.neighborhood}` Chaque voisin occupé compte comme une source
  de voisinage.
- `{#satisfaction.ghost}` Un Fantôme ne dégage rien et ne compte pas comme
  voisinage.
- `{#satisfaction.friend-equipment}` L'équipement « Ami » est une source de
  voisinage pour sa chambre.
- `{#satisfaction.equipment-effects}` Les équipements d'une chambre agissent
  seulement sur cette chambre.
  - 🔥 : un radiateur dans la chambre A ne chauffe pas la chambre B voisine.
- `{#satisfaction.zombie-joy}` +1 par Zombie voisin, que le client aime le
  voisinage ou non.
  - 🔥 : déteste le voisinage, un Zombie voisin → +1 et −3.
- `{#satisfaction.vip-luxury}` VIP : +2 si la chambre est de luxe, −3 sinon.
  Luxe : niveau ≥ 2 si l'hôtel est au niveau ≤ 3, niveau 3 sinon.
  - B : hôtel 3 et chambre 2 → luxe ; hôtel 4 et chambre 2 → pas luxe.
- `{#satisfaction.bonus}` `bonusHappy` s'ajoute.
- `{#satisfaction.research-bonus}` `satisfaction_bonus` s'ajoute à tous.
- `{#satisfaction.troubles}` `troubleCount` se retire.
- `{#satisfaction.move-penalty}` `movePenalty` s'ajoute.
- `{#satisfaction.damages}` −1 par point de dégât, dégâts bornés à 0..5.
  - B : dégâts 6 lus comme 5.
- `{#satisfaction.vip-damages}` −2 par point de dégât pour un VIP.
- `{#satisfaction.clamp}` Le résultat est borné à [0, 10].
  - B : score brut 13 → 10 ; −7 → 0.

### Caisson d'isolation

- `{#isolation.blocks-incoming}` Une chambre isolée ne reçoit rien de ses
  voisins : effets, voisinage, joie du Zombie.
- `{#isolation.blocks-outgoing}` Une chambre isolée n'envoie rien à ses
  voisins.
- `{#isolation.own-equipment-works}` Les équipements d'une chambre isolée
  agissent toujours sur elle.

### Hystériques

- `{#hysteria.scream-threshold}` Une Hystérique hurle si sa satisfaction
  bornée, sans hystérie, moins 3 × le nombre d'autres hurleuses, vaut 4 ou
  moins.
  - B : à 4 → hurle ; à 5 → rien.
  - B 🔥 : score brut 12, borné à 10, avec 2 autres hurleuses → 4 → hurle.
- `{#hysteria.cascade}` On ajoute les hurleuses jusqu'à stabilité.
  - M 🔥 : H1 à 4 hurle, H2 passe de 7 à 4 et hurle aussi.
- `{#hysteria.penalty}` Chaque hurleuse retire 3 à tous les autres clients
  logés, isolés compris.
- `{#hysteria.not-herself}` Une hurleuse ne se retire rien à elle-même.

## Séjour

- `{#stay.payments}` Un client paie à chaque minuit, puis encore à son départ à
  10 h. Un client en file qui reste `stayDays` nuits paie `stayDays + 1` fois.
  Un client logé paie une fois par minuit avant son départ, plus une fois au
  départ.
  - B : client logé qui part ce matin → 1 paiement.
- `{#stay.night-items-before-payment}` À chaque minuit, les objets de nuit
  agissent **avant** le paiement.
- `{#stay.departure-payment}` Le paiement de départ utilise la satisfaction
  après la dernière minuit.

## Gain d'un paiement

- `{#gain.factor}` `floor(50 × facteur(satisfaction) × …)` avec facteur 0,
  0.05, 0.1, 0.15, 0.2, 0.3, 0.45, 0.55, 0.7, 0.8, 1.
  - S : chambre 1 à 10 → 50.
- `{#gain.room-level}` ×1 / ×1,2 / ×1,6 selon le niveau de chambre.
  - B 🔥 : chambre 2 à 8 → 42, pas 41 (arrondi flottant).
- `{#gain.blob}` Blob fauché : arrondi de ×1,7 à 10, de ×0,5 sinon, avant les
  autres facteurs.
  - B : Blob 10 → 85 ; Blob 9 → 20.
- `{#gain.mastery}` ×(1 + 0,5 × niveau du talent) pour la Bombe, le Poisson,
  la Plante.
- `{#gain.wallet}` ×1,25 si la chambre a un Lit de diamants.
- `{#gain.parcel}` Un Colis suspect rapporte 0.

## Coûts de départ

- `{#departure.repair-cost}` Réparer un point coûte
  `ceil(ceil(6 × [1; 1,5; 2][niveau]) × (1 − 0,5 × r(repair_cost)))`, où
  `r(talent)` est le niveau du talent divisé par son maximum.
- `{#departure.destruction-cost}` Détruire une chambre coûte la réparation
  jusqu'à 5 points, plus la valeur de son équipement.
  - B : chambre déjà à 5 dégâts → réparation 0.
- `{#departure.zero-satisfaction}` Un client à 0 au départ paie 0 et détruit
  sa chambre.
  - 🔥 : un client à 0 qui rapporte assez à ses voisins pour couvrir la
    destruction est placé ; sinon il reste en file.
- `{#departure.bomb}` Une Bombe émotive à 0 ou à 10 explose 3 h plus tard :
  elle ne paie plus rien et détruit sa chambre.
  - 🔥 : une Bombe à 10 sur 3 nuits vaut moins qu'une Bombe à 9.
- `{#departure.pyromaniac}` Un Pyromane casse toujours tout l'équipement. Il
  détruit sa chambre avec la probabilité
  `min(1, (50 − 20 × r(damage_resist) + 100 − 75 × r(spec_fire) + 1) / 100)`,
  divisée par deux si `hotel.level ≤ 0`. Le coût compte en moyenne.
  - 🔥 : un Pyromane coûte plus en chambre 3 équipée qu'en chambre 1 vide.
- `{#departure.no-ordinary-wear}` L'usure ordinaire (50 % de chance d'un point
  de dégât et de casse) n'est pas comptée.
- `{#departure.debt-allowed}` L'argent disponible n'est pas une contrainte :
  le jeu fait payer les réparations même caisse vide.

## Valeur des objets

- `{#item.value}` La valeur d'un objet en stock vaut son prix au Supermarché
  en jetons × un taux réglable (12 C€/jeton par défaut, voir
  `item.token-rate`). L'objet « argent »
  vaut 25 C€. Prix : 2 jetons pour le cadeau ; 4 pour Radiateur, Climatiseur,
  Momie, Buffet, Chaîne HIFI, Ami, DJ, Buffet d'il y a un an ; 5 pour Gros
  cadeau, Caisson, Lit de diamants, Matelalala, Feux d'artifice, Armoire,
  kit de réparation, Décoration surprise.
- `{#item.token-rate}` Le taux par défaut, 12 C€/jeton, se lit dans les
  prix du jeu qui permettent d'obtenir la même chose en jetons ou en C€ :
  « Attirer un client » (5 jetons) contre un client de la pub (environ
  45 C€, plus 12,5 C€ par étoile et une part des frais de l'offre), soit
  environ 12 C€/jeton sans étoile ; le 5ᵉ employé (45 jetons) contre le 4ᵉ
  (1 000 C€), environ 22 ; le Détournement de fonds du jeu original
  (30 jetons pour 500 C€), environ 17, retiré du remake. Un jeton se gagne
  lentement (client à 10, VIP, quête) et ne se change plus en C€ : le
  joueur règle le taux selon l'usage qu'il en prévoit (`panel.token-rate`).
- `{#item.expected-drop}` La valeur moyenne d'un objet oublié est la moyenne
  des valeurs pondérée par les poids de tirage du serveur.

## Objectif

- `{#objective.net-value}` Valeur nette d'un plan, en C€ : pour chaque client
  logé, la somme de ses paiements restants, moins ses coûts de départ prévus ;
  plus les gains certains (objets ramassés, réparations évitées) ; moins la
  valeur des objets consommés.
- `{#objective.ranking}` Les plans se classent par : valeur nette la plus
  haute, puis le plus de clients à 10, puis le moins d'actions, puis un ordre
  stable (identifiants des clients et des chambres).
  - M : deux plans de même valeur → toujours le même plan.
- `{#objective.never-worse}` Le plan n'est jamais moins bon que « ne rien
  faire ».
  - M 🔥 : sur 200 hôtels aléatoires, valeur du plan ≥ valeur sans action.

## Chambres et actions

- `{#room.accepts-guest}` Une chambre accepte un client si c'est une chambre
  (`type: "bed"`), sans client, sans chantier en cours, sans objet oublié, et
  sans larbin.
  - B : chantier fini il y a 1 s (heure du serveur) → acceptée.
  - I : accueil, machine, Institut, emplacement vide → jamais.
- `{#room.damaged-accepts}` Une chambre abîmée accepte un client.
- `{#collect.always}` Le plan commence par ramasser tous les objets oubliés.
  La chambre redevient libre et l'objet rejoint l'inventaire du plan.
  - 🔥 : un radiateur ramassé sert dans le même plan.
- `{#assign.from-queue}` Un client de la file peut aller dans une chambre libre.
  - Z : file vide → aucun placement.
  - M : 15 clients, 1 chambre → le plus rentable.
  - M 🔥 : un client de 3 nuits passe avant un client d'1 nuit pour la chambre
    de luxe.
- `{#assign.unplaced-worth-nothing}` Un client laissé en file ne rapporte rien
  et ne coûte rien.
- `{#move.not-last-day}` Un client ne déménage pas le jour de son départ (jour
  de jeu du serveur).
  - B 🔥 : départ demain → déplaçable ; départ aujourd'hui → jamais.
- `{#move.free-destination}` La destination est une chambre libre au moment du
  déménagement.
- `{#move.sets-penalty}` Un déménagement **fixe** `movePenalty` à −2, ou à −1
  avec « Faculté d'adaptation ».
  - B : `movePenalty` déjà à −2 → un nouveau déménagement ne coûte rien.
  - B : talent acquis après un premier déménagement → remonte à −1.
- `{#move.staff-follows}` Le larbin du client le suit : sa chambre de départ
  devient libre.
- `{#move.cap}` Au plus N déménagements par plan (réglage, 10 par défaut).
- `{#move.worth-for-neighbors}` 🔥 Un déménagement qui coûte au client mais
  rapporte plus aux voisins est retenu.
- `{#equip.slots}` Une chambre a deux emplacements d'équipement.
- `{#equip.no-duplicate}` Une chambre n'a jamais deux fois le même équipement.
- `{#equip.not-under-construction}` Une chambre en chantier ne reçoit pas
  d'équipement.
- `{#equip.from-inventory}` On pose seulement ce que l'inventaire contient.
  - Z : inventaire vide → aucun équipement.
- `{#equip.never-remove}` On ne retire jamais un équipement : le retrait le
  détruit.
- `{#equip.global-effect}` 🔥 Un équipement qui calme une Hystérique compte
  pour le gain de tout l'hôtel.
- `{#equip.greedy}` Après les placements, le plan pose d'abord les
  équipements de l'inventaire, un par un. À chaque tour, il choisit
  l'équipement et la chambre occupée qui font le plus monter la valeur nette.
  Il s'arrête quand plus aucune pose ne la fait monter. Ces poses sont le
  point de départ de `equip.local-search`. Les poses viennent après les
  placements dans le plan. Le plan sait poser : Radiateur, Climatiseur, Chaîne HIFI, DJ,
  Momie, Buffet, Buffet d'il y a un an, Ami, Lit de diamants, Caisson
  d'isolation, Matelalala, Feux d'artifice, Armoire labyrinthique.
  - S : une cliente qui aime la chaleur, un Radiateur en stock → le Radiateur
    va dans sa chambre.
  - Z : une chambre vide ne reçoit jamais d'équipement.
- `{#equip.local-search}` Ensuite, deux recherches améliorent ces poses.
  D'abord, une table donne, chambre par chambre, ce que rapporte chaque
  équipement du stock, ou chaque paire, quand rien d'autre ne change. Sur
  cette table, le plan pose tout ce qui fait gagner, quitte à reprendre
  l'objet à la chambre qui en tire le moins, jusqu'à ce que plus rien ne
  fasse gagner ; puis il repart, 60 fois, de son meilleur choix après
  quelques changements au hasard. Ces poses, complétées par le glouton
  (cadeaux, kits, reste du stock), remplacent celles du glouton si elles
  valent plus. Enfin, une recherche tabou part des meilleures poses, sur les
  vraies valeurs, voisins et Hystériques compris. À chaque pas, elle tire
  quelques chambres au hasard et y essaie chaque changement : poser un objet
  ou une paire, ne plus poser un objet que le plan pose, le remplacer par un
  autre ; l'objet vient du stock ou d'une autre chambre. Elle garde le
  meilleur changement même s'il fait perdre, et laisse un temps en paix les
  chambres qu'elle vient de changer. Quand elle ne trouve plus mieux, elle
  repart des meilleures poses après quelques changements au hasard ; elle
  s'arrête après plusieurs relances sans progrès, ou quand le budget est
  épuisé.
  - S 🔥 : une cliente qui aime la chaleur et l'humidité partirait à 0 ; un
    seul des deux objets ne la sauve pas, les deux oui → Humidificateur et
    Radiateur dans sa chambre.
  - M : sur 200 petits hôtels aléatoires avec deux à quatre objets, les
    poses valent celles de la force brute (toutes les poses possibles, sur
    les mêmes placements) au moins 199 fois, et jamais plus ; le glouton seul
    n'y arrive que 194 fois.
  - B : le même hôtel → les mêmes poses.
- `{#equip.cost}` Poser un équipement consomme l'objet : la valeur nette du
  plan perd sa valeur (`item.value`). Les recettes affichées ne comptent pas ce coût.
  - B 🔥 : un Radiateur qui rapporte 4 C€ sur le séjour n'est pas posé ; un
    Radiateur qui rapporte 14 C€ l'est.
- `{#item.present}` Cadeau : +1 de `bonusHappy` ; Gros cadeau : +2. Refusé si
  le client a déjà `bonusHappy > 0`.
  - B 🔥 : deux cadeaux pour le même client → un seul.
- `{#item.mattress}` Matelalala (équipement) : +1 de `bonusHappy` à chaque
  minuit.
  - M : séjour de 3 nuits → +1, +2, +3 aux trois paiements de minuit, +3 au
    départ.
- `{#item.fireworks}` Feux d'artifice (équipement) : à la première minuit,
  +6 de `bonusHappy`, puis +3 points de dégât, puis tout l'équipement de la
  chambre disparaît.
  - 🔥 : VIP → +6 et −6, net 0 ; Matelalala dans la même chambre → perdu.
- `{#item.wallet}` Lit de diamants (équipement) : gain ×1,25 ; disparaît au
  départ du client. Le plan compte donc toute sa valeur comme consommée.
  - S : client à 10 sur deux paiements → +25 C€ > 15 C€ → posé.
  - B : client à 3 sur deux paiements → +4 C€ → pas posé.
- `{#item.cupboard}` Armoire labyrinthique (équipement) : +30 points de chance
  d'objet oublié au départ, compté à la valeur moyenne d'un objet. La chance
  de base vaut 20 points, +20 × r(item_drop), +30 pour un Capitaliste, et ne
  dépasse pas 100.
  - B : hôtel de niveau 1 avec au plus 4 objets en poche → un objet tombe à
    chaque départ : l'Armoire n'ajoute rien.
  - 🔥 : une Bombe qui explose ne laisse rien.
- `{#item.repair-kit}` Kit de réparation : remet les dégâts à 0. Refusé si la
  chambre est propre. Il évite la réparation des points effacés.
  - B : chambre propre → jamais utilisé.
- `{#item.isolation}` Caisson d'isolation (équipement) : voir `isolation.*` ;
  disparaît au départ du client. Le plan compte donc toute sa valeur comme
  consommée.
  - 🔥 : un client qui dégage des odeurs entre deux voisins qui les
    détestent → le Caisson va chez lui, pas chez l'un des voisins.

## Petites attentions

- `{#attend.expected-value}` Un larbin envoyé chez un client logé lui fait
  des petites attentions pendant 4 h × (1 − 0,5 × r(attend_duration)), plus
  3 h pour un Poisson sourd. À la fin, elles coûtent
  ⌈10 × (1 − 0,6 × r(attend_cost))⌉ C€ et réussissent avec une chance de
  40 % + 30 % × r(attend_chance) : +1 de `bonusHappy`, aux paiements qui
  suivent. Le plan les compte en valeur moyenne : la chance fois ce que le
  séjour gagne avec ce +1, plus le reste fois ce qu'il vaut sans, moins le
  coût. Les cris d'une Hystérique ignorent ce +1 incertain.
  - S : un client qui reste 5 nuits, à 6 → les attentions sont envoyées
    (+14 C€ en moyenne).
  - B 🔥 : le même client qui part demain → le +1 ne rattrape pas les
    10 C€ → pas d'attentions.
  - B : un client à 10 → le +1 ne change rien → pas d'attentions.
  - B : talent « Vite fait, bien fait » au niveau 3 → 2 h.
- `{#attend.too-late}` Pas d'attentions chez un client qui part avant leur
  fin : le serveur les refuse.
- `{#attend.idle-staff}` Le plan n'envoie que des larbins libres (dans le
  hall), jamais ceux de l'accueil ni ceux qui réparent. Une chambre qui a
  déjà un larbin n'en reçoit pas d'autre.
  - Z : aucun larbin libre → aucune attention.
- `{#attend.best-expected}` Avec n larbins libres, le plan envoie les n
  attentions de meilleure valeur moyenne, si elle est positive. Elles
  viennent en dernier dans le plan, dans la chambre où le client finit.
  - B : deux clients, un larbin → celui chez qui l'attention rapporte le
    plus.
- `{#attend.ongoing}` Une attention déjà en cours compte en valeur moyenne
  à sa fin ; son coût est déjà engagé, le plan ne le compte pas.

## Colis idéal

Un ami peut envoyer un Colis suspect personnalisé : deux goûts distincts parmi
voisinage, humidité, chaleur, bruit, odeurs, nourriture, chacun aimé ou
détesté, et un effet parmi humidité, chaleur, bruit, odeurs, nourriture
(`parcelTraits` du remake). Un colis ne paie jamais : il vaut ce qu'il
rapporte à ses voisins.

- `{#parcel.best-suggestion}` Après le plan proposé, l'outil essaie chaque
  effet dans chaque chambre restée libre, et propose le colis qui augmente le
  plus la valeur du séjour de l'hôtel, avec sa chambre et ce gain. Comme
  partout, on suppose que l'hôtel ne change plus : ses voisins en profitent
  pendant tout leur séjour.
  À gain égal, l'ordre est stable.
- `{#parcel.own-tastes}` Ses deux goûts sont ceux qui le rendent le plus
  heureux dans cette chambre : ils ne rapportent rien, mais un client qui part
  à 0 détruit sa chambre.
- `{#parcel.reception-ceiling}` Le jeu n'accepte pas plus de 3 colis à la
  fois dans la file ou en route (`MAX_FRIEND_CLIENTS`) ; un colis placé ne
  compte plus. Si 3 colis attendent déjà dans la file après le plan, aucun
  colis n'est suggéré, et le panneau dit pourquoi. Le userscript ne voit pas
  les colis encore en route.
- `{#parcel.waiting-count}` Quand des colis attendent déjà dans la file après
  le plan, le panneau dit combien, pour que le joueur juge s'il en demande un
  autre.
- `{#parcel.no-suggestion}` S'il n'y a aucune chambre libre après le plan, ou
  si aucun colis n'augmente la valeur du séjour, le panneau le dit.
- `{#parcel.out-of-time}` Si le budget s'épuise avant que le colis idéal ait
  essayé chaque effet avec un plan refait, le panneau propose le meilleur
  colis trouvé et dit que la recherche n'a pas pu tout essayer. Sans colis
  trouvé, il ne dit pas qu'aucun colis ne rapporterait plus.
- `{#parcel.unlocks-waiting}` Le colis idéal ne regarde que les chambres
  restées libres après le plan : il ne voit pas un colis qui rendrait
  plaçable un client que le plan laisse dans la file. L'outil essaie donc
  aussi chaque effet avec un plan refait autour du colis. Au-delà de 1 000
  dispositions, ce plan hypothétique utilise la recherche tabou, sans preuve
  exhaustive, pour laisser du temps aux autres effets. Si ce plan place un
  client que le plan proposé laisse dans la file, ce colis est candidat lui
  aussi, avec pour gain l'écart avec le plan proposé : le panneau propose
  celui des deux qui rapporte le plus, en une seule phrase. Quand c'est
  celui-là, il nomme les clients qu'il permet de placer et prévient qu'il
  faudra un autre plan. Le plan proposé ne change pas : le colis n'est pas
  encore là, et rien ne dit que le client attendra.
  - S : une cliente qui aime l'humidité, seule, partirait à 0 ; un colis
    dégageant de l'humidité à côté d'elle la rend plaçable.
  - B : à gain égal, le colis qui ne demande pas d'autre plan l'emporte.
  - B : 3 colis attendent déjà → aucun colis n'est suggéré.

## Achats

Le Supermarché vend des objets en jetons (`supermarket.service.ts` du
remake) ; ils arrivent dans l'inventaire tout de suite. Un objet n'est utile
que pour les clients du moment : le plan n'achète que ce que la nuit
utilise.

- `{#purchase.opt-in}` Le plan n'achète que si le joueur l'a demandé
  (`panel.buys`), pour qu'il puisse garder ses jetons, par exemple pour un
  employé. Sinon, aucun achat n'est cherché et tout le temps de calcul va au
  placement.
  - Z : réglage jamais touché, 50 jetons, une cliente → aucun achat.
- `{#purchase.in-plan}` Le plan achète les objets qui le rendent meilleur :
  pour un objet, il est refait avec un exemplaire de plus, l'objet compté à
  sa valeur au taux du joueur (`item.value`). L'achat qui rapporte le plus
  entre en tête du plan, puis le plan recommence avec un objet de plus, tant
  qu'un achat rapporte. À gain égal, l'objet le moins cher, puis l'ordre du
  Supermarché.
  - S : une cliente qui aime la chaleur, sans radiateur en stock → le plan
    achète un radiateur et l'installe chez elle.
  - S : une chambre à 5 dégâts et une chambre propre, une cliente → le plan
    achète un kit, répare la chambre abîmée et y met la cliente si c'est
    mieux.
- `{#purchase.only-what-helps}` Rien n'est acheté qui ne rapporte pas plus
  que sa valeur, ni que le plan n'utilise pas.
  - Z : aucun client → aucun achat.
- `{#purchase.tokens}` Jamais plus que les jetons en caisse (`tokens` de
  `/api/hotel`).
  - B : 4 jetons, un radiateur à 4 → acheté ; 3 jetons → non.
- `{#purchase.candidates}` Pour tenir dans le budget, le plan n'est refait
  que pour les trois objets que l'estimation rapide met en tête (les
  placements gardés, un exemplaire de plus), et pour le kit de réparation
  dès qu'une chambre est abîmée : l'estimation rapide le sous-estime, car
  il rapporte surtout en changeant qui va où.
- `{#purchase.out-of-time}` Si le budget s'épuise, le plan garde les achats
  déjà retenus.

## Institut du bonheur

Un client envoyé à l'Institut est sacrifié (`assignGuestToLabRoom`,
`sacrificeGuest` du remake). L'Institut gagne 1 point de recherche (2 pour
une Abomination ; 5 points donnent une fiole), puis reste occupé deux
heures. Chaque autre client de l'hôtel, en chambre ou en file, prend un
tracas (−1 de satisfaction), sauf s'il est épargné : la chance est de
`padded_cell / 3 × 66 %`. Les clients laissés en file partent à minuit : un
client que la nuit ne place pas est perdu de toute façon.

- `{#lab.sacrifice-unplaced}` Après le plan proposé, chaque Institut
  construit et libre reçoit un client que le plan laisse dans la file : une
  Abomination d'abord (elle compte double), sinon le dernier de la file.
  Jamais un colis. Le sacrifice vient à la fin du plan ; les placements ne
  changent pas.
  - S : une chambre, deux clients en file, un Institut libre → l'un est
    placé, l'autre sacrifié.
  - Z : Institut occupé ou en travaux → aucun sacrifice.
- `{#lab.tax-first}` Aucun sacrifice tant que la prochaine taxe du
  Consortium n'est pas couverte : la caisse, moins ce que coûtent les
  réparations et les attentions du plan, doit atteindre le montant de la
  taxe. Les recettes à venir ne comptent pas. Une fois la taxe couverte, le
  coût du sacrifice ne l'empêche pas.
  - B : 1 500 C€ en caisse pour une taxe de 1 500 C€ → sacrifice permis ;
    1 499 C€ → non.
  - B : 1 500 C€ en caisse, mais une réparation dans le plan → non.
  - Z : taxe ou caisse inconnue → aucun sacrifice.
- `{#lab.keeps-for-tonight}` Une chambre qui se libère avant minuit (départ,
  fin de travaux ou de réparation) pourra accueillir un client de la file :
  le plan en garde autant en file, les premiers de la file, et ne sacrifie
  que les autres.
  - B : un départ à 10 h, il est 8 h, un seul client non placé → il n'est
    pas sacrifié.
- `{#lab.witnesses}` Le plan compte le tracas de chaque autre client : la
  valeur du plan et les satisfactions prévues sont celles où personne n'est
  épargné. Le panneau donne le coût de chaque sacrifice en C€, en moyenne
  quand la Cellule capitonnée en épargne certains, sans le comparer à la
  recherche gagnée, que l'outil ne sait pas chiffrer.
  - S : un client logé à 5 de satisfaction passe à 4 ; le sacrifice coûte
    ce qu'il paiera en moins.

## Recherche

- `{#search.exact-first}` Quand l'hôtel compte au plus 50 000 dispositions
  (comptées avant de chercher), l'outil les essaie toutes. Lorsque les
  séjours sont indépendants et que le stock est utilisable, la preuve part
  directement du plan glouton ; sinon, elle part du meilleur plan tabou.
  Elle essaie où finit chaque client de la file (une chambre libre ou la file) et chaque client déplaçable (sa
  chambre ou une autre). Une disposition devient un plan si des
  déménagements, chacun vers une chambre libre à ce moment, y mènent, dans
  la limite du plafond. S'il les a toutes essayées dans le budget, sans
  objet à poser ni larbin libre, le plan est « optimal » ; sinon, voir
  `search.whole-proof`.
  - M 🔥 : sur 200 petits hôtels aléatoires, plan = force brute, marqué
    optimal.
  - B : une disposition de plus que le seuil → pas d'énumération, « meilleur
    plan trouvé ».
- `{#search.fallback}` Pour les hôtels qui ne se prêtent pas à la preuve
  indépendante, ou quand celle-ci est interrompue, quatre recherches tabou
  avec perturbations,
  chacune avec ses propres tirages, partent du plan glouton et cherchent où
  chaque client finit, déménagements compris. À chaque pas, elles essaient
  quelques clients tirés au hasard dans chaque chambre, gardent le meilleur
  changement même s'il fait perdre, et laissent un temps en paix les clients
  qu'elles viennent de bouger. Quand elles ne trouvent plus mieux, elles
  repartent du meilleur plan après quelques changements au hasard ; chacune
  s'arrête après plusieurs relances sans progrès, ou quand le budget est
  épuisé. Leur meilleur plan est proposé, marqué « meilleur plan trouvé »,
  sauf si l'énumération (`search.exact-first`, `search.whole-proof`) le
  prouve ou fait mieux.
  - M : sur 200 petits hôtels aléatoires, les recherches tabou seules
    trouvent le plan de la force brute au moins 95 fois.
  - B : les mêmes tirages d'une fois à l'autre → le même plan.
- `{#search.whole-proof}` Avec un objet en stock ou un larbin libre, le plan
  n'est « optimal » que si tout a été essayé ou écarté par une borne sûre : chaque ensemble de
  réparations, chaque disposition des clients, et pour chacune, chaque
  façon de poser et d'utiliser les objets du stock, puis chaque ensemble
  d'attentions. Un équipement n'est essayé que chez un client qu'il peut
  changer : ailleurs, il ne fait que coûter. Dans un hôtel hors débutant,
  sans Bombe ni Hystérique, la preuve
  peut éliminer les effets seulement détestés et les équipements détruits
  avant de produire un effet utile. Les séjours sont mémorisés par
  configuration locale ; à équipements fixés, les cadeaux, les kits de
  réparation et le travail des larbins libres sont évalués indépendamment,
  puis combinés dans les limites du stock et du nombre de larbins : hors
  débutant, un kit ne change que sa chambre (la satisfaction de son client,
  son coût de départ, la réparation évitée), qu'elle soit occupée ou vide ;
  un larbin répare une chambre vide où entre un client de la file
  (`repair.deferred-placement`), ou fait une attention à un seul client. Une branche dont même les meilleures
  utilisations restantes ne peuvent battre le plan courant est écartée. La preuve est tentée dès que les
  dispositions peuvent toutes être essayées (`search.exact-first`), et
  s'arrête à la fin du budget : le meilleur plan trouvé jusque-là est conservé,
  même si la preuve n'a pas abouti. Plus
  de temps de recherche laisse donc à la preuve une chance d'aboutir.
  - 🔥 : sept chambres, cinq clients et onze objets utilisables → preuve
    à 201 C€ nets en moins de 5,2 s avec un budget de 15 s.
  - M 🔥 : sur 100 petits hôtels avec objets et larbins, le plan prouvé
    vaut la force brute, et la force brute ne fait jamais mieux.
  - B 🔥 : un radiateur en stock dans un petit hôtel → « Plan optimal ».
  - 🔥 : une cliente qui ne rapporte qu'avec le Climatiseur du stock (hôtel
    réel) → placée avec lui, ce que la recherche des placements seule
    manquait.
  - 🔥 : un hôtel réel aux deux larbins à l'accueil, une chambre abîmée et
    un humidificateur en stock → ni réparation ni attention, la pose de
    l'humidificateur prouvée optimale (180 C€).
  - B : trop de dispositions pour les essayer toutes → pas de preuve,
    « meilleur plan trouvé ».
- `{#search.deterministic}` La recherche utilise une graine fixe : la même
  photo donne toujours le même plan.
- `{#search.in-worker}` Dans le userscript, la recherche tourne dans un Web
  Worker : le jeu continue de tourner pendant le calcul. Le worker relit
  l'hôtel dans les réponses du jeu que la page a reçues, et ne cherche que
  si c'est bien l'hôtel lu par la page. Le panneau affiche le plan en lecture seule
  pendant la recherche du colis et la vérification serveur. Si le navigateur refuse le worker,
  s'il échoue ou se tait au-delà du budget, la page cherche elle-même.
  - S : réponses du jeu d'un vrai hôtel → le worker propose le plan que la
    page aurait trouvé.
  - Z : le navigateur refuse le worker → plan calculé dans la page.
- `{#search.budget-starts-with-search}` Le budget de temps part du début de
  la recherche, pas du clic du joueur : les lectures de l'hôtel avant la
  recherche ne le consomment pas.
  - 🔥 : plan périmé recalculé après une relecture lente → la recherche a
    encore tout son budget.
- `{#search.budget}` Budget réglable, 2 s par défaut. Il couvre toute la
  réponse : pour une petite recherche indépendante, 90 % du temps de
  recherche est réservé à la preuve (le reste à la recherche tabou si
  nécessaire) ; dans les autres petites recherches avec objets ou larbins,
  20 % du temps amorce un plan avant la preuve. Hors de ce chemin, la recherche
  des placements s'arrête à 85 % de 85 % du budget
  quand le stock a de quoi poser, à 85 % sinon ; les recherches des poses
  et celle du colis idéal, à 85 %. La première pose gloutonne des
  équipements, du plan proposé comme du plan refait autour d'un colis, va
  toujours jusqu'au bout : sans elle, un grand hôtel ne recevrait jamais
  d'équipement. Avec une chambre à réparer et un client en file, la moitié
  du temps des placements va au plan sans réparation ; l'autre, aux
  placements cherchés après chaque réparation possible seule (les 6 plus
  abîmées) et après les plus abîmées ensemble.
  - B : hôtel maximal (147 emplacements, 140 logés, 15 en file, 20 objets) →
    réponse dans le budget + 200 ms, et amélioration nette d'au moins
    150 C€ sur l'hôtel de référence ; 250 C€ sur sa variante avec larbins
    libres et chambres vides abîmées.
  - B 🔥 : petit hôtel avec 7 chambres, 5 clients et 11 objets → valeur
    optimale connue de 201 C€ nets en 2 s de budget (200 ms de tolérance
    sur la réponse complète), même si la preuve n'aboutit pas. Avec
    davantage d'objets, au moins 240 C€ nets dans le même délai.
  - B : budget réglé sur 15 s pour le petit hôtel de référence → plan
    optimal à 201 C€ nets et chaque effet du colis idéal essayé, réponse
    en 5,2 s au plus.
  - Ces garde-fous mesurent le temps CPU du thread de calcul, excluant
    la préparation des hôtels de test et l'attente de l'ordonnanceur.

## Plan

- `{#plan.ordered}` Le plan est une liste ordonnée d'actions `collect`,
  `assign`, `move`, `equip`, `use`, `attend`, `repair`. Chaque action est valide au moment où elle
  s'exécute.
  - M 🔥 : tout plan rejoué sur le driver en mémoire ne subit aucun refus.
- `{#plan.cycle-buffer}` Un cycle de déménagements passe par une chambre libre
  qui sert de tampon ; ce pas compte comme une action. Sans chambre libre, pas
  de cycle.

## Application

- `{#apply.confirm}` Le joueur voit le récapitulatif et confirme.
- `{#apply.stale-check}` Juste avant, l'outil relit la photo. Si l'état
  utile au calcul a changé (comme pour `panel.plan-cache`), il n'envoie
  rien, recalcule et montre le nouveau plan.
  - B 🔥 : les deux horloges du serveur (`totalHours`, `serverTime`)
    décalées d'une milliseconde entre deux lectures → le plan part quand
    même, y compris avec un Institut en service.
  - B : un Institut redevenu libre depuis le calcul → nouveau plan.
- `{#apply.attend}` Une attention part par `POST /api/staff/assign`
  (`staffId`, `roomId`), avec un larbin libre de la dernière lecture, chacun
  une seule fois.
- `{#apply.repair}` Une réparation part par `POST /api/staff/assign`
  vers la chambre vide, comme une attention.
- `{#apply.deferred}` Les placements différés (`repair.deferred-placement`)
  ne partent pas ; le bouton ne compte que les actions envoyées.
- `{#apply.buy}` Un achat part par `POST /api/shop/buy` avec le numéro de
  l'article au Supermarché (`id`).
- `{#apply.lab}` Un sacrifice part par `POST /api/guest/assignLab`
  (`guestId`, `roomId` de l'Institut).
  - 🔥 : réparation puis placement d'Alice → seule la réparation part,
    Alice reste en file.
- `{#apply.sequential}` Les actions partent une par une, dans l'ordre.
- `{#apply.stop-on-failure}` Au premier refus, rien d'autre ne part ; l'outil
  affiche l'erreur et les actions déjà faites.
  - E 🔥 : 2ᵉ action refusée → 3ᵉ jamais envoyée.
  - E : refus entre 23 h 59 et 0 h 01 → message du serveur affiché.
- `{#apply.single-run}` Le bouton « Appliquer » est inactif pendant
  l'application.
- `{#apply.refresh}` À la fin, l'outil relit l'hôtel et le jeu affiche le
  nouvel état.

## Erreurs et contrôle

- `{#read.fail-loudly}` Si l'hôtel est illisible (pas connecté, serveur en
  erreur, réseau coupé), l'outil affiche l'erreur et aucun plan.
- `{#read.unknown-data}` Une famille de client ou un objet inconnu donne une
  erreur et aucun plan.
- `{#oracle.compare}` À chaque lecture, l'outil compare sa satisfaction et son
  gain avec `room.satisfaction` et `room.gain` du serveur, pour chaque chambre
  occupée.
- `{#oracle.show-gaps}` S'il y a un écart, le panneau l'affiche : chambre,
  valeur du serveur, valeur calculée.

## Panneau

- `{#panel.open}` Sur `/game`, un bouton « Optimiser » ouvre le panneau.
- `{#panel.content}` Le panneau affiche : les recettes restantes estimées avant et après, les
  coûts de départ prévus, la liste des actions avec la satisfaction prévue de chaque client concerné, le
  statut de la recherche, les écarts avec le serveur, et le bouton
  « Appliquer ».
- `{#panel.room-numbers}` Le panneau nomme chaque chambre par le numéro que le
  jeu affiche : étage × 100 + (position − première colonne) + 1, où la
  première colonne est la plus petite position de toutes les pièces de
  l'hôtel, plafonnée à 0 (`_Room.getNumber`).
  - B : une pièce en position −1 → la position 2 de l'étage 1 est la 104.
- `{#panel.search-status}` Le statut de la recherche répond à une seule
  question, le plan est-il optimal :
  - prouvé (`search.exact-first`, `search.whole-proof`) → « Plan optimal » ;
  - sinon → « Meilleur plan trouvé, sans garantie qu'il soit optimal ».
- `{#panel.attend-label}` Une attention nomme le client, sa chambre et ce
  qu'elle rapporte en moyenne : « Petites attentions pour Alice, chambre 101
  (+4 C€ en moyenne) ».
- `{#panel.repair-label}` Une réparation nomme la chambre, ses points et
  son prix : « Réparer la chambre 101 (3 points, 18 C€) ». Un placement
  différé dit quand le faire : « Placer Alice en chambre 101 (satisfaction
  8/10) après la réparation, vers 12 h 08 : relance alors ».
- `{#panel.move-label}` Un déménagement nomme le client, la chambre qu'il
  quitte et celle où il va : « Déménager Alice de la chambre 101 en chambre
  203 (satisfaction 6/10) ».
- `{#panel.revenue}` Le panneau affiche les recettes restantes estimées
  avant et après le plan, arrondies au C€ : « Recettes restantes estimées :
  328 C€ → 384 C€ ». Une attention en cours compte en moyenne, d'où les
  décimales que l'arrondi retire.
- `{#panel.departure-costs}` Le panneau affiche les coûts de départ prévus
  une fois le plan appliqué, arrondis au C€ : « Coûts de départ prévus : 30
  C€ ». Sans coût, il n'affiche rien.
- `{#panel.search-time}` Le panneau dit en combien de temps le plan a été
  calculé : en millisecondes sous une seconde, en secondes au-delà.
- `{#panel.plan-cache}` À la réouverture du panneau sur la même page, le
  dernier plan est réutilisé si l'état de l'hôtel utile au calcul est
  identique et si aucun réglage du panneau n'a changé (valeur d'un jeton,
  temps de calcul, déménagements au plus) : les réglages sont comparés en
  entier, un réglage ajouté plus tard compris. Le panneau affiche
  « retrouvé dans le cache ⚡ ».
  - B : un équipement acheté depuis le dernier plan → nouveau calcul.
  - B 🔥 : un temps de recherche changé → nouveau calcul, plus long ou plus
    court, le plan prouvé optimal ou non.
- `{#panel.apply-label}` Le bouton dit « Appliquer cette action » pour une
  action, « Appliquer ces N actions » au-delà.
- `{#panel.placement-label}` Chaque placement affiche uniquement le nom du
  client, la chambre et sa satisfaction prévue. Les recettes estimées sont
  affichées pour le plan complet, sans contribution financière par placement.
- `{#panel.equip-label}` Chaque pose affiche le nom de l'objet dans le jeu,
  la chambre, et le client de la chambre avec sa satisfaction prévue :
  « Poser Radiateur surpuissant en chambre 101 (Alice : satisfaction 5/10) ».
- `{#panel.use-label}` Chaque objet utilisé affiche son nom dans le jeu, la
  chambre, et le client de la chambre s'il y en a un, avec sa satisfaction
  prévue : « Offrir Cadeau de bienvenue en chambre 101 (Alice : satisfaction
  5/10) », « Utiliser Vitaclou en chambre 102 ».

- `{#panel.token-rate}` Réglage « Valeur d'un jeton » : le taux C€/jeton de
  `item.value` (12 par défaut, `item.token-rate`). Il est gardé d'une visite à l'autre ; le
  changer recalcule le plan. Une valeur négative ou vide est ignorée.
  - Z : rien d'enregistré → 12 C€.
  - B : jeton à 10 C€ → un Cadeau (20 C€) qui rapporte moins reste en stock.
- `{#panel.settings}` Réglages : budget de temps, plafond de déménagements.
  Ils sont gardés d'une visite à l'autre, comme `panel.token-rate`.
- `{#panel.buys}` Case « Acheter au Supermarché » (`purchase.opt-in`),
  décochée par défaut. Elle est gardée d'une visite à l'autre ; la changer
  recalcule le plan.

## Traçabilité

- `{#trace.every-id-has-code-and-test}` Chaque ID de cette spec est cité par au
  moins un test (`test/`) et au moins un fichier de code (tout le dépôt sauf
  `test/` et `docs/` : `src/`, configuration, workflows de CI).
- `{#trace.pending-shrinks}` Tant que le produit n'est pas fini, une liste
  « en attente » nomme les IDs pas encore faits. Un ID de cette liste qui
  devient couvert fait échouer le test tant qu'il n'est pas retiré de la liste.
- `{#trace.no-unknown-id}` Toute citation `@spec` dans le code ou les tests
  désigne un ID de cette spec.
  - E 🔥 : une faute de frappe dans un `@spec` fait échouer le test.

## Tests : DSL métier et drivers

Les scénarios parlent la langue du jeu. Ils ne contiennent ni URL, ni
sélecteur, ni identifiant technique.

```ts
/** @spec satisfaction.liked-present */
scenarioTest("a liked effect from one neighbour adds 2", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 5);
});
```

`scenarioTest` enregistre chaque scénario une fois par driver, comme un test
paramétré. `npm run test:unit` lance les tests sur le driver `unit`,
`npm run test:e2e` les scénarios sur le driver `e2e` ; `npm test` lance les
deux, ainsi que les tests de performance et de propriétés, comme la CI :
les tests unitaires échouent vite, avant les e2e.

| Driver | Ce qu'il exerce | Vitesse |
|---|---|---|
| `unit` | le core et ses cas d'usage, avec un `HotelGateway` en mémoire qui refuse les actions invalides comme le serveur | ms |
| `e2e` | le userscript construit, dans le jeu d'un vrai serveur du remake (bac à sable, `DEV_AUTH=1`, horloge figée à midi), sous le Chrome installé : « Optimiser », lecture du panneau, « Appliquer » ; l'hôtel est écrit en base, et les satisfactions et gains attendus sont ceux du serveur | ~0,6 s |

L'adaptateur HTTP a ses propres tests unitaires, avec un faux serveur et le
JSON réel d'une partie. Un scénario qui demande ce qu'un seul driver sait
faire (déplacer l'horloge, faire refuser une action précise, cliquer dans le
panneau) le dit, et l'autre driver l'ignore en affichant pourquoi.

`{#ci.fast-unit}` Les tests unitaires restent rapides : ce sont eux qu'on
lance à chaque modification. Les tests de propriétés (des centaines d'hôtels
aléatoires comparés à une force brute ou à une simulation de référence)
vivent dans `test/properties/` et ont leur commande, `npm run test:properties`.
Les tests de performance vivent dans `test/performance/` et ont leur commande,
`npm run test:performance`. `npm test` et la CI lancent ces deux suites
séparément entre les tests unitaires et les e2e. Ni la mesure de couverture
ni la campagne de mutation ne les lancent : trop lents pour être rejoués
contre chaque mutant, et le budget CPU ne tiendrait pas sous instrumentation.

## Intégration et livraison continues

- `{#ci.main}` GitHub Actions, développement trunk-based. À chaque push sur
  `main` et sur chaque pull request : types, tests unitaires, tests de
  performance, tests de propriétés, puis build du
  userscript et tests e2e sur ce build. Un test unitaire en échec arrête la CI
  avant les e2e ; les e2e testent toujours le fichier qui sera publié.
- `{#ci.deep-cache}` Avant les tests, le remake est cloné à un commit fixé,
  installé et construit, une seule fois ; la CI le met en cache (clé = le
  fichier qui fixe le commit), même quand les tests échouent. Les e2e tournent
  dans un seul processus, avec un seul serveur et un seul Chrome : mesuré plus
  rapide que plusieurs fichiers en parallèle, qui se gênent. PostgreSQL embarqué (`embedded-postgres`) et le
  Chrome déjà installé ; rien d'autre à télécharger.
- `{#ci.coverage}` La CI mesure la couverture du code par les tests
  unitaires, avec le lanceur de tests de Node lui-même (rapport lcov, limité
  à `src/`), et l'envoie à Codecov. `npm run test:coverage` la mesure en
  local. Un envoi raté ne fait pas échouer la CI.
- `{#ci.mutation}` Chaque nuit, et à la demande, une campagne de mutation
  complète (Stryker, sur `src/core`) tourne à part de la CI, qu'elle ne
  retarde pas. Pas à chaque push : elle dure environ 1 h 30, et le push
  suivant l'annulerait avant la fin. Son rapport part au tableau de bord
  Stryker, sous la version `main`.
- `{#ci.badges}` Le README affiche, sous son titre, l'état de la CI, celui de
  la livraison continue, la couverture et le score de mutation, chacun lié à
  sa page.
- `{#cd.release}` À chaque push sur `main`, release-please tient à jour une
  pull request de release : la version suit les commits conventionnels
  (`feat` → mineure, `fix` → correctif, `!` → majeure ; avant 1.0.0, `feat`
  monte la mineure) et le `CHANGELOG.md` en est tiré. Fusionner cette pull
  request crée le tag `croquemotel-optimizer-vX.Y.Z` et la release GitHub.
- `{#cd.userscript-asset}` Quand une release est créée, le userscript est
  construit à la version de la release et attaché à la release sous le nom
  `croquemotel-optimizer.user.js`.
- `{#cd.auto-update}` L'en-tête du userscript porte sa version, sa licence,
  et des `@updateURL` / `@downloadURL` vers la dernière release : Tampermonkey
  propose seul les nouvelles versions.

## Réparations

- `{#repair.value}` Un larbin libre envoyé dans une chambre vide et abîmée
  la répare : 2 min 30 par point, chaque point payé
  `departure.repair-cost`. Le plan ne répare que pour y placer un client de
  la file : la réparation vaut ce que le séjour de ce client gagne dans la
  chambre propre, moins son prix. Une chambre réparée sans client ne compte
  pas (valeur future, hors périmètre).
  - S : Alice, 5 nuits, dans une chambre à 3 dégâts → réparation puis
    placement.
  - B : une chambre propre n'est jamais réparée (le serveur refuse).
  - B 🔥 : un VIP perd 2 points par dégât, la réparation lui en rend deux
    fois plus.
  - B : une chambre réparée puis détruite au départ coûte 5 points de
    réparation, pas 5 moins ses dégâts actuels.
- `{#repair.before-midnight}` Pas de réparation qui finirait après minuit :
  le client placé à la fin paierait une nuit plus tard.
  - B : 5 points à 23 h 50 → pas de réparation.
- `{#repair.idle-staff}` Les réparations prennent des larbins libres, comme
  les attentions : un larbin fait l'une ou l'autre. Avec n larbins, le plan
  garde les n gestes de meilleure valeur, réparations et attentions
  confondues.
  - Z : aucun larbin libre → aucune réparation.
- `{#repair.deferred-placement}` Le client d'une chambre en réparation, par
  ce plan ou déjà en cours, y est placé à la fin de la réparation. Le plan
  compte ce placement, mais ne l'envoie pas : le serveur refuse un client
  sur un larbin au travail. Le plan suivant, relancé après la fin, le
  place. Dans une chambre en réparation, le plan ne fait rien d'autre
  qu'y poser des équipements : le serveur les accepte pendant le travail du
  larbin, et ils partent tout de suite.
  - S : réparation en cours dans une chambre → le meilleur client de la file
    y est prévu, à la fin.
  - S 🔥 : réparation en cours, Alice aime la chaleur, un radiateur en stock
    → le radiateur est posé tout de suite, Alice entre à la fin.

## Service en chambre

Un client demande parfois une machine (linge, chaussures, frigo, boissons).
Y répondre occupe la machine 30 min et donne +1 de satisfaction ; une
demande manquée ne coûte rien (`fulfillService` et `processServices` du
remake). Cela ne passe pas par le plan : l'outil sert les demandes au fil
de l'eau, tant qu'un onglet du jeu est ouvert.

- `{#service.opt-in}` Case « Répondre aux demandes de service tout seul »,
  décochée par défaut et gardée d'une visite à l'autre. C'est la seule
  action que l'outil fait sans confirmation. La cocher sert tout de suite.
- `{#service.from-api}` Les demandes viennent de `/api/hotel`
  (`guest.serviceType`, `guest.serviceEndHours`), comme les machines
  (`type: "service"`). Une réponse part par
  `POST /api/service-requests/fulfill` avec la chambre (`roomId`).
- `{#service.window}` Une demande est ouverte pendant ses 6 dernières
  heures : le serveur refuse une réponse avant.
  - B : 6 h avant l'échéance → servie ; un peu plus tôt → pas encore.
- `{#service.machine}` Chaque machine libre, construite et du bon type, sert
  une demande.
  - M : trois demandes de linge, deux machines à laver → deux servies.
- `{#service.most-urgent}` La demande qui expire en premier passe en premier.
- `{#service.no-machine}` Une demande ouverte sans machine du bon type dans
  l'hôtel est comptée et affichée : seul le joueur peut en construire une.
- `{#service.next-check}` L'outil relit l'hôtel au plus tard une heure de jeu
  après, plus tôt si une machine se libère pour une demande ouverte.
  - B 🔥 : une demande refusée alors qu'une machine est libre attend cette
    heure, au lieu d'être renvoyée en boucle.
- `{#service.crystal-ball}` Avec le talent « Boule de cristal »
  (`service_medium`), l'outil revient à l'heure exacte où la prochaine
  demande s'ouvre. Sans lui, il n'utilise pas cette heure, que le jeu cache
  au joueur : il la découvre à la vérification suivante.
- `{#service.refusal}` Un refus du jeu n'empêche pas de servir les autres
  demandes ; sa raison est affichée.
- `{#service.failure}` Jeu injoignable → l'outil le dit et réessaie dix
  minutes plus tard.
- `{#service.status}` Sous les réglages, le panneau dit ce que la dernière
  vérification a fait et quand aura lieu la suivante.

Limite connue : le jeu refuse un Cadeau à un client qui a déjà un bonus
(`PresentForbidden`). Un client servi ne peut donc plus en recevoir.

## Plus tard (planifié)

Ces mécaniques changent la satisfaction ou l'argent. Elles entrent dans le
périmètre du produit, après les lots actuels. Elles auront leurs propres
règles et IDs quand leur lot commencera :

1. **Services dans le plan** : les demandes à venir ne comptent pas dans les
   recettes estimées, et le service en chambre les sert par urgence, pas par
   gain.

## Hors périmètre

- Décorations (plantes, tableaux, canapés) : purement cosmétiques en jeu.
- Larbins à l'accueil : ils accélèrent les arrivées, une valeur future.
- Construire, améliorer ou agrandir : des choix d'investissement.
- Sacrifices à l'Institut du Bonheur : ils servent la recherche, pas l'argent.
  Un sacrifice fait par le joueur arrive dans la photo (`troubleCount`) et le
  plan suivant en tient compte.
- Retirer un équipement.
- Valeur au-delà du séjour des clients actuels : clients futurs qui
  profiteront d'un équipement, Hypno-chat qui en attire un autre.
- Usure ordinaire des chambres et des équipements.
- Événements aléatoires du serveur pendant l'application d'un plan.
- Deux onglets qui appliquent en même temps.
- Dessin sur le canvas PIXI.
- Minification du userscript : le code reste lisible, pour que chaque joueur
  puisse vérifier ce qui agit avec sa session. Le gain de taille serait
  négligeable (environ 40 Ko).
- API pour le bot Discord : un adaptateur à venir. Un serveur ne peut pas lire
  `/api/hotel` sans le cookie de session du joueur, ce qui reste à décider.

## Diagnostic de performance

- `{#panel.diagnostic}` Dans le panneau, « Diagnostic du calcul » indique la version,
  les réglages, la durée de lecture, la recherche principale, les colis, le recours
  éventuel à la page et son attente. Le temps du plan retenu correspond à sa
  sélection pendant la preuve, ou à la fin de la phase heuristique qui le fournit.
  Les compteurs du plan principal mesurent les
  visites de dispositions exhaustives (répétitions comprises) et les évaluations
  locales avec ou sans réutilisation. Un plan en cache garde le diagnostic initial.
  Le téléchargement JSON local permet de rejouer le calcul avant application,
  avec des alias ordonnés et sans réponses HTTP brutes ni identité du joueur.
