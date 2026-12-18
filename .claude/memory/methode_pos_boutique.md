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

- **Un détecteur global de chaînes produit des faux positifs : vérifier le CHAMP
  avant d'annoncer une fuite.** (2026-12-16) En vérifiant que la PAO ne voit plus
  les délais, j'ai cherché les dates interdites dans le texte de chaque écran. Le
  Rapport Production en a fait remonter trois — en réalité des horodatages
  « Terminé le 12/12/2026 14:38 » qui coïncidaient avec le délai d'une autre
  commande. Les 130 dates du rapport portent une heure : aucune n'est un délai.
  Le test qui tranche n'est pas « cette date apparaît-elle ? » mais « dans quelle
  colonne ? ». J'ai failli annoncer un défaut inexistant.
- **Un écran rendu vide ne prouve rien, même quand il affiche ce qu'on espère.**
  Production à 392 caractères et Attribution à « Aucun dossier » ont donné un
  premier « propre » qui ne valait rien. L'Attribution était vide pour une raison
  légitime : `_attribVisibleDossiers` cloisonne un opérateur à ses propres
  dossiers, et mon faux opérateur n'en avait aucun. Garde-fou : refuser de
  conclure sous un seuil de contenu, et vérifier le nombre de lignes rendues.
  Même piège que le « 0 sur 0 » : `_sviRow(d)` sans son index levait pour les 457
  dossiers et renvoyait 0 fuite sur 0 ligne.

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

## TESTER DES FORMULES SHEETS (ajouté le 2026-12-15)

- **Le connecteur Sheets ne peut pas écrire dans le classeur POS, mais il peut créer
  un classeur jetable** (connecteur Drive, `create_file` en
  `application/vnd.google-apps.spreadsheet`) et y écrire. C'est là qu'on teste.
