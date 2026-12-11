---
name: methode-pos-boutique
description: "Méthode de travail sur POS Boutique — erreurs commises et à éviter lors des analyses, modifications et vérifications"
metadata:
  type: feedback
---

# Méthode : analyser, modifier, vérifier sur POS Boutique

Leçons tirées de la session du 2026-12-11 (bug de recherche → découverte de
commandes jamais écrites). Chaque point vient d'une erreur réellement commise
ou d'une pratique qui a réellement évité un dégât. Voir [[project-pos-boutique]].

**Why :** sur ce projet, les données sont la comptabilité d'une vraie boutique.
Une mesure fausse mène à une décision fausse, et une écriture fausse coûte de
l'argent. Deux fois dans la même journée, une conclusion annoncée avec assurance
était fausse — d'abord la cause d'une panne, ensuite l'ampleur d'une perte
(225 commandes annoncées, 16 en réalité).

**How to apply :** appliquer les règles ci-dessous avant d'annoncer un chiffre,
avant de publier une correction, et avant toute écriture dans le classeur.

---

## ANALYSE — ne pas conclure trop vite

- **Ne jamais déduire une identité de la FORME d'un identifiant.** J'ai retiré
  le préfixe `D_CMD_` d'un id de dossier pour retrouver sa commande, en ignorant
  que beaucoup portent un suffixe (`D_CMD_Cmqz165rkx9mr_726234032`). Résultat :
  203 faux orphelins, un chiffre annoncé 14 fois trop grand. **Utiliser le champ
  qui DÉCLARE le lien** — ici `sourceVente` = « Commande #<id> ».
- **Un résultat de « 0 sur 0 » n'est pas un résultat, c'est une lecture ratée.**
  Tout script de mesure doit REFUSER de conclure si une lecture est incomplète,
  et le dire, plutôt que produire un chiffre rassurant.
- **Lire le texte de l'erreur, pas seulement `ok === false`.** J'ai compté comme
  réussi un contrôle « montant négatif refusé » dont l'erreur réelle était
  « Action GET inconnue » : le contrôle ne prouvait rien.
- **Reproduire le cas EXACT signalé par Gino avant de corriger.** J'ai diagnostiqué
  la recherche comme un problème de sections repliées, publié le correctif, et
  ce n'était pas la cause. L'exemple nominatif donné par Gino, confronté aux données réelles,
  a donné la vraie cause en une mesure.
- **Prendre au sérieux une correction de Gino sur les faits.** « c'est deux noms
  différents » a renversé tout le diagnostic et mené à la vraie découverte.
- **Dire quand une mesure ne tranche pas.** Une commande remontée juste avant un
  déploiement ne teste pas le code déployé : ne pas la compter comme preuve.

## HARNAIS — l'assertion est fausse avant le code

- **Quand un harnais échoue, se demander D'ABORD si l'assertion est fausse.**
  Sur cette session, 6 échecs sur 7 venaient de mes assertions, pas du code :
  un article (« banderole ») qui n'existe pas dans leurs données, une graphie
  supposée absente (« trophee ») en réalité présente 32 fois, un quota de test
  trop généreux, une civilité qui peut légitimement correspondre à un autre champ.
- **Mais un échec peut être un vrai défaut : il en a trouvé deux.** Comparer une
  commande en file par son `uid` au lieu de son `id` l'aurait fait revenir
  indéfiniment ; `getFullYear()` mêlé au fuseau du script acceptait une date de
  2019. Sans harnais, les deux partaient en production.
- **Monter l'ANCIENNE et la NOUVELLE version côte à côte**, sur les **données
  réelles exportées** (les 1128 commandes), pas sur des données inventées. Mes
  identifiants synthétiques étaient trop courts et masquaient un des deux modes
  de défaillance.
- **Mesurer le coût honnêtement** : mon premier banc recompilait la fonction à
  chaque appel et donnait 141 ms ; monté une fois, le vrai coût était 2,4 ms.

## ÉCRITURE DANS LE CLASSEUR — le plus dangereux

- **NE JAMAIS écrire une ligne de test dans les Commandes** : aucun chemin de
  suppression de commande n'existe, ni serveur ni client. Une ligne de test y
  reste pour toujours.
- **Écrire un objet `Date`, jamais une chaîne.** « 09/12/2026 » est relu selon
  la langue du classeur et peut donner septembre.
- **Toujours un mode plan avant d'appliquer** (`appliquer:true` explicite, rien
  par défaut), et montrer le plan à Gino avant d'écrire.
- **Rendre l'action idempotente et la journaliser**, et la router en POST
  uniquement — une écriture ne doit pas partir d'un simple lien.
- **Recalculer plutôt qu'exécuter une liste figée** : une action qui recalcule
  l'écart est juste par construction et resservira.
- **Garde-fou sur l'entrée vide** : un index vide ne prouve rien (la feuille au
  format ancien en renvoie un) — s'abstenir plutôt que d'agir sur toute la base.

## VÉRIFICATION D'UN DÉPLOIEMENT

- **Un marqueur que l'ANCIENNE version ne peut pas produire**, jamais la simple
  existence d'une action : le déploiement précédent la servait déjà, d'où un
  « en ligne » annoncé à tort. Depuis le 2026-12-11, comparer le numéro de tête
  de `version` au `ping`.
- **Vérifier le comportement, pas le numéro** côté client aussi : chercher dans
  `app.js` publié la présence de la fonction ajoutée.
- Compter 1 à 2 min pour GAS, ~60 s pour GitHub Pages.

## COMMUNICATION

- **Annoncer un chiffre avec la méthode qui l'a produit**, pour qu'il soit
  réfutable.
- **Corriger explicitement un chiffre ou un diagnostic faux déjà annoncé**, et
  dire si Gino a pu prendre une décision dessus.
- **Distinguer ce qui est prouvé de ce qui est plausible.** Le mécanisme de perte
  des commandes était plausible ; seul le journal l'a établi.
