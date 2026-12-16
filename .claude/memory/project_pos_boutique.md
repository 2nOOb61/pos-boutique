---
name: project-pos-boutique
description: "État du projet POS Boutique — stack, architecture, fonctionnalités implémentées, déploiement"
metadata: 
  node_type: memory
  type: project
  originSessionId: be9a533d-507f-446e-b2d4-7b1f3dd1ae12
  modified: 2026-11-16T08:26:45.770Z
---

## Projet : FOREVER MG POS Boutique

**Repo GitHub** : https://github.com/2nOOb61/pos-boutique  
**Branche principale** : main  
**Répertoire local** : C:\Users\Gino Ramiada\Desktop\appscit\Nouveau dossier (2)\pos-boutique

### Stack
- Frontend : HTML + JS vanilla + Tailwind-like CSS custom (style.css)
- Backend : Google Apps Script (Code.gs) — connecté à Google Sheets comme base de données
- PWA : Service Worker (sw.js), manifest.json
- Déploiement clasp : `.clasp.json` configuré, projet GAS ID présent

### Google Sheet (base de données)
ID : `1Lsf_OhhuKYlSE3S_OpJwzUEy78LBdFDj_1dmYuT70eo`
Feuilles : Produits, Ventes, MouvementsStock, Utilisateurs, Réservations, Commandes, Dossiers, Taches, Operateurs, JournalAcces, **Matieres**, **MouvementsMatieres**

**⚠️ Accès (vérifié le 2026-11-16)** : le connecteur Google Drive de Claude
(compte `commercial4evermg@gmail.com`) **n'a PAS accès à ce classeur** —
`get_file_metadata` sur l'ID renvoie « Requested entity was not found », alors
qu'il voit les autres classeurs FOREVER MG du compte. Le classeur POS appartient
donc à un autre compte Google. Toute idée de faire lire le POS par Claude via
Drive suppose d'abord de le partager avec `commercial4evermg@gmail.com`.
✅ **L'API `/exec` EST joignable depuis Claude Code** (vérifié le 2026-11-26, contredit
la note précédente) : `curl -sS -L -G --data-urlencode "payload=<json>" "<url>/exec"`
renvoie bien le JSON de l'action. C'est le smoke test à faire après chaque `clasp deploy` :
une action inconnue répond « Action GET inconnue », une action câblée répond son propre
message. Utiliser un id bidon pour ne rien écrire. Voir `POS_AUTO_instructions_claude.md` à la racine.

### Fonctionnalités implémentées (commits récents)
- **Catalogue prix & mesures** (2026-11-27, pas encore commité) — page `catalogue`
  (groupe « Stock & Achats », rôles admin/gestionnaire/commerciale/caissier/comptable/chef_atelier)
  + dossier `catalogue/` (générateur Node hors ligne). **FRONT UNIQUEMENT** : tout est recalculé
  dans le navigateur depuis `sales`/`commandes`/`reservations`/`products` déjà en mémoire —
  aucune action GAS, aucune colonne, donc **ni `clasp push` ni `clasp deploy`**.
  APP_VERSION 248, CACHE_NAME v248, `?v=20261127-catalogue-prix-mesures`.
  **Pourquoi** : la feuille Produits ne porte que ~24 fiches tarifées pour ~930 libellés vendus ;
  le prix réel vit dans les 2 946 lignes d'articles de l'historique et les dimensions sont
  écrites à la main (nom de l'article, champ `perso`, notes de commande). 674 lignes seulement
  (23 %) portent une dimension lisible — le reste n'en a pas de saisie, c'est la limite du module.
  ⚠️ **Le module `CATALOGUE PRIX & MESURES` d'app.js (préfixe `_cat`) DOUBLE volontairement
  `catalogue/mesures.js` et `catalogue/familles.js`** (app.js n'a pas de modules) : toute règle
  ajoutée d'un côté doit l'être de l'autre. Contrôle de parité :
  `sed -n '/^\/\* =\+$/,$p' app.js > catalogue/.cache/module.js` puis faire tourner ce module en
  Node sur les mêmes données et comparer à `catalogue.json` (0 écart au 2026-11-27).
  ⚠️ **Piège d'extraction désamorcé** : l'unité d'un groupe de dimensions peut être la première
  lettre du mot suivant — « atao 10X12cm **m**itsangana » se lisait 1000 × 12, « 50X25cm **m**isy »
  5000 × 25. D'où `U = '(?:mm|cm|m)(?![a-wyz])'` (seul le « x » du séparateur est toléré derrière,
  pour « 83cmx189cm ») et le refus de propager un « m » emprunté à un autre terme sur une valeur
  ≥ 50. Avant correction, l'Ar/m² de la famille Plaques était faux (182 000 au lieu de 524 000).
  Page de consultation publiée en artifact : https://claude.ai/artifact/NPpJ5EMHWFV915rTK2AKFZ
  ⚠️ **`loadSalesFromScript` ne ramène qu'environ 500 ventes** (`handleGetSales` IGNORE le
  paramètre `offset`, la pagination de app.js rejoue donc la même page et déduplique) : la page
  du POS voit moins de ventes que le générateur, qui appelle `getSales&limit=10000`.