- **Tester sur le VOLUME RÉEL sans rien copier à la main** :
  `copy_sheet_to_another_spreadsheet` recopie les feuilles `BATs` et `Dossiers` du POS
  dans le classeur de test (lecture seule côté POS, zéro coût de contexte). Les 10
  lignes inventées validaient les formules ; les 807 vraies lignes ont révélé le
  doublon de ligne et un départage manquant. **Les deux passes sont nécessaires** :
  les petites données testent les cas (chaque statut, l'orphelin), le volume réel
  teste la réalité.
- **Vérifier que la formule testée est MOT POUR MOT celle que le code produit** :
  extraire le bloc de formules de Code.gs, l'exécuter en Node, comparer les chaînes.
  Sinon on valide une variante retapée.
- **Un écart de 1 est un défaut, pas un arrondi.** « 363 derniers rounds pour 362
  dossiers » a mené à une ligne fantôme en production qui annonçait « à envoyer »
  pour un BAT validé depuis 5 jours. Poursuivre jusqu'à ce que les comptes tombent
  juste et que la somme des compteurs vaille le total.
- **Lire la valeur d'une cellule ne prouve pas que son LIEN est vivant.** Après avoir
  classé les vues par mois, j'ai lu « Ouvrir » dans les colonnes de liens et conclu que
  tout allait bien. Gino a vu que plus rien ne s'ouvrait : `HSTACK` ne garde que le
  texte affiché et jette le lien. Pour une cellule censée être cliquable, c'est le
  champ `hyperlink` qu'il faut relire (`get_spreadsheet` + `includeGridData`), jamais
  `formattedValue`.
- **Isoler le coupable par la mesure plutôt que par le raisonnement.** Trois formules
  jumelles dans trois cellules voisines ont tranché en un appel :
  `ARRAYFORMULA(HYPERLINK)` garde le lien, `SORT(ARRAYFORMULA(HYPERLINK))` le garde,
  `HSTACK(ARRAYFORMULA(HYPERLINK))` le perd. Sans ça j'aurais soupçonné le tri — et
  renoncé au classement par mois pour rien.
- **Un test ne vaut que si son ENVIRONNEMENT est celui de la production.** J'ai réglé
  le classeur de test en `en_US` pour « imiter GAS », validé 20 formules sur les 807
  vraies lignes, et la pose en production est sortie à 100 % en `#ERROR!` : le vrai
  classeur est en `fr_FR` et refuse la virgule comme séparateur d'arguments. Le volume
  réel ne suffit pas, il faut la même langue, la même locale, le même format.
- **Quand une hypothèse technique sert de fondation, la vérifier, pas la citer.**
  « GAS écrit toujours en en-US » venait de la documentation, paraissait solide, et
  était fausse en pratique. Une sonde à l'exécution (`=SUM(1,2)` : 3 ou 1,2 ?) coûte
  deux appels et ne se trompe jamais, dans aucune langue.
- **Les cellules de dessous bloquent l'expansion** : une formule de test laissée en
  A20 fait répondre `#REF!` à un tableau qui déborde sur 362 lignes. Nettoyer la
  zone avant de conclure que la formule est fausse.

## DATER LA PANNE DANS LES DONNÉES AVANT D'OUVRIR LE CODE (2026-12-18)

- **Une panne signalée par le terrain se date d'abord par un comptage.** « Les
  opérateurs ne peuvent plus ajouter de fichiers au Suivi BAT » : compter, jour
  par jour, les épreuves créées SANS fichier (`getBats` versé dans un fichier,
  lu en Node — jamais la feuille colonne par colonne dans le contexte) a donné
  0 à 2 par jour jusqu'au 15/12 13h27 UTC, puis 22 sur 23. La bascule tombait à
  l'heure près sur une mise en ligne. Deux heures de lecture de code économisées,
  et surtout : la cause soupçonnée (droits de rôle, bouton manquant) était fausse.
- **Interroger le serveur de production avec une sonde sans effet** avant d'en
  accuser un : un `uploadFile` au type MIME bidon prouve que la route, le jeton et
  le quota vont bien, sans rien écrire. Ensuite seulement, un vrai envoi.
- **Un `ok:false` n'est pas la preuve que rien n'est arrivé.** Le serveur répondait
  « Accès refusé : DriveApp. » alors que le fichier était bel et bien sur Drive,
  dans le bon sous-dossier : c'est le partage du lien qui était refusé, après la
  création. Chercher l'effet (le fichier existe-t-il ?) et pas seulement la
  réponse — ici par le connecteur Drive, `parentId = <sous-dossier>`, qui a montré
  en prime trois exemplaires du même visuel et donc la reprise en boucle.

## VÉRIFICATION D'UN DÉPLOIEMENT

- **Un marqueur que l'ANCIENNE version ne peut pas produire**, jamais la simple
  existence d'une action : le déploiement précédent la servait déjà, d'où un
  « en ligne » annoncé à tort. Depuis le 2026-12-11, comparer le numéro de tête
  de `version` au `ping`.
- **Vérifier le comportement, pas le numéro** côté client aussi : chercher dans
  `app.js` publié la présence de la fonction ajoutée.
- Compter 1 à 2 min pour GAS, ~60 s pour GitHub Pages.
- **D'abord QUELLE cible, ensuite comment.** « Déploie avec clasp » ne veut pas dire que
  clasp est le chemin : un changement qui ne touche que `app.js` / `index.html` /
  `style.css` / `sw.js` / `operateur.html` part par `git push` sur GitHub Pages, et un
  `clasp push` n'aurait rien publié (`.claspignore` exclut ces fichiers). Le dire avant
  de lancer quoi que ce soit, et vérifier : `git log -- Code.gs` + le `ping` comparé au
  `SERVER_VERSION` local — égaux = rien à déployer côté GAS.
- **Un changement front n'est en ligne qu'avec SES TROIS marqueurs** : `APP_VERSION`
  (app.js), `CACHE_NAME` (sw.js) et `app.js?v=` (index.html). Sans eux, GitHub Pages sert
  bien le nouveau fichier mais le service worker continue de donner l'ancien aux postes.
- **Le `ping` se demande à PLAT** : `?action=ping` renvoie `{"ok":true,"version":"10 · …"}`,
  tandis que `payload={"action":"ping"}` répond « Action payload inconnue » — c'est une
  LECTURE, et seules les écritures passent par `payload`. Un smoke test mal formé fait
  croire à un déploiement raté (l'inverse du piège déjà noté pour les écritures).

## COMMUNICATION

- **Annoncer un chiffre avec la méthode qui l'a produit**, pour qu'il soit
  réfutable.
- **Corriger explicitement un chiffre ou un diagnostic faux déjà annoncé**, et
  dire si Gino a pu prendre une décision dessus.
- **Distinguer ce qui est prouvé de ce qui est plausible.** Le mécanisme de perte
  des commandes était plausible ; seul le journal l'a établi.
