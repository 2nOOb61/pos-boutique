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
  ⚠️ **clasp n'est PAS connecté** (remis en état le 2026-11-26, sur demande de Gino,
  après le déploiement v237) : pas de `~/.clasprc.json`.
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