- **Échéance par tâche + planning du jour** (2026-11-26, `b387e53` — **poussé sur main ET
  déployé**, version GAS 147) — chaque tâche porte SA date : le jour où CET opérateur doit avoir fini
  CETTE étape. Avant, une tâche de dossier n'avait que les dates du DOSSIER, les mêmes
  pour tous ses intervenants.
  ⚠️ **AUCUNE migration n'a été nécessaire** : la **colonne 14 `Echeance`** de la feuille
  Taches EXISTAIT déjà (les tâches libres s'en servaient, cols 13-15 =
  Priorite/Echeance/Photos) et `handleGetTaches` la renvoyait déjà (`t.echeance`).
  Il manquait seulement de l'ÉCRIRE sur une tâche de dossier. À vérifier avant de croire
  qu'un champ de tâche demande une colonne : la feuille va jusqu'à 17 (16 Equipe, 17 Subtasks).
  Backend : `handleAttribuerTache` écrit la col 14 **en format TEXTE** (`setNumberFormat('@')`)
  — sinon Sheets reconvertit `2026-11-27` en Date et le fuseau du script la décale d'un jour à
  la relecture. Nouvelle action **`setTacheEcheance`** (`handleSetTacheEcheance`) pour poser /
  changer / retirer après coup : n'écrit QUE la col 14, ne touche ni pointage ni progression.
  `_normEcheance_` n'accepte que `yyyy-MM-dd` et **refuse** le reste au lieu de le deviner.
  Journal `TACHE_ECHEANCE`.
  Front : champ + raccourcis dans le modal d'attribution (**vide par défaut** — le préremplir
  avec la date de production donnerait à chaque étape la même date), modal `echeanceModal`
  ouvert par une puce `.btn-attr-ech` à côté de chaque opérateur dans le panneau Attribution
  (rouge une fois dépassée), gating `_peutReaffecterTache` (admin + chef).
  **Les tâches LIBRES sont exclues** de ce chemin : elles ont leur propre échéance sauvée par
  `saveTacheLibre`, qui pourrait réécrire la cellule.
  `_tacheRetardFlag` compte désormais l'échéance de la tâche **avant** celle du dossier.
  Tableau : bascule **« Par métier / Par jour »** (`_kbGroup`, mémorisé en localStorage
  `pos-kb-group`) — par jour les bandes deviennent En retard / Aujourd'hui / Demain /
  Plus tard / Sans échéance / Terminées (`_ECH_BUCKETS`, `_echBucket`).
  `operateur.html` : liste rangée par journée, badge d'échéance, KPI « À rendre »
  (jour + retards). Le poste **LIT** l'échéance, il ne l'écrit jamais.
  Ses helpers `_opEchBucket`/`_opDaysUntil` **doublent** volontairement ceux de app.js
  (fichier autonome) — les garder identiques.
  APP_VERSION 237, CACHE_NAME v238, `?v=20261126-echeance-tache`.
  Le front ne marche pas sans le déploiement GAS — les deux sont partis ensemble le 2026-11-26.
- **Grille PAO dans le calendrier** (2026-11-26, `e86c3a4` — **poussé sur main**, donc en
  ligne sur GitHub Pages) — troisième
  grille « PAO / Conception » sur la page Calendrier, à côté de Production et Livraison.
  **FRONT UNIQUEMENT** : aucune colonne, aucune action GAS, donc pas de `clasp push`.
  **Axe de date = `dateBAT`** (col X Commandes, saisie à la commande, recopiée sur le
  dossier par `_syncDossierDates`) — elle existait déjà partout (fiche, tiroir, Attribution,
  planning imprimé) SAUF dans le calendrier. On n'a PAS repris l'échéance de livraison :
  c'est déjà ce que fait `renderBatCalendar` (Suivi BAT), qui répond à une autre question.
  Fonctions : `_calPaoEvents` / `_calPaoByDay` / `_calRenderPaoMonth` / `_calPaoChip` /
  `_calPaoNoDateHtml` / `_calPaoKpi` / `_calRenderPao`, posées juste avant `renderCalendrier`.
  **Deux garde-fous à connaître** : (1) `_calPaoActive` écarte les dossiers annulés, clôturés
  et ceux dont le statut a dépassé l'étape BAT — sinon toute la production remonterait ;
  (2) `_calPaoVisibles` n'affiche que les étapes ENGAGées (tâche attribuée ou état posé),
  sinon la première seule — sans ça chaque dossier d'avant BAT affichait « PAO · Modifs · BAT »,
  des modifs jamais demandées. Les étapes sont lues par `_tachesEff` (pointages + états manuels),
  avec l'index `_tachesParDossier()` : sans lui c'était O(dossiers × 3 × taches) à chaque rendu.
  Dossiers avec PAO ouverte mais SANS date BAT → bandeau « PAO en cours sans date de BAT »
  sous la grille (réutilise les classes `bcal-nodate`), et seulement ceux déjà « touchés »
  par la PAO (`_calPaoTouched`) : il n'existe aucun drapeau « ce dossier ne demande pas de PAO ».
  `.cal-grid-wrap` passe en `repeat(auto-fit,minmax(330px,1fr))` — 3 colonnes à 1600px,
  2 à 1024px, 1 en mobile ; puce `calPaoToggle` pour masquer la grille. **Le rôle `pao` a
  reçu l'accès à la page** (`PAGE_ACCESS.calendrier` + `data-roles` du bouton nav et de la
  page) ; il n'est pas dans `_DELIV_MONEY_ROLES`, donc les montants restent masqués.
  `printCalendrier` imprime une 3e page quand la grille est affichée. APP_VERSION 236,
  CACHE_NAME v237, `?v=20261126-calendrier-pao`.
  ⚠️ **Angle mort** : si `dateBAT` est peu renseignée en pratique, la grille restera vide
  et tout tombera dans le bandeau — pas vérifiable depuis Claude (classeur non partagé).
