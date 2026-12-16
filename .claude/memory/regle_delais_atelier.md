---
name: regle-delais-atelier
description: "POS Boutique — l'atelier ne voit aucun délai ; le jour de travail se pose dans « Travaux du jour »"
metadata:
  type: project
---

Décision de Gino, 16/12/2026 : les **rôles d'atelier** (`pao`, `finition`,
`operateur_prod`, `machiniste`) ne doivent voir **ni la date de production
(`dateLivraisonProd`) ni la date promise au client (`dateLivraison`)**, nulle part
dans l'app. Motif : en lisant un délai à un mois, ils ralentissent et permutent
les travaux, ce qui vide le planning du responsable de son sens.

La **date de BAT reste visible** : c'est un rendez-vous, pas un délai, et la PAO ne
peut pas s'organiser sans.

**Ce qui remplace le délai** : l'échéance de LEUR tâche (colonne `Echeance` de la
feuille Taches), c'est-à-dire le jour où cette étape doit être finie. Elle se pose
dans l'écran **« Travaux du jour »** (jamais nommé « Séquence » — Gino a tranché),
ouvert à `admin`, `chef_atelier` et `commerciale`, qui peuvent tous dater.
On y coche des commandes pour les dater **en lot**, et on fixe l'**ordre de passage
à l'intérieur de la journée** (colonne 35 `Rang_Prod` de la feuille Commandes).

**Règle de code** : tout affichage de ces deux dates passe par `_voitDelais()` /
`_delaiAffichable()` (app.js, près de `PAGE_ACCESS`). Doublon volontaire dans
`operateur.html`, qui est autonome — garder les deux listes identiques.

Conséquences assumées, choisies par Gino : la page **Calendrier** est retirée au
rôle `pao` (elle n'est faite que de ces dates) ; la page **Livraisons** garde tout
sauf les dates pour l'atelier.

Voir [[projet-pos-boutique]] et [[methode-pos-boutique]].