- **Annulation d'un dossier** (2026-11-23, `d2d0066` — poussé depuis : vérifié le 2026-11-26,
  le remote était déjà à `fcdf5f8`) —
  bouton « Annuler le dossier » en pied du bloc Pilotage (`openAnnulDossier` → modal
  `annulDossierModal`), admin + chef_atelier. La RAISON choisie décide de la propagation :
  `COMMANDE` (le client a annulé — coche d'office « annuler aussi la commande ») ou
  `PRODUCTION` (l'atelier arrête, la commande peut tenir). La propagation réutilise
  `_applyCommandeCancel` / l'équivalent réservation : stock restitué, Sheet à « Annulée ».
  Backend : action **`annulerDossier`** (`handleAnnulerDossier`, + `retablir:true`).
  **Nouvelle colonne `Annulation` = col Q (17)** de la feuille Dossiers, JSON
  `{on,par,le,motif,source}`, créée à la volée (`_ensureAnnulationCol_`).
  ⚠️ **C'est un MARQUEUR, pas un statut** — la colonne Statut est recalculée d'après les
  tâches à chaque pointage (`_computeDossierProgress_`), donc un « ANNULE » écrit là
  serait effacé au premier pointage. `majProgressionDossier_` et `handleRecalcProgression`
  sortent dès qu'ils voient le marqueur : l'avancement reste figé.
  Tâches : les NON TERMINÉES sont **supprimées** (`_supprimerTachesOuvertes_`) — c'est ce
  qui vide les postes opérateurs ; les TERMINÉES restent au compte de qui les a faites.
  Contrairement à la clôture, on ne passe PAS tout à TERMINE : un abandon ne crédite
  personne. Le rétablissement ne les ramène pas (il faut réattribuer).
  Vues : cockpit Production / Tableau / Blocages / Suivi écartent les abandonnés (sinon
  leurs tâches terminées les font repasser pour des dossiers en cours), KPI `annule` à
  part. **L'Attribution est le seul écran qui les garde** (puce « Annulés », chip
  « Abandonné », ligne en retrait) : c'est de là qu'on les retrouve et les rétablit.
  `handleSaveDossier` (12 colonnes, idempotent) et `handleUpdateDossier` (ciblé) ne
  touchent pas la col Q — vérifié.
- **Note d'étape + collaborateurs marqués** (2026-11-23, `fc54187`) — chaque étape du
  « Pilotage des étapes » (`_etapesManuellesHtml`) porte une note libre et une liste de
  collaborateurs, via le modal `etapeNoteModal` (`openEtapeNote` / `saveEtapeNote`).
  Lecture pour tous, écriture `_peutPiloterEtapes()` (admin + chef_atelier).
  Backend : action **`setEtapeNote`** (`handleSetEtapeNote`), note bornée à 1000 car. et
  20 collaborateurs — la cellule EtatsManuels porte TOUT le pipeline et Sheets s'arrête
  à 50 000 car. Aucun recalcul de progression : une annotation n'est pas un état.
  **Choix de stockage** : note/collabs vivent sur la MÊME entrée JSON que l'état
  (colonne `EtatsManuels`) mais sous des clés distinctes — `note`, `collabs`,
  `noteePar`, `noteeLe` à côté de `st`, `par`, `le`. Pas de colonne, pas de migration.
  ⚠️ **Piège désamorcé à connaître avant de retoucher à `EtatsManuels`** : le système
  traitait « une clé présente » comme « dossier piloté », ce qui fait entrer les étapes
  d'ATELIER dans le pipeline (A_FAIRE par défaut) et change la progression. Commenter
  une étape aurait donc modifié l'avancement du dossier. La règle est resserrée des
  deux côtés — `_aEtatsManuels` (app.js) et `_aEtatPose_` (Code.gs, nouveau) ne comptent
  QUE les entrées portant un `st` réel. Une note laisse l'étape sous son pointage.
  Trois chemins écrasaient l'annotation, ils la préservent maintenant : poser un état,
  retirer un état (**front ET back** — le front faisait sa propre écriture optimiste
  `{st,par,le}` et jetait le reste, bug attrapé au test), et `_cloreEtatsManuels_`.
  L'entrée n'est supprimée que lorsqu'elle ne porte plus rien.
- **Modifier l'opérateur d'une tâche attribuée** (2026-11-23) — crayon `.btn-attr-reassign` posé
  à côté du badge de statut de chaque opérateur dans le panneau Attribution
  (`renderAttrPanel`, app.js) → modal `reassignModal` : liste radio des utilisateurs actifs,
  équipe Jour/Nuit, case « Remettre l'étape à faire », commentaire, et un bouton **Retirer**.
  Backend : action **`changerOperateurTache`** (`handleChangerOperateurTache`) qui réécrit la
  SEULE colonne Operateur (6) de la ligne — même ID de tâche, même étape, pointage conservé
  par défaut (passation de relais). `resetPointage:true` remet A_FAIRE + efface
  DateDebut/DateFin puis **recalcule** `majProgressionDossier_`. Refuse un opérateur déjà
  présent sur la même étape du même dossier (deux lignes compteraient l'étape deux fois).
  Journalise `TACHE_REASSIGN`. **`handleDeleteTache` étendu** au passage : il recalcule
  désormais la progression du dossier et journalise `TACHE_DELETE` — sans ça, retirer un
  opérateur laissait le dossier figé sur l'avance que sa tâche lui donnait.
  **Avant cette version, une attribution était définitive** : seul « Réinitialiser les
  tâches » (dossier entier) permettait de corriger un nom. Gating purement front
  (`_peutReaffecterTache()` : admin + chef_atelier), conforme à la note « le backend ne
  garde RIEN » plus bas. `operateur.html` n'a PAS bougé : il reconstruit `tasks` à chaque
  `getTaches`, donc la tâche bascule d'un poste à l'autre au polling suivant.
- **Report de livraison** (2026-10-29) — bouton orange « Reporter la livraison » dans le tiroir
  de la page Livraisons (`_delivDrawerActions`) → modal `reportLivModal` (raccourcis +1/+2/+3j/+1 sem.,
  motif, case « décaler la production du même nombre de jours »). Un seul appel GAS
  `reporterLivraison` écrit les TROIS endroits où la date fait foi : source commerciale
  (Commandes col J + col W, Réservations col 26), dossier de production (Dossiers col I)
  et journal `LivraisonsJournal` (mouvement `REPORT`, note « 26/10/2026 → 05/11/2026 · motif »).
  **Choix de conception** : l'historique des reports N'A PAS de colonne dédiée — `_livReportInfo()`
  recompte les reports et retrouve la date promise au départ en relisant le journal. Aucune
  migration de feuille, et tous les postes voient le même historique. La feuille `Livraisons`
  (état terrain parti/livré/retour) n'est pas touchée : un report ne sort pas une course de la rue.
  Gating purement front : `_DELIV_REPORT_ROLES` (admin, caissier, commerciale, gestionnaire,
  chef_atelier) — le livreur constate, il ne replanifie pas. File hors ligne
  `pos-pending-liv-reports` ; un refus explicite du serveur n'est jamais rejoué.
- **Module Matières premières** (2026-10-28) — page `matieres` (admin/gestionnaire/chef_atelier) :
  fiches matière + journal des mouvements. Deux feuilles GAS (`Matieres`, `MouvementsMatieres`).
  Règle de conception : le stock matière ne bouge QUE par `handleMouvementMatiere` (LockService,
  Stock_Avant/Stock_Apres tracés) — la fiche ne porte le stock qu'à la création. Sortie en
  négatif refusée sauf `force:true`. Distinct de la feuille `Produits` (stock marchand vendu
  en caisse). Bouton « → Stock » sur les demandes d'achat COMMANDE/RECU → `receptionnerAchatEnStock`.
  Pas encore de déduction auto depuis la fiche Finition ni de nomenclature (BOM) : choix assumé.
  Catalogue amorcé le 2026-10-29 : **32 fiches** reprises des consommables de `FICHE_FINITION_DATA`
  (plexi, bois, MDF, Alucobond, papiers `Pn001`/`Pm001`/`Pb001`/`Pe001`, colles, adhésifs, lasures),
  toutes à **stock 0 / seuil 0 / prix 0** — les quantités réelles attendent un passage d'inventaire
  (mouvement type AJUSTEMENT). Les codes papier reprennent exactement ceux de la fiche Finition,
  pour qu'une déduction automatique puisse s'y brancher plus tard sans réconciliation.
- **Saisie rapide commerciale** (commit `6a47cc8`) — bouton "Saisie rapide" dans la toolbar Commandes, parser de texte WhatsApp/email → commande enregistrée directement avec dossier production + sync GAS
- Briefing client visible dans panel Attribution après chargement GAS
- Briefing client dans commande et réservation
- Fix collision dossierId multi-navigateurs
- Tâches libres visibles dans operateur.html

### Impression du calendrier par phase (2026-12-16, EN LIGNE)

Les trois grilles de la page Calendrier s'impriment désormais séparément, sur le même
modèle que la PAO qui était seule à le savoir faire : bouton **Imprimer** dans l'entête
de *Production planifiée* et de *Livraison / retrait client* → `printCalendrierGrille(kind)`.
Chaque feuille = la grille du mois affiché PUIS la liste des commandes sans date, avec une
dernière colonne vide à remplir à la main (comme « PAO en cours sans date de BAT »).
Le tableau mensuel est sorti de `printCalendrier` (`_calGridPrintTable`) : la feuille d'une
grille seule et celle du mois entier posent les mêmes cases.

⚠️ **Côté production, les réservations sont hors périmètre de la liste « sans date »** :
`_collectDeliveries` leur laisse `dateProd` TOUJOURS vide (le modèle ne leur donne pas de
date de production), elles rempliraient la feuille sans rien à y dater. Elles figurent bien
dans la liste client sans date. Une commande déjà livrée / retirée est exclue des deux.

**FRONT UNIQUEMENT — ni `clasp push` ni `clasp deploy`** : Code.gs n'est pas touché et le
déploiement en service répondait déjà `SERVER_VERSION 10` au ping. Publié par `git push`
sur `main` → GitHub Pages. Commits `3405152` (la fonctionnalité) et `a2bc2d5` (les
marqueurs). APP_VERSION **264 · 2026-12-16**, CACHE_NAME **v265**,
`?v=20261216-impression-calendrier`.

### Suivi BAT en feuille + arborescence Drive par client (2026-12-15, EN SERVICE)

**Ce qui existait déjà** : les BAT sont écrits dans la feuille `BATs` du classeur POS
depuis le début (22 colonnes, upsert par ID, action `addBat`) — 807 lignes / 362
dossiers au 2026-12-15. Ce n'était pas une table lisible : ni client, ni phase, dates
ISO, colonne `Files` en JSON. Les fichiers partaient TOUS à plat dans `POS_PiecesJointes`.

**Ajouté** (Code.gs, `SERVER_VERSION` 3) :
- Action **`setupSuiviBat`** → pose deux onglets de FORMULES dans le classeur POS :
  `SUIVI BAT` (une ligne par round, 20 colonnes) et `SUIVI BAT - DOSSIERS`
  (une ligne par dossier = état courant, trié par attente décroissante, + compteurs
  « à qui la balle »). **Aucun déclencheur, aucune recopie serveur** : les formules
  lisent `BATs` et `Dossiers`, donc la vue suit le POS à la seconde et survit à tout.
  Relancer l'action est sans danger (elle réécrit les formules).
- Arborescence **`POS_Clients/<CLIENT>/<N° commande>/{1-Simulations, 2-BAT, 3-Retours,
  4-Fichiers finaux}`**, créée à la volée. Clé = **DossierId, jamais le numéro** : un
  même dossier porte parfois deux numéros selon le poste qui a écrit la ligne BAT
  (`D_CMD_Cmsymi50e768l` = « CMD-470 » ET « CMD-260818-151243 »). Client et numéro
  sont relus dans la feuille `Dossiers`, qui fait foi. Mémorisée dans une feuille
  **`DossiersDrive`** (cache : après la 1ʳᵉ fois, aucun appel Drive).
- `handleUploadFile` accepte `dossierId` + `kind` et range le fichier dans la bonne
  branche ; **tout échec se rabat sur `POS_PiecesJointes`** plutôt que de perdre le
  fichier. Les autres appelants d'`uploadFile` (photos de commande, achats…) sont
  inchangés, faute de `kind`.
- Action **`rangerFichiersBat`** : DÉPLACE les fichiers déjà sur Drive dans la bonne
  branche. Déplacer et non copier = l'ID du fichier ne change pas, donc tous les liens
  déjà écrits dans `BATs` restent valides. Mode PLAN par défaut, chunkée (curseur en
  ScriptProperties, `limite` ~120 fichiers), idempotente.
- Front : bouton « Dossier Drive ↗ » dans la section Épreuves (`batOpenDriveFolder`,
  ouvre l'onglet AVANT l'appel sinon le pop-up est bloqué). APP_VERSION 263,
  CACHE_NAME v264, `?v=20261215-suivi-bat-drive`.

⚠️ **Défaut de données trouvé au passage** : la feuille `BATs` porte au moins une
ligne EN DOUBLE pour un même ID (`BATmx2vsm53d7fa`, dossier `D_CMD_Cmwyon5p51s6j`).
`handleAddBat` s'arrêtait au PREMIER ID trouvé : la seconde ligne restait figée sur
« à envoyer » alors que le BAT était validé le 2026-12-10, et `getBats` renvoyait donc
deux objets contradictoires pour le même round. Corrigé des deux côtés — `handleAddBat`
réécrit TOUTES les lignes de l'ID (rien n'est supprimé, elles convergent) et prend pour
référence la plus avancée (`BAT_STATUS_RANK_`) ; la colonne « Dernier round ? » départage
createdAt → version → decidedAt. **Chercher d'autres doublons avant de se fier à un
compte de BAT.**

⚠️ **`">"&""` ne compte RIEN dans un COUNTIFS Sheets** : le fantôme passait le test de
départage tant que la comparaison se faisait sur une cellule vide. Tester `=""` à part
(`COUNTIFS(...,"<>")`).

**Les deux vues sont CLASSÉES PAR MOIS** (demandé le 2026-12-15) : colonne « Mois » en
tête, lignes triées du plus récent au plus ancien. Trois contraintes apprises en le
faisant :
- On ne peut pas trier des colonnes indépendantes : la feuille 1 est désormais **UNE
  seule formule**, `SORT(FILTER(HSTACK(...21 expressions...)))`. `HSTACK`, jamais `{a,b}`.
- **La clé de tri est la chaîne ISO BRUTE de `BATs!L`**, pas la date convertie :
  « 2026-12-15T… » se trie alphabétiquement dans l'ordre chronologique, et une chaîne
  vide finit en QUEUE. Sur la date convertie, toute ligne à l'horodatage illisible
  serait remontée en tête (en ordre décroissant le texte passe avant les nombres).
- **Le nom du mois vient d'un `CHOOSE(MONTH;…)`, jamais de `TEXT(d;"mmmm aaaa")`** :
  les codes de format de TEXT sont traduits selon la langue du classeur.
La feuille 2 ne trie plus : `FILTER` conserve l'ordre de sa source. Elle a donc perdu
le tri par urgence (Gino l'a accepté explicitement après avertissement).
Colonnes décalées de 1 : « Dernier round ? » est en **T**, « Qui a la balle » en **G**
sur la feuille 2, compteurs en **P/Q**.

**Fichier partagé séparé** : `SUIVI BAT — FOREVER MG`
(`18b7Hc8wRZxcJ-MlSt0WL7jt1jr4ULPmQ5mirEJJ_JT0`, propriétaire commercial4evermg),
deux onglets alimenés par IMPORTRANGE du classeur POS (`A1:N450` et `A1:U1100`).
Créé parce que **masquer ou protéger un onglet ne protège RIEN** : masquer se défait
en deux clics, protéger n'empêche que l'édition. La seule frontière est un autre
fichier — le classeur POS contient Ventes, Encaissements, Utilisateurs, JournalAcces.
→ **IMPORTRANGE exige une autorisation donnée depuis un NAVIGATEUR SUR ORDINATEUR**
(message exact : « Please use a desktop web browser to connect this sheet »). Aucune
API ne peut la donner. **UN seul clic suffit pour tout le fichier** : l'accord se noue
entre deux classeurs, pas par onglet ni par formule.
→ IMPORTRANGE **conserve les liens** des cellules HYPERLINK (vérifié cellule par
cellule : le champ `hyperlink` est bien transmis). J'avais annoncé le contraire à tort.

⚠️ **Les dossiers Drive de l'arborescence ne sont PAS partagés** : `setSharing` n'est
appliqué qu'à `POS_PiecesJointes` et aux FICHIERS, pas aux dossiers créés par
`_dossierDriveFolders_`. Les droits Drive étant **hérités**, il suffit de partager la
racine `POS_Clients` UNE fois : tout en découle, y compris les dossiers futurs.

⚠️ **Course à la création d'arborescence**, constatée en production le 2026-12-15 :
deux `handleAddBat` simultanés pour un même dossier ont créé chacun leur jeu de quatre
sous-dossiers (Marie Annick / CMD-261214-104400, deux lignes à 12:58:33). Corrigé par
un verrou **pris séparément**, autour de la seule création, avec **relecture après
l'attente** — sans cette relecture le verrou ne sert à rien. Son échec reste doux :
`handleAddBat` relâche son propre verrou AVANT d'appeler la création, et un verrou
occupé renvoie un échec que les trois appelants savent absorber.

⚠️ **Une action Apps Script qui travaille en masse a besoin d'un budget de TEMPS,
pas d'une limite en nombre d'éléments.** `rangerFichiersBat` avait une limite de 120
fichiers : la passe a été tuée à 5 min 40 par le plafond de 6 minutes, parce que le
coût réel n'était pas le fichier mais la création d'une arborescence (~10 s : dossier
client + dossier commande + 4 sous-dossiers). Conséquences d'une passe tuée :
le curseur de reprise n'est PAS enregistré (il l'est en fin de fonction) et le POST
ne rend **aucune redirection** — le client n'a rien à lire et croit à un échec réseau,
alors que le serveur a bien travaillé.
→ Budget de 4 min 30 (`Date.now() - t0 > 270000`), arrêt net, curseur enregistré,
réponse lisible. Le compte rendu renvoie `secondes` et `arretePourTemps`.
→ **Vérifier par le JOURNAL, pas par la réponse HTTP** : `JournalAcces` a montré
l'heure de chaque `BAT_DRIVE_ARBO` et l'absence de l'entrée finale, ce qui a daté
la coupure à la seconde.

⚠️ **FAUX : « GAS `setFormula` écrit toujours en en-US »** — c'est ce que j'ai cru le
2026-12-15, et la pose des feuilles est sortie **entièrement en `#ERROR!`** sur le
classeur POS. `setFormula` enregistre la chaîne TELLE QUELLE ; c'est le **classeur**
qui la relit selon SA langue. Le classeur POS est en **`fr_FR`** : une formule écrite
avec des virgules y échoue sur toutes les cellules, même
`=ARRAYFORMULA(IF(BATs!A2:A="","",BATs!D2:D))`.
→ `handleSetupSuiviBat` **sonde** le classeur (`=SUM(1,2)` en Z1 : 3 = virgules,
1,2 = point-virgules) et convertit via `_fSepApply_`, qui ne touche pas aux virgules
situées dans une chaîne. Le séparateur retenu part dans le journal (`SUIVI_BAT_SETUP`)
et dans la réponse de l'action.
→ **Ne JAMAIS écrire de littéral de tableau `{a,b}` dans une formule posée par GAS** :
son séparateur de colonnes vaut `,` en en-US mais `\` en fr_FR, et `;` y désigne les
LIGNES — la conversion le casserait sans bruit. Utiliser une plage contiguë
(`VLOOKUP(clé, Dossiers!A:C, 3, FALSE)` au lieu de `{A:A,C:C}`) ou `CHOOSECOLS`.
→ **Un classeur de test doit avoir la MÊME langue que la production** (fr_FR). Le
passer en en_US « pour imiter GAS » rend le test inutile sur ce point précis.

### Droits : le backend ne garde RIEN (vérifié le 2026-10-19)
`handleSetEtapeManuelle`, `handleAttribuerTache`, `handlePointerAction` n'ont AUCUN
contrôle de rôle dans Code.gs. Les restrictions sont purement front : `_peutPiloterEtapes()`
(app.js, admin+chef_atelier) et `ETAPE_ROLES` (operateur.html). Élargir ce que l'atelier
peut faire ne demande donc pas de toucher au backend — mais rien n'empêche non plus un
appel direct à `/exec`. À garder en tête avant de supposer qu'une étape est protégée.

### Architecture commandes (data structure)
```js
commande = { id, date, caissier, clientName, clientContact,
  deliveryMode:'retrait'|'livraison', adresseLivraison, fraisLivraison,
  dateLivraison, items:[{name,qty,price,custom}], notes, photos:[],
  subtotal, remise, total, accompte, restant,
  depositMethod, depositProvider, depositRef,
  status:'pending'|'completed'|'cancelled', dateFinalisation, saleId, dossierId }
```

### Fonctions clés app.js
| Fonction | Rôle |
|---|---|
| `saveCommande()` | Crée une commande via le modal standard |
| `saveCommandeRapide()` | Crée une commande via saisie rapide (texte collé) |
| `parseCommandeText(txt)` | Parse le texte brut → objet commande |
| `_createDossierFromSource(type, src)` | Auto-crée un dossier production |
| `syncCommandeToSheets(cmd)` | Sync GAS |
| `renderCommandes()` | Affiche la liste commandes |

### Format texte saisie rapide (reconnu par parseCommandeText)
```
Client #13336
Client : ANDRIAMAHEFA Harilala
Contact : 34 63 103 49
Lieu : Récupération en boutique
Commandes :
• article × qty (prix Ar × qty = total Ar)
Total : XXX Ar
Avance : XXX Ar
Reste à payer : XXX Ar
```

### Déploiement (vérifié le 2026-10-16)
Deux cibles séparées — ne pas les confondre :
- **Front** (index.html, app.js, style.css, sw.js, **operateur.html**) → **GitHub Pages**
  sur `main` : https://2noob61.github.io/pos-boutique/ — un simple `git push origin main`
  suffit, clasp n'y est pour rien (`.claspignore` exclut app.js / index.html / style.css / sw.js).
  ⚠️ **operateur.html est un fichier FRONT**, malgré son absence de `.claspignore` :
  Code.gs n'appelle jamais HtmlService (vérifié le 2026-10-19), Apps Script ne le sert
  donc pas. Les opérateurs l'ouvrent sur GitHub Pages
  (https://2noob61.github.io/pos-boutique/operateur.html) et il tape l'API `/exec` via
  sa constante `GAS_URL`. Le modifier ne demande NI `clasp push` NI `clasp deploy` —
  seulement `git push` + un bump de `CACHE_NAME` (le service worker le met en cache
  stale-while-revalidate comme tout `.html`).
- **Backend API seulement** (Code.gs, appsscript.json) → `clasp push`
  **PUIS une nouvelle version** : le déploiement utilisé par le front
  (`AKfycbx94vam…/exec`) est figé sur un numéro de version, donc `clasp push`
  seul ne change RIEN pour les postes. Activer avec :
  `clasp deploy -i AKfycbx94vamSaYqKyD3CNbdvy3Ue7wl4DJkANdRWBmkt483NKzp1Wk1aEkTazS_Dtc8YekIug -d "vNNN - …"`
  (version **147 = « v237 - echeance par tache », le 2026-11-26** ;
  avant : 146 = « v235 - bouton urgent dossier » ; 145 = « v234 - annulation dossier » le 2026-11-23 ;
  avant : 144 = « v233 - note d etape et collaborateurs » le même jour ;
  avant : 143 = « v232 - modifier operateur attribution » le même jour ;
  avant : 137 = « v231 - Matieres premieres » le 2026-10-28). `clasp deployments` liste l'état.
  ⚠️ **En GET, les actions d'ÉCRITURE passent par `?payload=<json>`** : les paramètres
  à plat (`?action=…&id=…`) tombent dans la seconde branche de `doGet`, réservée aux
  lectures, qui répond « Action GET inconnue » même si la route existe. Un smoke test
  mal formé fait donc croire à un déploiement raté.
  `clasp push` redemande toujours confirmation sur le manifeste : Apps Script
  réécrit `appsscript.json` à sa façon et remet `timeZone` à Africa/Nairobi.
  Vérifier le distant avec un `clasp pull` dans un dossier temporaire, puis `-f`.
  Apps Script ne sert PAS le HTML : le front tape l'URL `/exec` (`APPS_SCRIPT_URL` dans app.js).
  ✅ **clasp est de nouveau connecté** (constaté le 2026-12-16) : `~/.clasprc.json`
  EST présent, clasp 2.5.0 installé. La note précédente (« pas de `.clasprc.json` »,
  état laissé le 2026-11-26 après le déploiement v237) n'est donc plus vraie : Gino a
  réouvert une session depuis. Le cran de sûreté tombe avec elle — un `clasp push`
  partirait sans rien demander, donc **demander l'accord de Gino avant de pousser**.
  **Toujours commencer par `clasp login --status`** : si un déploiement précédent a laissé
  une session ouverte, `clasp push` part sans rien activer — c'est arrivé le 2026-11-26.
  **DEUX sauvegardes** existent désormais, toutes deux avec `refresh_token` :
  `~/.clasprc.gino-2026-11-26.json` (**la plus récente, à utiliser en premier**, c'est la
  session qui a servi au déploiement 147) et `~/.clasprc.gino.json` (juillet, de secours).
  Ne jamais supprimer un `~/.clasprc.json` sans avoir vérifié qu'une sauvegarde porte bien
  un `refresh_token` — et le déplacer plutôt que l'effacer. Le reste de la procédure : Les identifiants (compte **gino.ramiada@gmail.com**, avec
  `refresh_token`) sont rangés sous `C:/Users/Gino Ramiada/.clasprc.gino.json`.
  Un déploiement demande donc : copier ce fichier en `~/.clasprc.json`, faire
  push + deploy, **puis supprimer la copie** pour remettre la machine dans son état.
  Le nom non standard est le cran de sûreté contre un `clasp push` involontaire —
  demander l'accord de Gino avant de l'activer.
  Écart de manifeste confirmé le 2026-11-23 : la SEULE différence distant/local est
  `timeZone` (Africa/Nairobi côté serveur, Indian/Antananarivo en local) — scopes,
  webapp access et runtime sont identiques, donc le `-f` est sans risque.
  `.claspignore` n'exclut PAS `operateur.html` : chaque push l'envoie à Apps Script
  (sans effet, Code.gs n'appelle jamais HtmlService).
  **`APP_VERSION` (app.js ~ligne 100) est à bumper aussi** à chaque lot front : il
  alimente le badge de version de la topbar ET le nettoyage de cache
  (`pos-app-version` en localStorage). Il va par paire avec `CACHE_NAME` de sw.js,
  avec un décalage de 1 (APP_VERSION 232 ↔ CACHE_NAME v233).
  `clasp push` demande confirmation si le manifeste diffère → vérifier d'abord le distant
  (`clasp pull` dans un dossier temporaire) avant de forcer avec `-f`.
- **Cache busting obligatoire à chaque modif front** : bumper `CACHE_NAME` dans sw.js
  (`boutique-pos-vNNN`) ET le `?v=AAAAMMJJ-slug` sur app.js + style.css dans index.html.
- Serveur local dev : `npx serve -l 5500 .`

**Why:** Projet actif de gestion POS + production pour boutique Forever MG (Madagascar).  
**How to apply:** Toujours lire Code.gs avant de modifier la logique backend. Les commandes passent par `doPost action:addCommande` pour la persistance GAS.

### Vérifier un déploiement GAS : `SERVER_VERSION` (2026-12-11)

Le `ping` renvoie désormais `version` : `?action=ping` → `{ok, message, version, ts}`.
`SERVER_VERSION` (Code.gs ~ligne 22) est un **4e marqueur à bumper** à chaque
modification de Code.gs partant en déploiement, en plus d'`APP_VERSION`,
`CACHE_NAME` et `?v=`.

⚠️ **Remplace le smoke test par action** noté plus haut : tester qu'une action
*existe* donne un faux positif quand le déploiement précédent la servait déjà —
c'est arrivé le 2026-12-11, une boucle d'attente a conclu « en ligne » à tort.
Comparer le **numéro de tête** de `version` est le seul test fiable.

`clasp deploy` est refusé au modèle par le classifieur de permissions (« Destructive
or Unwanted Actions »), seul ou combiné. `clasp push` passe. → donner la commande
à Gino, qui la lance ; attendre ensuite la bonne `version` au ping (1 à 2 min).

### Connecteur Google Sheets : lecture OUI, écriture NON (vérifié 2026-12-11)

Précise la note du 2026-11-16 (« pas d'accès ») : le connecteur **Google Sheets**
(pas Drive) **lit** le classeur POS — `get_values` sur `Commandes!A:B` renvoie bien
les 1218 lignes — mais **refuse l'écriture** : `update_values` → « Permission denied
for document ». Pour écrire dans les feuilles, passer par une action GAS en POST,
jamais par le connecteur.

Les cellules de date sont de **vraies Dates**, et le classeur les interprète en
jour/mois. Une action qui écrit une date doit poser un objet `Date`, jamais une
chaîne « 09/12/2026 » : relue selon la langue du classeur, elle pourrait donner
septembre.
