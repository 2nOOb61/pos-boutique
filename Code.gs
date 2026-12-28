// ============================================================
// FOREVER MG — Système Unifié POS + Attribution + Production
// Google Apps Script — Code.gs
// ============================================================

const SHEET_ID = '1Lsf_OhhuKYlSE3S_OpJwzUEy78LBdFDj_1dmYuT70eo'; // ← votre ID existant

// ── REPÈRE DE VERSION DU SERVEUR ──────────────────────────────────
// À INCRÉMENTER à chaque modification de ce fichier destinée à un déploiement,
// au même titre que les trois marqueurs du client (APP_VERSION dans app.js,
// CACHE_NAME dans sw.js, app.js?v= dans index.html).
//
// Pourquoi : `clasp push` téléverse le code, mais seul `clasp deploy` le met en
// service, et la propagation prend une à deux minutes. Sans ce repère, rien ne
// distingue de l'extérieur l'ancien déploiement du nouveau — le 11 décembre
// 2026, une vérification a conclu « en ligne » sur un déploiement qui n'était
// pas encore le bon, faute de pouvoir l'observer. Un numéro rend chaque mise en
// service vérifiable en un seul appel à `?action=ping`.
//
// La partie après le point médian décrit le dernier changement : elle sert à
// l'humain qui lit la réponse, le numéro seul sert à la comparaison.
const SERVER_VERSION = "18 · 2026-12-28 · enseignes et installations : le chantier apres l atelier";

// Feuilles existantes POS
const SHEET_PRODUCTS     = 'Produits';
const SHEET_SALES        = 'Ventes';
const SHEET_STOCK_LOG    = 'MouvementsStock';
const SHEET_USERS        = 'Utilisateurs';
const SHEET_RESERVATIONS = 'Réservations';
const SHEET_COMMANDES    = 'Commandes';
const SHEET_ENCAISSEMENTS = 'Encaissements'; // journal centralisé des entrées d'argent (patron)
const SHEET_ARRETS        = 'ArretsCaisse';   // clôtures de caisse centralisées (multi-appareils + vue patron)
const SHEET_DEPENSES      = 'Depenses';     // sorties d'argent : achats et dépenses (mode de paiement + source)
const DEPENSE_HEADERS_    = ['ID','Date','Heure','Libelle','Categorie','Beneficiaire','Montant','Mode','Operateur','Source','Reference','Dossier_Ref','Notes','Enregistre_Par','Timestamp','Images_JSON'];
const SHEET_LIVRAISONS = 'Livraisons';  // état terrain d'une course : partie avec le coursier, livrée, retour
// Une ligne par course (clé = Kind:ID), mise à jour sur place : c'est l'état
// courant, pas un journal. Statut : EN_LIVRAISON | LIVREE | RETOUR | ANNULEE.
// Le statut commercial de la commande (pending/completed) n'est PAS touché : une
// commande livrée peut rester impayée, c'est une créance et elle doit le rester.
const LIVRAISON_HEADERS_ = ['Cle','Kind','ID','Ref','Client','Statut','Coursier','Depart','Retour','Note','Par','Timestamp'];
const SHEET_LIV_JOURNAL = 'LivraisonsJournal'; // historique : une ligne par mouvement, jamais réécrite
// La feuille Livraisons ne garde que l'état courant — elle répond à « où en est
// cette course ? ». Le journal répond à « que s'est-il passé, quand, par qui ? » :
// il s'ajoute, ne se corrige pas, et sert de base aux trajets des livreurs.
const LIV_JOURNAL_HEADERS_ = ['Horodatage','Date','Heure','Cle','Kind','ID','Ref','Client','Mouvement','Coursier','Note','Par'];
const SHEET_COURSES_LIBRES = 'CoursesLibres'; // courses du coursier hors commandes (banque, dépôt de dossier, fournitures)
// Une ligne = une course libre portée sur une fiche imprimée. Fiche = sur quelle(s)
// fiche(s) elle est partie (Coursier / Remise / Coursier+Remise), Montant = somme à
// encaisser annoncée au départ (vide si aucune).
const COURSE_LIBRE_HEADERS_ = ['ID','Date','Heure','Coursier','Beneficiaire','Destination','Demandeur','Motif','Detail','Montant','Fiche','Imprime_Par','Timestamp'];
const SHEET_BATS          = 'BATs';           // suivi des BAT (épreuves) : versions, envoi client, retours, validation
const BAT_HEADERS_        = ['ID','DossierId','NumeroDossier','Version','Statut','Retours','FileName','FileUrl','FileDlUrl','FileType','CreatedBy','CreatedAt','SentBy','SentAt','DecidedBy','DecidedAt','Files','Kind','RetourPhysiqueAt','RetourPhysiquePar','RetourPhysiqueRecu','RetourPhysiqueModifs'];

// Nouvelles feuilles
const SHEET_DOSSIERS   = 'Dossiers';
const SHEET_TACHES     = 'Taches';
const SHEET_JOURNAL    = 'JournalAcces'; // audit log : qui fait quoi et quand
const SHEET_MACHINES   = 'MachinesSessions'; // suivi machines : une ligne = une session de travail
// En-têtes de la feuille MachinesSessions. StartTs/EndTs = epoch ms absolu (chrono live,
// immunisé contre l'écart de fuseau, comme les tâches). Statut : EN_COURS | TERMINE.
// StartTs (col 11) = début du SEGMENT actif courant (mis à jour à chaque reprise).
// AccumMs (col 15) = temps actif cumulé des segments déjà terminés (hors pauses).
// DateDebut (col 9) garde l'heure du TOUT PREMIER démarrage (affichage). Statut : EN_COURS | EN_PAUSE | TERMINE.
const MACHINE_HEADERS  = ['ID','Machine','RefType','RefID','RefLabel','Client','Operateur',
  'Statut','DateDebut','DateFin','StartTs','EndTs','DemarrePar','Note','AccumMs'];

// En-têtes de la feuille Dossiers, partagés par tous les points de création
// (vente, manuel, autre) pour éviter tout décalage de colonnes si l'un diverge.
// Cols M/N = accusé « client prévenu » du Suivi commande (retard sur la date de
// production). Sur les classeurs antérieurs elles sont créées à la première écriture
// (handleSetClientPrevenu) : ensureSheet ne migre pas une feuille déjà en place.
// Col O = EtatsManuels : états des étapes pilotées à la main par le responsable
// de production (JSON, cf. ETAPES_PILOTABLES). Créée à la première écriture sur les
// classeurs antérieurs (_ensureEtatsManuelsCol_) : ensureSheet ne migre pas une
// feuille déjà en place.
const DOSSIER_HEADERS = ['ID','NumeroDossier','Client','Produit','Quantite','Statut',
  'Progression','DateCreation','DateLivraison','Priorite','SourceVente','Notes',
  'ClientPrevenuLe','ClientPrevenuPar','EtatsManuels','Installation','Annulation','Urgent'];

// Feuille Finitions : fiche d'atelier de l'étape FINITION (traçabilité seule pour
// l'instant — pas de déduction de stock). Une ligne par dossier (upsert sur ID).
// Consommables = JSON du formulaire (cases cochées + champs « Autres »/textes).
const SHEET_FINITIONS   = 'Finitions';
const FINITION_HEADERS_ = ['ID','DossierId','TacheId','NumeroDossier','Client','Produit',
  'Variante','QtteCommandee','QtteProduite','Responsable','DateFinition','HeureDebut',
  'HeureFin','Consommables','Remarques','SavedBy','SavedAt','Attachments_JSON'];

// ── SUIVI MANUEL : la fiche papier de l'atelier, tenue dans le POS ──────────
// Le classeur « Suivi des commandes par commercial » sort des colonnes « à remplir
// à la main » : qui a reçu le FICHIER PAO (date, heure, par, visa), la case de
// suivi, les achats à faire, le blocage, et la réception du DOSSIER papier.
// Ces mains-là ne passaient par aucun système : la feuille imprimée était la seule
// trace, et elle restait sur un bureau. Une ligne par dossier (ID = 'SM_' + dossierId),
// upsert — on écrase, on n'empile pas : c'est l'état courant de la fiche.
// `Blocage` porte UN des huit motifs de la liste déroulante du classeur (colonne I),
// `BlocageDetail` la précision libre : un motif choisi se compte, un texte libre non.
const SHEET_SUIVI_MANUEL   = 'SuiviManuel';
const SUIVI_MANUEL_HEADERS_ = ['ID','DossierId','NumeroDossier','Client',
  'PaoRecuLe','PaoHeure','PaoPar','PaoVisa',
  'SuiviCoche','SuiviLe','SuiviPar',
  'Achats_JSON','Blocage','BlocageDetail',
  'DosRecuLe','DosHeure','DosPar','DosVisa',
  'Remarques','SavedBy','SavedAt'];

// ── Audit : enregistrement des actions critiques ───────────
function _logAction_(action, user, detail) {
  try {
    const ss = getSS();
    const sh = ensureSheet(ss, SHEET_JOURNAL,
      ['Timestamp','Utilisateur','Action','Detail','IP_Approx']);
    sh.appendRow([new Date(), String(user||'anonyme'), String(action), String(detail||''), '']);
    // Limiter à 5 000 entrées : supprimer les plus anciennes si besoin
    const last = sh.getLastRow();
    if (last > 5001) sh.deleteRows(2, last - 5001);
  } catch(e) {} // ne jamais planter l'app pour un log
}

// Étapes de production
// ⚠️ L'ORDRE doit rester IDENTIQUE à ETAPES_CONFIG (app.js) : majProgressionDossier_
// fait avancer le statut du dossier vers ETAPES_PROD[idx+1] quand une tâche se termine.
// Codes = clés persistées dans la feuille Taches : ne jamais renommer un code existant.
const ETAPES_PROD = [
  { code:'VALID_CMD',     label:'Validation commande (commerciale)', progress:10  },
  { code:'PAO',           label:'Conception / Simulation (PAO)',     progress:20  },
  { code:'RETOUR_CLIENT', label:'Validation client (commerciale)',   progress:30  },
  { code:'MODIFICATIONS', label:'Modifications (PAO)',               progress:40  },
  { code:'VALID_CLIENT2', label:'Validation client (commerciale)',   progress:50  },
  { code:'BAT',           label:'BAT physique (PAO+prod+finition)',  progress:60  },
  { code:'ACHAT',         label:'Achat (si besoin acheteur)',        progress:70  },
  { code:'PRODUCTION',    label:'Production (machine / impression / laser)', progress:80 },
  { code:'FINITION',      label:'Finition',                          progress:90  },
  { code:'LIVRE',         label:'Livraison',                         progress:100 },
];

// Étapes PILOTABLES À LA MAIN par l'admin / le responsable de production : il pose
// l'état directement sur le dossier (col O = EtatsManuels, JSON { CODE:{st,par,le} })
// au lieu d'attendre un pointage. TOUTES les étapes du pipeline le sont : on doit
// pouvoir débloquer le circuit à n'importe quel endroit (validation commerciale
// faite au téléphone, PAO validée de vive voix, achat réglé hors système…).
// L'état posé REMPLACE le pointage de son étape ; le retirer rend l'étape au
// pointage.
// ⚠️ Doit rester IDENTIQUE à ETAPES_PILOTABLES (app.js, operateur.html).
const ETAPES_PILOTABLES = ETAPES_PROD.map(function(e) { return e.code; });

// Parmi elles, les étapes d'ATELIER : par construction elles n'ont jamais de
// pointage (pas d'ordinateur aux machines). Dès qu'un état manuel existe sur le
// dossier, elles entrent dans son pipeline avec « à faire » par défaut — sinon
// « Production terminée » ferait sauter le dossier à LIVRE en sautant la finition.
// Les autres étapes, elles, ne comptent que si elles portent un pointage ou un
// état explicitement posé : la progression garde sa base « étapes applicables ».
// ⚠️ Doit rester IDENTIQUE à ETAPES_ATELIER (app.js, operateur.html).
const ETAPES_ATELIER        = ['PRODUCTION','FINITION'];
const ETATS_MANUELS_VALIDES = ['A_FAIRE','EN_COURS','TERMINE'];
const COL_ETATS_MANUELS     = 15;   // col O de la feuille Dossiers

// Col P = Installation : le dossier demande une POSE SUR SITE après la
// production. L'atelier doit le voir de loin (fiches imprimées), d'où un
// marqueur porté par le dossier lui-même et non déduit du mode de livraison :
// une commande retirée en boutique peut être posée chez le client, et une
// livraison simple ne vaut pas installation.
const COL_INSTALLATION      = 16;   // col P de la feuille Dossiers

// Col Q = Annulation : le dossier est ABANDONNé — commande annulée par le client,
// ou production arrêtée. Marqueur dédié et NON un statut : la colonne Statut est
// recalculée d'après les tâches à chaque pointage (_computeDossierProgress_), donc
// un « ANNULE » écrit là serait effacé au premier recalcul venu. Le marqueur, lui,
// survit, et c'est lui qui fait sortir le dossier des vues actives.
const COL_ANNULATION        = 17;   // col Q de la feuille Dossiers

// Col R = Urgent : le dossier est à traiter DANS LES PLUS BREFS DÉLAIS. Marqueur
// dédié et pas seulement la colonne Priorite : celle-ci est posée à la création du
// dossier (Normale / Haute / Urgente) et n'enregistre ni qui ni quand, alors que
// passer un dossier en urgence est une DÉCISION d'atelier, qui doit être tracée et
// pouvoir se retirer. handleSetDossierUrgent pose le marqueur ET reporte
// « Urgente » sur Priorite, que toutes les vues lisent déjà.
const COL_URGENT            = 18;   // col R de la feuille Dossiers
const COL_PRIORITE          = 10;   // col J de la feuille Dossiers (Normale|Haute|Urgente)

// Crée la colonne EtatsManuels sur les classeurs antérieurs (14 colonnes).
function _ensureEtatsManuelsCol_(sh) {
  if (sh.getLastColumn() < COL_ETATS_MANUELS) {
    sh.getRange(1, COL_ETATS_MANUELS).setValue('EtatsManuels');
  }
}

// Crée la colonne Installation sur les classeurs antérieurs (15 colonnes).
function _ensureInstallationCol_(sh) {
  if (sh.getLastColumn() < COL_INSTALLATION) {
    sh.getRange(1, COL_INSTALLATION).setValue('Installation');
  }
}

// Crée la colonne Annulation sur les classeurs antérieurs (16 colonnes).
function _ensureAnnulationCol_(sh) {
  if (sh.getLastColumn() < COL_ANNULATION) {
    sh.getRange(1, COL_ANNULATION).setValue('Annulation');
  }
}

// Crée la colonne Urgent sur les classeurs antérieurs (17 colonnes).
function _ensureUrgentCol_(sh) {
  if (sh.getLastColumn() < COL_URGENT) {
    sh.getRange(1, COL_URGENT).setValue('Urgent');
  }
}

// Cellule Urgent -> { on, par, le, note, prioAvant } ou null quand le dossier suit
// le cours normal. Accepte aussi les valeurs simples ('OUI', true, 'URGENT') qu'une
// saisie directe dans le classeur pourrait y laisser.
function _urgentFromCell_(cell) {
  if (cell === true) return { on:true, par:'', le:'', note:'' };
  const raw = String(cell == null ? '' : cell).trim();
  if (!raw) return null;
  if (raw.charAt(0) === '{') {
    try {
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object' || !o.on) return null;
      return { on:true, par:String(o.par || ''), le:String(o.le || ''), note:String(o.note || '') };
    } catch (e) { return null; }
  }
  return /^(oui|yes|true|1|x|urgent|urgente)$/i.test(raw) ? { on:true, par:'', le:'', note:'' } : null;
}

// Cellule Annulation -> { on, par, le, motif, source } ou null si le dossier est actif.
// `source` dit d'où vient l'abandon : 'COMMANDE' (la vente a été annulée) ou
// 'PRODUCTION' (l'atelier arrête le dossier) — les deux cas n'ont pas le même sens
// pour le commercial, qui doit savoir si la commande tient toujours.
function _annulationFromCell_(cell) {
  if (cell === true) return { on:true, par:'', le:'', motif:'', source:'' };
  const raw = String(cell == null ? '' : cell).trim();
  if (!raw) return null;
  if (raw.charAt(0) !== '{') {
    const up = raw.toUpperCase();
    return (up === 'OUI' || up === 'TRUE' || up === 'ANNULE')
      ? { on:true, par:'', le:'', motif:'', source:'' } : null;
  }
  try {
    const o = JSON.parse(raw);
    return (o && o.on) ? o : null;
  } catch (e) { return null; }
}

// Dossier abandonné ? Lecture directe d'une ligne déjà localisée.
function _dossierAnnuleRow_(sh, rowNum) {
  if (sh.getLastColumn() < COL_ANNULATION) return null;
  return _annulationFromCell_(sh.getRange(rowNum, COL_ANNULATION).getValue());
}

// Cellule Installation -> { on, par, le, note } ou null quand aucune pose n'est
// demandée. Accepte aussi les valeurs simples ('OUI', true) qu'une saisie
// directe dans le classeur pourrait y laisser.
function _installationFromCell_(cell) {
  if (cell === true) return { on:true, par:'', le:'', note:'' };
  const raw = String(cell == null ? '' : cell).trim();
  if (!raw) return null;
  if (raw.charAt(0) === '{') {
    try {
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object' || !o.on) return null;
      return { on:true, par:String(o.par || ''), le:String(o.le || ''), note:String(o.note || '') };
    } catch (e) { return null; }
  }
  return /^(oui|yes|true|1|x)$/i.test(raw) ? { on:true, par:'', le:'', note:'' } : null;
}

function _etatsManuelsFromCell_(cell) {
  const raw = String(cell || '').trim();
  if (!raw) return {};
  try {
    const o = JSON.parse(raw);
    return (o && typeof o === 'object') ? o : {};
  } catch (e) { return {}; }
}

// États manuels d'une ligne Dossiers déjà localisée.
function _etatsManuelsRow_(sh, rowNum) {
  if (sh.getLastColumn() < COL_ETATS_MANUELS) return {};
  return _etatsManuelsFromCell_(sh.getRange(rowNum, COL_ETATS_MANUELS).getValue());
}

// États manuels d'un dossier retrouvé par son ID.
function _etatsManuelsDossier_(ss, dossierId) {
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh || sh.getLastRow() <= 1 || sh.getLastColumn() < COL_ETATS_MANUELS) return {};
  const match = sh.getRange(2, 1, sh.getLastRow() - 1, 1)
    .createTextFinder(String(dossierId)).matchEntireCell(true).findNext();
  return match ? _etatsManuelsRow_(sh, match.getRow()) : {};
}

// Applique les états manuels sur la carte « étape -> statuts de tâches » utilisée
// pour calculer statut et progression. Un état posé à la main REMPLACE les
// pointages de son étape, sur N'IMPORTE QUELLE étape du pipeline. Et dès qu'un
// seul état manuel existe sur le dossier, les étapes d'ATELIER entrent dans son
// pipeline (défaut « à faire ») : sinon « Production terminée » ferait sauter le
// dossier à LIVRE en sautant la finition, qui n'a par construction aucune tâche.
// Les autres étapes sans état restent sur leurs pointages : poser un état sur la
// validation commande n'invente pas neuf étapes au dossier.
// Vrai si AU MOINS UNE étape porte un état réellement posé (`st`). Une entrée qui
// ne contient qu'une note ou des collaborateurs marqués n'est pas un pilotage :
// elle annote l'étape sans retirer son pointage. ⇔ `_aEtatsManuels` côté app.js.
function _aEtatPose_(etats) {
  if (!etats) return false;
  return Object.keys(etats).some(function(k) { return etats[k] && etats[k].st; });
}

function _overlayEtatsManuels_(byEtape, etats) {
  // Une entrée peut ne porter qu'une note / des collaborateurs, sans état posé :
  // elle ne doit alors PAS faire entrer les étapes d'atelier dans le pipeline.
  // On ne regarde donc que les entrées qui ont un `st`.
  if (!etats || !_aEtatPose_(etats)) return byEtape;
  ETAPES_PILOTABLES.forEach(function(code) {
    const st = etats[code] && etats[code].st;
    if (st) byEtape[code] = [st];
    else if (ETAPES_ATELIER.indexOf(code) >= 0 &&
             (!byEtape[code] || !byEtape[code].length)) byEtape[code] = ['A_FAIRE'];
  });
  return byEtape;
}

// ── Sécurité : hashage SHA-256 des mots de passe ──────────
function _hashPwd_(pwd) {
  const SALT = PropertiesService.getScriptProperties().getProperty('PWD_SALT') || 'FMG_SALT_2024';
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    pwd + SALT,
    Utilities.Charset.UTF_8
  );
  return bytes.map(function(b) {
    var h = (b < 0 ? b + 256 : b).toString(16);
    return h.length === 1 ? '0' + h : h;
  }).join('');
}

// ── Sécurité : rate limiting basé sur CacheService ────────
function _rateLimitCheck_(identifier, max) {
  var cache = CacheService.getScriptCache();
  var key   = 'rl_' + String(identifier || 'anon').replace(/[^a-zA-Z0-9]/g,'_').substring(0, 40);
  var count = Number(cache.get(key) || 0);
  var ceil  = Number(max) > 0 ? Number(max) : 60;
  if (count >= ceil) throw new Error('Trop de requêtes. Réessayez dans une minute.');
  cache.put(key, String(count + 1), 60);
}

// ============================================================
// SESSIONS — QUI PARLE AU SERVEUR
// ============================================================
// Le web app est deploye en ANYONE_ANONYMOUS, parce que les postes et les
// telephones de la boutique n'ont pas de compte Google. Sans jeton, toute
// personne connaissant l'URL lisait donc l'ensemble des donnees ET ecrivait :
// saveUser compris, donc de quoi se fabriquer un admin. La connexion delivre
// maintenant un jeton, et les trois entrees du serveur (doPost, les deux
// branches de doGet) le reclament.
//
// MODE, propriete de script AUTH_MODE :
//   permissive (defaut) — un appel sans jeton PASSE mais il est journalise.
//                          Phase de transition, le temps que tous les postes
//                          aient la version qui envoie le jeton.
//   strict              — un appel sans jeton valide est refuse.
// Le basculement se fait dans l'editeur Apps Script (Parametres du projet,
// Proprietes du script). Aucune route ne l'expose : une route laisserait
// precisement celui dont on se protege revenir en arriere.
const SHEET_SESSIONS   = 'Sessions';
const SESSION_HEADERS_ = ['Token','Username','Role','Label','CreatedAt','ExpiresAt','LastSeenAt','Revoked'];
const SESSION_JOURS_   = 60;   // duree de vie : un poste travaille des heures hors ligne
const SESSION_RENOUV_  = 30;   // echeance repoussee quand il reste moins que ca

// Il faut bien pouvoir se presenter.
const AUTH_PUBLIC_ = ['ping', 'login', 'logout'];
// Comptes et structure des donnees : un jeton de caissier n'y touche pas.
const AUTH_ADMIN_  = ['saveUser','deleteUser','initSheets','setupBackup','migrateCommandeIds',
                      'migrateDedupDossiers','recalcProgression','recalcRestes',
                      'diagCommandeErrors','fixCommandeErrors',
                      'setupSuiviBat','rangerFichiersBat','rattacherFichiersBat'];

function _authMode_() {
  try {
    const m = String(PropertiesService.getScriptProperties().getProperty('AUTH_MODE') || '').trim().toLowerCase();
    return m === 'strict' ? 'strict' : 'permissive';
  } catch (e) { return 'permissive'; }
}
// Le jeton n'est pas stocke en clair : la feuille n'ouvre donc aucune porte si
// elle est partagee par erreur. Meme sel que les mots de passe, prefixe a part.
function _authHash_(token) { return _hashPwd_('tk:' + String(token || '')); }
function _authSheet_() { return ensureSheet(getSS(), SHEET_SESSIONS, SESSION_HEADERS_); }

// Delivre un jeton a un compte qui vient de prouver son mot de passe.
function _authIssue_(user) {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const now = new Date(), exp = new Date(Date.now() + SESSION_JOURS_ * 86400000);
  const sh = _authSheet_();
  sh.appendRow([_authHash_(token), String(user.username || ''), String(user.role || ''),
                String(user.label || ''), now.toISOString(), exp.toISOString(), now.toISOString(), 'non']);
  // La feuille ne doit pas gonfler indefiniment : au-dela de 400 lignes, les
  // sessions eteintes ou perimees sont retirees.
  try {
    const last = sh.getLastRow();
    if (last > 400) {
      const rows = sh.getRange(2, 1, last - 1, SESSION_HEADERS_.length).getValues();
      const nowIso = now.toISOString();
      for (let i = rows.length - 1; i >= 0; i--) {
        const morte = String(rows[i][7] || '').toLowerCase() === 'oui' || String(rows[i][5] || '') < nowIso;
        if (morte) sh.deleteRow(i + 2);
      }
    }
  } catch (e) {}
  return { token: token, expiresAt: exp.toISOString() };
}

// Qui est derriere ce jeton ? null s'il est absent, inconnu, revoque ou perime.
function _authResolve_(token) {
  if (!token) return null;
  const h = _authHash_(token);
  const sh = _authSheet_();
  const last = sh.getLastRow();
  if (last <= 1) return null;
  const rows = sh.getRange(2, 1, last - 1, SESSION_HEADERS_.length).getValues();
  const nowIso = new Date().toISOString();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) !== h) continue;
    if (String(rows[i][7] || '').toLowerCase() === 'oui') return null;
    const exp = String(rows[i][5] || '');
    if (exp && exp < nowIso) return null;
    const sess = { username: String(rows[i][1]), role: String(rows[i][2]),
                   label: String(rows[i][3]), row: i + 2 };
    // Echeance glissante, mais ecrite seulement quand il reste peu : les postes
    // interrogent le serveur toutes les 30 s, on ne va pas ecrire a chaque appel.
    try {
      if (!exp || (new Date(exp).getTime() - Date.now()) / 86400000 < SESSION_RENOUV_) {
        sh.getRange(sess.row, 6).setValue(new Date(Date.now() + SESSION_JOURS_ * 86400000).toISOString());
        sh.getRange(sess.row, 7).setValue(nowIso);
      }
    } catch (e) {}
    return sess;
  }
  return null;
}

// Journal des appels sans jeton : au plus un par action et par heure. La phase
// permissive doit montrer ce qu'il reste a mettre a jour, pas noyer le journal.
function _authLogAnon_(action, mode) {
  try {
    const cache = CacheService.getScriptCache();
    const key = 'anon_' + String(action).replace(/[^a-zA-Z0-9]/g, '_').substring(0, 40);
    if (cache.get(key)) return;
    cache.put(key, '1', 3600);
    _logAction_('AUTH_SANS_JETON', 'anonyme', 'action: ' + action + ' / mode: ' + mode);
  } catch (e) {}
}

// Barriere commune aux trois entrees. { ok:true, session } = l'appel continue ;
// { ok:false, ... } = reponse a renvoyer telle quelle au client.
function _authGate_(action, token) {
  if (AUTH_PUBLIC_.indexOf(action) >= 0) return { ok:true, session:null };
  const mode = _authMode_();
  const session = _authResolve_(token);
  if (!session) {
    _authLogAnon_(action, mode);
    if (mode === 'strict') return { ok:false, authRequired:true, error:'Session requise, reconnectez-vous' };
    return { ok:true, session:null };          // phase permissive : on laisse passer
  }
  if (AUTH_ADMIN_.indexOf(action) >= 0 && session.role !== 'admin') {
    _logAction_('AUTH_REFUS_ROLE', session.username, 'action: ' + action + ' / role: ' + session.role);
    return { ok:false, error:"Action reservee a l'administrateur" };
  }
  return { ok:true, session:session };
}

// Deconnexion : la session est eteinte cote serveur, le jeton ne vaut plus rien.
function handleLogout(data) {
  const sess = _authResolve_((data && data.tk) || '');
  if (!sess) return { ok:true };               // inconnue ou deja eteinte
  try { _authSheet_().getRange(sess.row, 8).setValue('oui'); } catch (e) {}
  _logAction_('LOGOUT', sess.username, '');
  return { ok:true };
}

// ============================================================
// ROUTEUR — POST
// ============================================================
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    _rateLimitCheck_(data.username || data.caissier || data.operateur || 'anon');
    const action = data.action;
    // Qui parle ? (cf. SESSIONS plus haut : permissive journalise, strict refuse)
    const gate = _authGate_(action, data.tk);
    if (!gate.ok) return jsonResp(gate);
    let result;

    // POS existant — inchangé
    if      (action === 'login')             result = handleLogin(data);
    else if (action === 'logout')            result = handleLogout(data);
    else if (action === 'getProducts')       result = handleGetProducts();
    else if (action === 'saveProduct')       result = handleSaveProduct(data);
    else if (action === 'deleteProduct')     result = handleDeleteProduct(data);
    else if (action === 'addSale')           result = handleAddSale(data);
    else if (action === 'deleteSale')        result = handleDeleteSale(data);
    else if (action === 'stockMove')         result = handleStockMove(data);
    else if (action === 'getSales')          result = handleGetSales(data);
    else if (action === 'getUsers')          result = handleGetUsers();
    else if (action === 'saveUser')          result = handleSaveUser(data);
    else if (action === 'deleteUser')        result = handleDeleteUser(data);
    else if (action === 'addReservation')    result = handleAddReservation(data);
    else if (action === 'updateReservation') result = handleUpdateReservation(data);
    else if (action === 'getReservations')   result = handleGetReservations();
    else if (action === 'addCommande')       result = handleAddCommande(data);
    else if (action === 'updateCommande')    result = handleUpdateCommande(data);
    else if (action === 'getCommandes')      result = handleGetCommandes(data);
    else if (action === 'getCommandesIndex') result = handleGetCommandesIndex(data);
    else if (action === 'addEncaissement')   result = handleAddEncaissement(data);
    else if (action === 'getEncaissements')  result = handleGetEncaissements(data);
    else if (action === 'remettreFonds')     result = handleRemettreFonds(data);
    else if (action === 'recalcRestes')      result = handleRecalcRestes(data);
    else if (action === 'saveDepense')       result = handleSaveDepense(data);
    else if (action === 'getDepenses')       result = handleGetDepenses(data);
    else if (action === 'deleteDepense')     result = handleDeleteDepense(data);
    else if (action === 'saveCourseLibre')   result = handleSaveCourseLibre(data);
    else if (action === 'getCoursesLibres')  result = handleGetCoursesLibres(data);
    else if (action === 'deleteCourseLibre') result = handleDeleteCourseLibre(data);
    else if (action === 'saveLivraisonEtat')  result = handleSaveLivraisonEtat(data);
    else if (action === 'getLivraisonsEtats') result = handleGetLivraisonsEtats(data);
    else if (action === 'getLivraisonsJournal') result = handleGetLivraisonsJournal(data);
    else if (action === 'reporterLivraison')  result = handleReporterLivraison(data);
    else if (action === 'addBat')            result = handleAddBat(data);
    else if (action === 'getBats')           result = handleGetBats(data);
    else if (action === 'saveFinition')      result = handleSaveFinition(data);
    else if (action === 'getFinition')       result = handleGetFinition(data);
    else if (action === 'saveSuiviManuel')   result = handleSaveSuiviManuel(data);
    else if (action === 'getSuiviManuel')    result = handleGetSuiviManuel(data);
    else if (action === 'addArretCaisse')    result = handleAddArretCaisse(data);
    else if (action === 'getArretsCaisse')   result = handleGetArretsCaisse(data);
    else if (action === 'logActivity')       result = handleLogActivity(data);
    else if (action === 'getJournal')        result = handleGetJournal(data);
    // Nouveaux modules
    else if (action === 'getDossiers')       result = handleGetDossiers(data);
    else if (action === 'getDossiersIndex')  result = handleGetDossiersIndex();
    else if (action === 'saveDossier')       result = handleSaveDossier(data);
    else if (action === 'corrigerDatesSaisie') result = handleCorrigerDatesSaisie(data);
    else if (action === 'updateDossier')     result = handleUpdateDossier(data);
    else if (action === 'cloturerDossier')   result = handleCloturerDossier(data);
    else if (action === 'annulerDossier')    result = handleAnnulerDossier(data);
    else if (action === 'setEtapeManuelle')  result = handleSetEtapeManuelle(data);
    else if (action === 'setEtapeNote')      result = handleSetEtapeNote(data);
    else if (action === 'setDossierInstallation') result = handleSetDossierInstallation(data);
    else if (action === 'setDossierUrgent')  result = handleSetDossierUrgent(data);
    else if (action === 'creerDossierManuel') result = handleCreerDossierManuel(data);
    else if (action === 'saveTacheLibre')    result = handleSaveTacheLibre(data);
    else if (action === 'setTacheLibrePhotos') result = handleSetTacheLibrePhotos(data);
    else if (action === 'attribuerTache')    result = handleAttribuerTache(data);
    else if (action === 'changerOperateurTache') result = handleChangerOperateurTache(data);
    else if (action === 'setTacheEcheance')  result = handleSetTacheEcheance(data);
    else if (action === 'getTaches')         result = handleGetTaches(data);
    else if (action === 'getTachesIndex')    result = handleGetTachesIndex();
    else if (action === 'deleteTache')       result = handleDeleteTache(data);
    else if (action === 'deleteTachesDossier') result = handleDeleteTachesDossier(data);
    else if (action === 'saveTacheSubtasks') result = handleSaveTacheSubtasks(data);
    else if (action === 'pointerAction')     result = handlePointerAction(data);
    else if (action === 'getDashboard')      result = handleGetDashboard();
    else if (action === 'getControlPatron')  result = handleGetControlPatron(data);
    else if (action === 'uploadFile')        result = handleUploadFile(data);
    else if (action === 'getDriveFolderUrl') result = handleGetDriveFolderUrl();
    // Suivi BAT : vue Sheets auto + arborescence Drive par client. En POST
    // uniquement : les trois écrivent (feuilles et/ou Drive).
    else if (action === 'setupSuiviBat')     result = handleSetupSuiviBat(data);
    else if (action === 'getDossierDriveFolder') result = handleGetDossierDriveFolder(data);
    else if (action === 'rangerFichiersBat') result = handleRangerFichiersBat(data);
    else if (action === 'rattacherFichiersBat') result = handleRattacherFichiersBat(data);
    else if (action === 'clearAllData')      result = handleClearAllData(data);
    else if (action === 'addComment')        result = handleAddComment(data);
    else if (action === 'setCommentReactions') result = handleSetCommentReactions(data);
    else if (action === 'saveNotif')         result = handleSaveNotif(data);
    else if (action === 'setClientPrevenu')  result = handleSetClientPrevenu(data);
    else if (action === 'saveModif')         result = handleSaveModif(data);
    else if (action === 'resolveModif')      result = handleResolveModif(data);
    else if (action === 'getModifs')         result = handleGetModifs(data);
    else if (action === 'saveShopConfig')    result = handleSaveShopConfig(data);
    else if (action === 'saveRythme')        result = handleSaveRythme(data);
    else if (action === 'saveDemandeAchat')  result = handleSaveDemandeAchat(data);
    else if (action === 'getDemandesAchat')  result = handleGetDemandesAchat(data);
    else if (action === 'deleteDemandeAchat') result = handleDeleteDemandeAchat(data);
    else if (action === 'startMachineSession') result = handleStartMachineSession(data);
    else if (action === 'endMachineSession')   result = handleEndMachineSession(data);
    else if (action === 'pauseMachineSession') result = handlePauseMachineSession(data);
    else if (action === 'resumeMachineSession') result = handleResumeMachineSession(data);
    else if (action === 'getMachineSessions')  result = handleGetMachineSessions(data);
    else if (action === 'deleteMachineSession') result = handleDeleteMachineSession(data);
    else if (action === 'getMatieres')       result = handleGetMatieres(data);
    else if (action === 'saveMatiere')       result = handleSaveMatiere(data);
    else if (action === 'deleteMatiere')     result = handleDeleteMatiere(data);
    else if (action === 'mouvementMatiere')  result = handleMouvementMatiere(data);
    else if (action === 'getMouvementsMatieres') result = handleGetMouvementsMatieres(data);
    else if (action === 'getEnseignes')      result = handleGetEnseignes(data);
    else if (action === 'saveEnseigne')      result = handleSaveEnseigne(data);
    else if (action === 'saveInstallation')  result = handleSaveInstallation(data);
    else if (action === 'setInstallationStatut') result = handleSetInstallationStatut(data);
    else if (action === 'deleteInstallation')    result = handleDeleteInstallation(data);
    else result = { ok:false, error:'Action inconnue: ' + action };

    return jsonResp(result);
  } catch(err) {
    return jsonResp({ ok:false, error: err.message });
  }
}

// ============================================================
// ROUTEUR — GET (inchangé + nouvelles routes)
// ============================================================
function doGet(e) {
  if (e.parameter.payload) {
    try {
      const data = JSON.parse(e.parameter.payload);
      const action = data.action;
      // Qui parle ? C'est par ici que passaient toutes les ecritures anonymes.
      const gate = _authGate_(action, data.tk);
      if (!gate.ok) return jsonResp(gate);
      let result;
      // La deconnexion arrive par ce chemin (le client l'envoie comme une ecriture)
      if      (action === 'logout')            result = handleLogout(data);
      else if (action === 'addSale')           result = handleAddSale(data);
      else if (action === 'deleteSale')        result = handleDeleteSale(data);
      else if (action === 'saveProduct')       result = handleSaveProduct(data);
      else if (action === 'deleteProduct')     result = handleDeleteProduct(data);
      else if (action === 'stockMove')         result = handleStockMove(data);
      else if (action === 'saveUser')          result = handleSaveUser(data);
      else if (action === 'deleteUser')        result = handleDeleteUser(data);
      else if (action === 'addReservation')             result = handleAddReservation(data);
      else if (action === 'updateReservation')          result = handleUpdateReservation(data);
      else if (action === 'updateReservationAttachments') result = handleUpdateReservationAttachments(data);
      else if (action === 'addCommande')       result = handleAddCommande(data);
      else if (action === 'updateCommande')    result = handleUpdateCommande(data);
      else if (action === 'addEncaissement')   result = handleAddEncaissement(data);
      else if (action === 'remettreFonds')     result = handleRemettreFonds(data);
      else if (action === 'saveDepense')       result = handleSaveDepense(data);
      else if (action === 'deleteDepense')     result = handleDeleteDepense(data);
      else if (action === 'saveCourseLibre')   result = handleSaveCourseLibre(data);
      else if (action === 'deleteCourseLibre') result = handleDeleteCourseLibre(data);
      else if (action === 'saveLivraisonEtat') result = handleSaveLivraisonEtat(data);
      else if (action === 'reporterLivraison') result = handleReporterLivraison(data);
      else if (action === 'addBat')            result = handleAddBat(data);
      else if (action === 'saveFinition')      result = handleSaveFinition(data);
      else if (action === 'getFinition')       result = handleGetFinition(data);
      else if (action === 'saveSuiviManuel')   result = handleSaveSuiviManuel(data);
      else if (action === 'getSuiviManuel')    result = handleGetSuiviManuel(data);
      else if (action === 'addArretCaisse')    result = handleAddArretCaisse(data);
      else if (action === 'updateDossier')     result = handleUpdateDossier(data);
      else if (action === 'cloturerDossier')   result = handleCloturerDossier(data);
      else if (action === 'annulerDossier')    result = handleAnnulerDossier(data);
      else if (action === 'setEtapeManuelle')  result = handleSetEtapeManuelle(data);
      else if (action === 'setEtapeNote')      result = handleSetEtapeNote(data);
      else if (action === 'setDossierInstallation') result = handleSetDossierInstallation(data);
      else if (action === 'setDossierUrgent')  result = handleSetDossierUrgent(data);
      else if (action === 'attribuerTache')    result = handleAttribuerTache(data);
      else if (action === 'changerOperateurTache') result = handleChangerOperateurTache(data);
      else if (action === 'setTacheEcheance')  result = handleSetTacheEcheance(data);
      else if (action === 'pointerAction')     result = handlePointerAction(data);
      else if (action === 'deleteTache')       result = handleDeleteTache(data);
      else if (action === 'deleteTachesDossier') result = handleDeleteTachesDossier(data);
      else if (action === 'saveTacheSubtasks') result = handleSaveTacheSubtasks(data);
      else if (action === 'addComment')        result = handleAddComment(data);
      else if (action === 'setCommentReactions') result = handleSetCommentReactions(data);
      else if (action === 'saveNotif')         result = handleSaveNotif(data);
      else if (action === 'setClientPrevenu')  result = handleSetClientPrevenu(data);
      else if (action === 'saveModif')         result = handleSaveModif(data);
      else if (action === 'resolveModif')      result = handleResolveModif(data);
      else if (action === 'logActivity')       result = handleLogActivity(data);
      else if (action === 'saveShopConfig')    result = handleSaveShopConfig(data);
      else if (action === 'saveRythme')        result = handleSaveRythme(data);
      else if (action === 'clearAllData')      result = handleClearAllData(data);
      else if (action === 'saveTacheLibre')    result = handleSaveTacheLibre(data);
      else if (action === 'setTacheLibrePhotos') result = handleSetTacheLibrePhotos(data);
      else if (action === 'saveDossier')       result = handleSaveDossier(data);
      else if (action === 'creerDossierManuel') result = handleCreerDossierManuel(data);
      else if (action === 'saveDemandeAchat')  result = handleSaveDemandeAchat(data);
      else if (action === 'deleteDemandeAchat') result = handleDeleteDemandeAchat(data);
      else if (action === 'getControlPatron')   result = handleGetControlPatron(data);
      else if (action === 'startMachineSession') result = handleStartMachineSession(data);
      else if (action === 'endMachineSession')   result = handleEndMachineSession(data);
      else if (action === 'pauseMachineSession') result = handlePauseMachineSession(data);
      else if (action === 'resumeMachineSession') result = handleResumeMachineSession(data);
      else if (action === 'deleteMachineSession') result = handleDeleteMachineSession(data);
      else if (action === 'saveMatiere')       result = handleSaveMatiere(data);
      else if (action === 'deleteMatiere')     result = handleDeleteMatiere(data);
      else if (action === 'mouvementMatiere')  result = handleMouvementMatiere(data);
      else if (action === 'saveEnseigne')      result = handleSaveEnseigne(data);
      else if (action === 'saveInstallation')  result = handleSaveInstallation(data);
      else if (action === 'setInstallationStatut') result = handleSetInstallationStatut(data);
      else if (action === 'deleteInstallation')    result = handleDeleteInstallation(data);
      else result = { ok:false, error:'Action payload inconnue: ' + action };
      return jsonResp(result);
    } catch(err) {
      return jsonResp({ ok:false, error:'Payload invalide: ' + err.message });
    }
  }

  try {
    const action = e.parameter.action || 'ping';
    // Qui parle ? (le jeton arrive en &tk=)
    const gate = _authGate_(action, e.parameter.tk);
    if (!gate.ok) return jsonResp(gate);
    if (action === 'ping')            return jsonResp({ ok:true, message:'FOREVER MG POS actif ', version: SERVER_VERSION, ts: Date.now() });
    if (action === 'login')           return jsonResp(handleLogin({ username:e.parameter.username||'', password:e.parameter.password||'' }));
    if (action === 'logout')          return jsonResp(handleLogout(e.parameter));
    if (action === 'getProducts')     return jsonResp(handleGetProducts());
    if (action === 'getSales')        return jsonResp(handleGetSales(e.parameter));
    if (action === 'getUsers')        return jsonResp(handleGetUsers());
    if (action === 'getReservations') return jsonResp(handleGetReservations());
    if (action === 'getCommandes')    return jsonResp(handleGetCommandes(e.parameter));
    if (action === 'getCommandesIndex') return jsonResp(handleGetCommandesIndex(e.parameter));
    if (action === 'getEncaissements') return jsonResp(handleGetEncaissements(e.parameter));
    if (action === 'getDepenses')     return jsonResp(handleGetDepenses(e.parameter));
    if (action === 'getCoursesLibres') return jsonResp(handleGetCoursesLibres(e.parameter));
    if (action === 'getLivraisonsEtats') return jsonResp(handleGetLivraisonsEtats(e.parameter));
    if (action === 'getLivraisonsJournal') return jsonResp(handleGetLivraisonsJournal(e.parameter));
    if (action === 'getBats')          return jsonResp(handleGetBats(e.parameter));
    if (action === 'getFinition')      return jsonResp(handleGetFinition(e.parameter));
    if (action === 'getSuiviManuel')  return jsonResp(handleGetSuiviManuel(e.parameter));
    if (action === 'getArretsCaisse')  return jsonResp(handleGetArretsCaisse(e.parameter));
    if (action === 'getDossiers')     return jsonResp(handleGetDossiers(e.parameter));
    if (action === 'getDossiersIndex') return jsonResp(handleGetDossiersIndex());
    if (action === 'getTaches')       return jsonResp(handleGetTaches(e.parameter));
    if (action === 'getTachesIndex')  return jsonResp(handleGetTachesIndex());
    if (action === 'getDashboard')    return jsonResp(handleGetDashboard());
    if (action === 'getSuivi')        return jsonResp(handleGetSuivi(e.parameter));
    if (action === 'getControlPatron') return jsonResp(handleGetControlPatron(e.parameter));
    if (action === 'migrateCommandeIds') return jsonResp(migrateCommandeIds());
    if (action === 'migrateDedupDossiers') return jsonResp(migrateDedupDossiers());
    if (action === 'recalcProgression')   return jsonResp(handleRecalcProgression());
    if (action === 'recalcRestes')       return jsonResp(handleRecalcRestes(e.parameter));
    if (action === 'diagCommandeErrors') return jsonResp(diagCommandeErrors());
    if (action === 'fixCommandeErrors')  return jsonResp(fixCommandeErrors());
    if (action === 'getComments')     return jsonResp(handleGetComments(e.parameter));
    if (action === 'getNotifs')       return jsonResp(handleGetNotifs(e.parameter));
    if (action === 'getModifs')       return jsonResp(handleGetModifs(e.parameter));
    if (action === 'getShopConfig')   return jsonResp(handleGetShopConfig());
    if (action === 'getRythme')       return jsonResp(handleGetRythme());
    if (action === 'initSheets')      return jsonResp(initSheets());
    if (action === 'setupBackup')     return jsonResp(createDailyBackupTrigger());
    if (action === 'runBackupNow')    return jsonResp(dailyBackup());
    if (action === 'getJournal')        return jsonResp(handleGetJournal(e.parameter));
    if (action === 'getDriveFolderUrl') return jsonResp(handleGetDriveFolderUrl());
    if (action === 'getSharedFiles')    return jsonResp(handleGetSharedFiles());
    if (action === 'getDemandesAchat')  return jsonResp(handleGetDemandesAchat(e.parameter));
    if (action === 'getMachineSessions') return jsonResp(handleGetMachineSessions(e.parameter));
    if (action === 'getMatieres')       return jsonResp(handleGetMatieres(e.parameter));
    if (action === 'getMouvementsMatieres') return jsonResp(handleGetMouvementsMatieres(e.parameter));
    if (action === 'getEnseignes')      return jsonResp(handleGetEnseignes(e.parameter));
    return jsonResp({ ok:false, error:'Action GET inconnue: ' + action });
  } catch(err) {
    return jsonResp({ ok:false, error:'GET error: ' + err.message });
  }
}

function jsonResp(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSS() { return SpreadsheetApp.openById(SHEET_ID); }

// ============================================================
// MODES DE PAIEMENT — table unique (miroir de PAY_LABELS côté app.js)
// cash | mobile | cheque | virement. Tout mode inconnu retombe sur 'mobile'
// (héritage : avant chèque/virement, tout ce qui n'était pas 'cash' était du
// Mobile Money).
// ============================================================
var PAY_LABELS_ = { cash:'Espèces', mobile:'Mobile Money', cheque:'Chèque', virement:'Virement' };
// En-têtes de la feuille des arrêts de caisse. Total_Virement est en DERNIÈRE
// position (col 17) : ajouté après coup, il ne devait décaler aucune colonne.
var ARRET_HEADERS_ = ['ID','Date','Heure','Caissier','Caissier_Label','NbTransactions',
  'Total_Especes','Total_Mobile','Total_Cheque','Total_General','Fond_Caisse',
  'Especes_Reelles','Ecart','Billetage','Lignes','Notes','Total_Virement'];
var PAY_KEYS_ = ['cash','mobile','cheque','virement'];
function _payKey_(m)   { var k = String(m || '').toLowerCase(); return PAY_KEYS_.indexOf(k) >= 0 ? k : 'mobile'; }
function _payLabel_(m) { return PAY_LABELS_[_payKey_(m)]; }
// Paiement bancaire (chèque / virement) : provider = banque, ref = n° / référence
function _isBankPay_(m) { var k = _payKey_(m); return k === 'cheque' || k === 'virement'; }
// Libellé Sheet → clé interne (lecture des feuilles)
function _payKeyFromLabel_(s) {
  var t = String(s || '').trim().toLowerCase();
  for (var i = 0; i < PAY_KEYS_.length; i++) {
    if (PAY_LABELS_[PAY_KEYS_[i]].toLowerCase() === t) return PAY_KEYS_[i];
  }
  return 'cash';
}

// ============================================================
// INIT — crée les nouvelles feuilles sans toucher aux existantes
// ============================================================
function initSheets() {
  const ss = getSS();

  // Feuilles existantes POS (préservées telles quelles)
  ensureSheet(ss, SHEET_PRODUCTS,   ['ID','Nom','Categorie','Emoji','Code','Prix_Vente','Prix_Achat','Stock','Stock_Min','Date_MAJ']);
  ensureSheet(ss, SHEET_SALES,      ['ID','Date','Heure','Article','Quantite','Prix_Unitaire','Sous_Total','Total_Vente','Paiement','Fournisseur','Reference','Caissier','Titulaire_Paiement','Date_Piece','Client','Contact','Remise','Accompte']);
  // Colonnes 13-14 renommées : elles servent maintenant aux chèques ET aux virements
  const salesSh = ss.getSheetByName(SHEET_SALES);
  if (salesSh && salesSh.getLastColumn() >= 14 &&
      String(salesSh.getRange(1, 13).getValue()) === 'Titulaire_Cheque') {
    salesSh.getRange(1, 13, 1, 2).setValues([['Titulaire_Paiement','Date_Piece']]);
  }
  ensureSheet(ss, SHEET_STOCK_LOG,  ['Date','Article','Type','Quantite','Stock_Avant','Stock_Apres','Motif','Caissier']);
  ensureSheet(ss, SHEET_USERS,      ['Username','MotDePasse','Role','Nom','Actif']);
  // Réservations — ajouter col 22 Attachments_JSON si absente
  const resSh = ss.getSheetByName(SHEET_RESERVATIONS) || ss.insertSheet(SHEET_RESERVATIONS);
  const resHeaders = resSh.getLastColumn() > 0 ? resSh.getRange(1,1,1,resSh.getLastColumn()).getValues()[0] : [];
  if (!resHeaders.includes('Attachments_JSON')) {
    const col = Math.max(resHeaders.length, 21) + 1;
    resSh.getRange(1, col).setValue('Attachments_JSON');
  }
  ensureSheet(ss, SHEET_RESERVATIONS,['ID','Date','Heure','Client_Nom','Client_Contact','Article','Quantite','Prix_Unitaire','Sous_Total_Article','Sous_Total_Vente','Remise','Net_A_Payer','Accompte','Restant','Mode_Depot','Fournisseur_Mobile','Reference','Caissier','Statut','Date_Finalisation','Vente_ID','Attachments_JSON','Mode_Livraison','Adresse_Livraison','Frais_Livraison','Date_Livraison']);
  // Commandes client — mise à jour de l'en-tête si besoin
  const cmdSh = ss.getSheetByName(SHEET_COMMANDES) || ss.insertSheet(SHEET_COMMANDES);
  cmdSh.getRange(1, 1, 1, 24).setValues([['ID','Date','Caissier','Client_Nom','Client_Contact','Articles','Mode_Livraison','Adresse_Livraison','Frais_Livraison','Date_Livraison','Sous_Total','Remise','Total','Accompte','Restant','Mode_Depot','Fournisseur_Mobile','Reference','Notes','Statut','Date_Finalisation','Vente_ID','Date_Livraison_Prod','Date_BAT']]);

  // Journal centralisé des encaissements (fiche d'encaissement / arrêt de caisse — vue patron)
  ensureSheet(ss, SHEET_ENCAISSEMENTS, ['ID','Date','Heure','Caissier','Caissier_Label','Source','Ref','Ref_Label','Client','Montant','Mode','Fournisseur','Reference','Type','Reste_Apres']);

  // Arrêts de caisse (clôtures) — Total_Virement ajouté en col 17 si absent
  const arrSh = ensureSheet(ss, SHEET_ARRETS, ARRET_HEADERS_);
  if (arrSh.getLastColumn() < 17) {
    arrSh.getRange(1, 17).setValue('Total_Virement')
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }

  // Journal des dépenses / achats (sorties d'argent)
  ensureSheet(ss, SHEET_DEPENSES, DEPENSE_HEADERS_);

  // Courses libres du coursier (hors commandes)
  ensureSheet(ss, SHEET_COURSES_LIBRES, COURSE_LIBRE_HEADERS_);

  // État terrain des livraisons (départ coursier / livrée / retour)
  ensureSheet(ss, SHEET_LIVRAISONS, LIVRAISON_HEADERS_);

  // Historique des mouvements de livraison
  ensureSheet(ss, SHEET_LIV_JOURNAL, LIV_JOURNAL_HEADERS_);

  // Nouvelles feuilles production
  ensureSheet(ss, SHEET_DOSSIERS, DOSSIER_HEADERS);
  ensureSheet(ss, SHEET_TACHES,     ['ID','DossierID','NumeroDossier','Etape','EtapeLabel','Operateur','Statut','DateAssignation','DateDebut','DateFin','Commentaire','AssignePar','Priorite','Echeance','Photos','Equipe']);
  // Suivi machines (sessions de travail)
  ensureSheet(ss, SHEET_MACHINES, MACHINE_HEADERS);

  // Stock matieres premieres de l'atelier (fiches + journal des mouvements)
  ensureSheet(ss, SHEET_MATIERES, MATIERE_HEADERS);
  ensureSheet(ss, SHEET_MVT_MATIERES, MVT_MATIERE_HEADERS);

  // Chantiers d'enseignes + interventions de pose
  ensureSheet(ss, SHEET_ENSEIGNES, ENSEIGNE_HEADERS);
  ensureSheet(ss, SHEET_INSTALLATIONS, INSTALLATION_HEADERS);

  return { ok:true, message:'Feuilles initialisées ' };
}

// ============================================================
// INTÉGRITÉ FINANCIÈRE — verrou, idempotence, colonnes à chaud
// ============================================================
// Pourquoi cette section existe : toutes les écritures d'argent passent par un
// GET `?payload=` (cf. apiCall côté app.js). Un GET est rejouable — par le
// navigateur, par le proxy de l'opérateur mobile, par la file hors ligne de
// l'app — et Apps Script n'a aucune notion de transaction. Sans garde-fou, une
// vente rejouée s'écrit deux fois ET décrémente le stock deux fois.
//
// Trois mécanismes, du plus rapide au plus durable :
//   1. UID client (`data.uid`) — identifiant GLOBALEMENT unique de l'opération
//      (poste + horodatage + aléa). Deux appels portant le même UID sont le
//      MÊME geste, pas deux gestes identiques. C'est la seule façon de
//      distinguer « le caissier a encaissé 2 × 50 000 » d'« un appel rejoué ».
//   2. Cache d'idempotence (CacheService, 6 h) — répond instantanément au rejeu
//      avec le MÊME résultat, sans toucher la feuille.
//   3. Colonne UID dans la feuille — filet durable : le cache peut être vidé,
//      la feuille non. C'est elle qui fait foi au-delà de 6 h.
// Le tout sous LockService : le contrôle d'unicité et l'écriture doivent être
// indivisibles, sinon deux appels simultanés passent tous les deux le contrôle.

const IDEM_TTL_     = 21600;  // 6 h — plafond de CacheService
const LOCK_WAIT_MS_ = 25000;  // attente du verrou avant abandon
const CLOTURE_TOL_  = 1;      // tolérance d'arrondi sur un solde, en Ariary

// Exécute `fn` sous verrou de script. Toute écriture d'argent doit passer ici :
// un verrou pris 25 s couvre largement une écriture Sheets (~1-3 s) et rend
// l'échec explicite plutôt que d'écrire par-dessus un autre poste.
// RÉENTRANT : handleAddSale prend le verrou puis appelle updateStock_ et
// creerDossiersFromVente_, qui le prenaient déjà pour leur propre compte. Un
// compteur de profondeur évite qu'un appel imbriqué ne relâche le verrou du
// geste englobant au milieu d'une écriture — le pire des deux mondes : on
// croirait être protégé en ne l'étant plus.
var _LOCK_DEPTH_ = 0;
function _withLock_(fn) {
  if (_LOCK_DEPTH_ > 0) { _LOCK_DEPTH_++; try { return fn(); } finally { _LOCK_DEPTH_--; } }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS_)) {
    return { ok:false, error:'Serveur occupé, réessayez dans un instant', busy:true };
  }
  _LOCK_DEPTH_ = 1;
  try { return fn(); }
  finally { _LOCK_DEPTH_ = 0; try { lock.releaseLock(); } catch(e) {} }
}

// Variante pour les helpers INTERNES (updateStock_, creerDossiersFromVente_…) :
// ils renvoient une valeur métier, pas une réponse d'API — un verrou indisponible
// doit donc lever, pas se confondre avec un résultat.
function _lockedCall_(fn, ms) {
  if (_LOCK_DEPTH_ > 0) { _LOCK_DEPTH_++; try { return fn(); } finally { _LOCK_DEPTH_--; } }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(ms || LOCK_WAIT_MS_)) throw new Error('Serveur occupé, réessayez dans un instant');
  _LOCK_DEPTH_ = 1;
  try { return fn(); }
  finally { _LOCK_DEPTH_ = 0; try { lock.releaseLock(); } catch(e) {} }
}

function _idemKey_(scope, uid) {
  return 'idem_' + String(scope) + '_' + String(uid).replace(/[^a-zA-Z0-9_-]/g, '').substring(0, 180);
}

// Idempotence + verrou en un seul geste. `scope` = famille d'opération
// ('sale', 'commande', 'encaissement'…), `uid` = identité de CE geste.
// Sans uid (client ancien, pas encore mis à jour), on garde au moins le verrou :
// on perd l'idempotence de cache, jamais la sérialisation — et les handlers
// gardent par ailleurs leur contrôle d'unicité en feuille.
function _opIdem_(scope, uid, fn) {
  const u = String(uid || '').trim();
  if (!u) return _withLock_(fn);

  const cache = CacheService.getScriptCache();
  const key   = _idemKey_(scope, u);
  const hit   = cache.get(key);
  if (hit) return _idemReplay_(hit);

  return _withLock_(function() {
    // Deuxième lecture SOUS verrou : deux appels simultanés arrivent ici l'un
    // après l'autre, et le second doit voir ce que le premier vient d'écrire.
    const again = cache.get(key);
    if (again) return _idemReplay_(again);
    const res = fn();
    if (res && res.ok) { try { cache.put(key, JSON.stringify(res), IDEM_TTL_); } catch(e) {} }
    return res;
  });
}

function _idemReplay_(raw) {
  try { const r = JSON.parse(raw); r.dedup = true; return r; }
  catch(e) { return { ok:true, dedup:true }; }
}

// Garantit que la feuille a au moins les colonnes voulues ET que leurs en-têtes
// y figurent, SANS insérer de colonne au milieu : les colonnes existantes ne
// bougent jamais, donc aucun lecteur positionnel n'est décalé. C'est le motif
// déjà employé pour Total_Virement et Titulaire_Paiement, factorisé.
function _ensureTailCols_(sh, firstCol, labels) {
  const need = (firstCol + labels.length - 1) - sh.getMaxColumns();
  if (need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), need);
  const cur = sh.getRange(1, firstCol, 1, labels.length).getValues()[0];
  let manque = false;
  for (let i = 0; i < labels.length; i++) if (String(cur[i] || '') !== labels[i]) manque = true;
  if (manque) {
    sh.getRange(1, firstCol, 1, labels.length).setValues([labels])
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }
  return firstCol;
}

// Cherche une ligne par valeur de colonne. Renvoie le n° de ligne (1-based) ou 0.
// Lecture d'UNE colonne : beaucoup moins de données transférées qu'un getDataRange().
function _findRow_(sh, col, val) {
  const last = sh.getLastRow();
  if (last < 2 || col > sh.getMaxColumns()) return 0;
  const v = String(val);
  if (!v) return 0;
  const colVals = sh.getRange(2, col, last - 1, 1).getValues();
  for (let i = 0; i < colVals.length; i++) if (String(colVals[i][0]) === v) return i + 2;
  return 0;
}

// Même chose sur deux colonnes (clé composite ID + caissier, telle qu'elle
// existe déjà dans Encaissements et ArretsCaisse : les ID y sont des compteurs
// LOCAUX à chaque poste, donc répétés d'un caissier à l'autre — seul le couple
// identifie une écriture, et c'est pour ça qu'on ne supprime rien sur l'ID seul).
function _findRow2_(sh, col1, val1, col2, val2) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const n    = Math.max(col1, col2);
  const rows = sh.getRange(2, 1, last - 1, Math.min(n, sh.getMaxColumns())).getValues();
  const a = String(val1), b = String(val2);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][col1 - 1]) === a && String(rows[i][col2 - 1]) === b) return i + 2;
  }
  return 0;
}

// ── B. LE RESTE À PAYER EST CALCULÉ, JAMAIS REÇU ───────────
// Le solde d'une commande DÉCOULE du total et des encaissements vérifiés. Ce
// n'est pas une donnée que l'interface déclare : c'est un résultat. Tant que
// `Restant` était une cellule librement écrite par le client, deux postes
// pouvaient y inscrire deux vérités, et un acompte encaissé hors ligne ne s'y
// reflétait jamais.
//
// Règle : reste = total − (encaissements − remboursements/avoirs), borné à 0.
// Un encaissement de type 'remboursement' ou 'avoir' COMPTE EN NÉGATIF : rendre
// de l'argent au client rouvre sa dette d'autant.
const ENC_TYPES_NEGATIFS_ = ['remboursement', 'avoir', 'annulation'];

function _encSigne_(montant, type) {
  const m = Number(montant) || 0;
  return ENC_TYPES_NEGATIFS_.indexOf(String(type || '').toLowerCase()) >= 0 ? -m : m;
}

// Encaissements par référence, pour une source donnée ('commande' /
// 'reservation'), en UN seul passage de la feuille. On retient le montant NET
// et le NOMBRE de mouvements : c'est le nombre qui dit si le journal a quelque
// chose à dire sur cette commande. Un net de zéro n'est pas « pas de
// mouvement » — un acompte suivi de son remboursement fait zéro, et cette
// commande est bel et bien due en entier.
function _encaisseParRef_(ss, source) {
  const m  = {};
  const sh = ss.getSheetByName(SHEET_ENCAISSEMENTS);
  if (!sh) return m;
  const last = sh.getLastRow();
  if (last < 2) return m;
  // cols 6=Source, 7=Ref, 10=Montant, 14=Type  → bloc 6..14
  const rows = sh.getRange(2, 6, last - 1, 9).getValues();
  const src  = String(source);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) !== src) continue;
    const ref = String(rows[i][1]);
    if (!ref) continue;
    const e = m[ref] || (m[ref] = { net:0, n:0 });
    e.net += _encSigne_(rows[i][4], rows[i][8]);
    e.n++;
  }
  return m;
}

// Encaissé net d'UNE commande. `index` = résultat de _encaisseParRef_ quand on
// traite plusieurs commandes (évite de rebalayer la feuille pour chacune).
function _encaisseCommande_(ss, id, index) {
  const e = (index || _encaisseParRef_(ss, 'commande'))[String(id)];
  return e ? Number(e.net) || 0 : 0;
}

// Le journal a-t-il quelque chose à dire sur cette commande ? C'est la bonne
// question quand on se demande si l'on peut encore faire confiance au champ
// `Accompte` saisi à la main — et non « le net est-il nul ».
function _aEncaissements_(ss, id, index) {
  const e = (index || _encaisseParRef_(ss, 'commande'))[String(id)];
  return !!(e && e.n > 0);
}

// Le solde qui fait foi. `accompteLegacy` sert de repli pour les commandes
// créées AVANT le journal d'encaissements : sans AUCUN mouvement journalisé,
// l'acompte inscrit sur la commande est la seule trace du versement, et
// l'ignorer réclamerait au client de l'argent qu'il a déjà donné. Dès qu'un
// mouvement existe, le journal fait foi seul — y compris s'il totalise zéro.
function _resteCommande_(ss, id, total, accompteLegacy, index) {
  const e  = (index || _encaisseParRef_(ss, 'commande'))[String(id)];
  const vu = (e && e.n > 0) ? (Number(e.net) || 0) : (Number(accompteLegacy) || 0);
  return { encaisse: vu, reste: Math.max(0, (Number(total) || 0) - vu),
           journalise: !!(e && e.n > 0) };
}

// Réécrit Accompte (col 14) et Restant (col 15) d'une commande d'après le
// journal. Appelé après toute écriture qui change l'un des deux termes du
// calcul : création, modification du total, nouvel encaissement.
function _majResteCommande_(ss, id, ligne, index) {
  const sh = ss.getSheetByName(SHEET_COMMANDES);
  if (!sh) return null;
  const row = ligne || _findRow_(sh, 1, id);
  if (!row) return null;
  const total     = Number(sh.getRange(row, 13).getValue()) || 0;
  const accompteL = Number(sh.getRange(row, 14).getValue()) || 0;
  const r = _resteCommande_(ss, id, total, accompteL, index);
  sh.getRange(row, 14).setValue(r.encaisse);
  sh.getRange(row, 15).setValue(r.reste);
  return r;
}

function ensureSheet(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.getRange(1,1,1,headers.length)
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }
  return sh;
}

// ============================================================
// AUTH — identique à l'original
// ============================================================
function handleLogin(data) {
  // Un mot de passe ne se devine pas a la chaine : 10 essais par minute et par
  // identifiant. La route GET de connexion n'avait, elle, aucune limite.
  try { _rateLimitCheck_('login_' + String(data.username || '').toLowerCase(), 10); }
  catch (e) { return { ok:false, error: e.message }; }
  const ss         = getSS();
  const sh         = ss.getSheetByName(SHEET_USERS);
  if (!sh) return { ok:false, error:'Feuille Utilisateurs introuvable' };
  const rows       = sh.getDataRange().getValues();
  const inputUser  = String(data.username || '').trim().toLowerCase();
  const inputPwd   = String(data.password  || '').trim();
  const inputHash  = _hashPwd_(inputPwd);

  for (let i = 1; i < rows.length; i++) {
    const r          = rows[i];
    const storedUser = String(r[0] || '').trim().toLowerCase();
    const storedPwd  = String(r[1] || '').trim();
    const isActif    = String(r[4] || 'oui').trim().toLowerCase() !== 'non';

    if (storedUser !== inputUser || !isActif) continue;
    if (!storedPwd) continue; // compte sans mot de passe défini → connexion impossible (sécurité)

    // Hash 64 hex → comparaison sécurisée ; sinon plaintext (migration progressive)
    const isHashed = /^[0-9a-f]{64}$/i.test(storedPwd);
    const matches  = isHashed ? (storedPwd === inputHash) : (storedPwd === inputPwd);

    if (matches) {
      if (!isHashed) {
        // Migrer le mot de passe en clair vers le hash lors de la première connexion
        try { sh.getRange(i + 1, 2).setValue(inputHash); } catch(e) {}
      }
      _logAction_('LOGIN_OK', r[0], 'Rôle: ' + r[2]);
      // Jeton de session : c'est lui que le poste presentera a chaque appel.
      const sess = _authIssue_({ username:r[0], role:r[2], label:r[3]||r[0] });
      return { ok:true, user:{ username:r[0], role:r[2], label:r[3]||r[0] },
               token:sess.token, expiresAt:sess.expiresAt };
    }
  }
  _logAction_('LOGIN_FAIL', inputUser, 'Tentative échouée');
  return { ok:false, error:'Identifiants incorrects' };
}

// ============================================================
// PRODUITS — identique à l'original
// ============================================================
function handleGetProducts() {
  const cache    = CacheService.getScriptCache();
  const cacheKey = 'products_v1';
  const cached   = cache.get(cacheKey);
  if (cached) {
    try { return JSON.parse(cached); } catch(e) {}
  }
  const sh       = getSS().getSheetByName(SHEET_PRODUCTS);
  const rows     = sh.getDataRange().getValues();
  const products = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    products.push({ id:r[0], name:r[1], cat:r[2], emoji:r[3], code:r[4],
      price:Number(r[5]), cost:Number(r[6]), stock:Number(r[7]), minStock:Number(r[8]) });
  }
  const result = { ok:true, products };
  try { cache.put(cacheKey, JSON.stringify(result), 300); } catch(e) {} // 5 min
  return result;
}

function handleSaveProduct(data) {
  const p = data.product;
  if (!p || !String(p.name||'').trim()) return { ok:false, error:'Nom de produit requis' };
  if (Number(p.price) < 0)             return { ok:false, error:'Le prix ne peut pas être négatif' };
  if (p.stock !== undefined && Number(p.stock) < 0) return { ok:false, error:'Le stock ne peut pas être négatif' };
  p.name = String(p.name).trim().substring(0, 200); // limiter la longueur

  const ss = getSS(); const sh = ss.getSheetByName(SHEET_PRODUCTS);
  const rows = sh.getDataRange().getValues();
  CacheService.getScriptCache().remove('products_v1'); // invalider le cache
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] == p.id) {
      sh.getRange(i+1,1,1,10).setValues([[p.id,p.name,p.cat||p.category,p.emoji||'',p.code,p.price,p.cost||p.buyPrice||0,p.stock,p.minStock,new Date()]]);
      return { ok:true };
    }
  }
  const newId = rows.length > 1 ? Math.max(...rows.slice(1).map(r=>Number(r[0])||0))+1 : 1;
  sh.appendRow([newId,p.name,p.cat||p.category||'',p.emoji||'',p.code||'',p.price,p.cost||0,p.stock||0,p.minStock||5,new Date()]);
  return { ok:true, id:newId };
}

function handleDeleteProduct(data) {
  const sh = getSS().getSheetByName(SHEET_PRODUCTS);
  const rows = sh.getDataRange().getValues();
  CacheService.getScriptCache().remove('products_v1'); // invalider le cache
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] == data.id) {
      _logAction_('PRODUIT_DELETE', data.deletedBy||'admin', 'ID:' + data.id + ' Nom:' + rows[i][1]);
      sh.deleteRow(i+1); return { ok:true };
    }
  }
  return { ok:false, error:'Produit introuvable' };
}

// ============================================================
// VENTES — avec création automatique de dossier production
// ============================================================
// ── A. UNE VENTE NE S'ÉCRIT QU'UNE FOIS ────────────────────
// Le danger n'est pas l'esthétique d'une ligne en double : c'est que le rejeu
// décrémente le stock une seconde fois et gonfle la caisse du jour. On passe
// donc par _opIdem_ (verrou + idempotence sur l'UID du geste) ET par un
// contrôle d'unicité en feuille sur l'UID, puis à défaut sur l'ID de vente.
function handleAddSale(data) {
  return _opIdem_('sale', data && data.uid, function() { return _addSale_(data); });
}

function _addSale_(data) {
  const sale = data.sale;
  if (!sale || !Array.isArray(sale.items) || sale.items.length === 0) {
    return { ok:false, error:'Vente invalide : panier vide' };
  }
  for (const item of sale.items) {
    if (!String(item.name||'').trim()) return { ok:false, error:'Article sans nom détecté' };
    if (Number(item.qty) <= 0)         return { ok:false, error:'Quantité invalide pour : ' + item.name };
    if (Number(item.price) < 0)        return { ok:false, error:'Prix invalide pour : ' + item.name };
  }

  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_SALES);
  const d  = new Date(sale.date);
  const tz   = Session.getScriptTimeZone();
  const dateS = Utilities.formatDate(d, tz, 'dd/MM/yyyy');
  const timeS = Utilities.formatDate(d, tz, 'HH:mm:ss');
  const modePaiement = _payLabel_(sale.method);

  // Infos pièce bancaire (colonnes 13-14). Chèque ET virement : provider=banque,
  // ref=n° du chèque ou référence du virement (déjà écrits) ; titulaire + date en plus.
  // payTitulaire/payDateRef = champs génériques ; chequeTitulaire/chequeDate = anciens
  // noms (ventes émises avant l'ajout du virement, ou app pas encore rafraîchie).
  const titulaire = sale.payTitulaire || sale.chequeTitulaire || '';
  const rawDate   = sale.payDateRef   || sale.chequeDate      || '';
  let pieceDateS = '';
  if (_isBankPay_(sale.method) && rawDate) {
    const cd = new Date(String(rawDate) + 'T00:00:00');
    pieceDateS = isNaN(cd.getTime()) ? String(rawDate) : Utilities.formatDate(cd, tz, 'dd/MM/yyyy');
  }
  // La feuille Ventes a pu être créée avant l'ajout de ces 2 colonnes → poser l'en-tête si absent.
  if (sh.getLastColumn() < 14) {
    sh.getRange(1, 13, 1, 2).setValues([['Titulaire_Paiement','Date_Piece']])
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }
  // Colonnes 15-18 (Client / Contact / Remise / Accompte) : ajoutées après coup.
  // Sans elles une vente rechargée depuis Sheets se réimprime sans nom de
  // client, sans remise et sans acompte. Posées à chaud comme les colonnes
  // 13-14 : les colonnes 1-14 ne bougent pas, donc aucun lecteur existant
  // (qui lit 8, 12 ou 14 colonnes par position) n'est décalé.
  if (sh.getMaxColumns() < 18) sh.insertColumnsAfter(sh.getMaxColumns(), 18 - sh.getMaxColumns());
  if (sh.getLastColumn() < 18) {
    sh.getRange(1, 15, 1, 4).setValues([['Client','Contact','Remise','Accompte']])
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }

  // Colonne 19 = UID du geste (ajoutée en queue : aucune colonne existante ne
  // bouge). Un rejeu dont le cache d'idempotence a expiré est reconnu ici.
  _ensureTailCols_(sh, 19, ['UID']);
  const uid = String((data && data.uid) || '');
  if (uid && _findRow_(sh, 19, uid)) {
    return { ok:true, saleId:sale.id, dedup:true };
  }
  // Filet supplémentaire : même ID de vente ET même caissier = même vente.
  // Les ID de vente sont des compteurs locaux à chaque poste, le couple seul
  // identifie donc une vente (même raison que pour les encaissements).
  if (sale.id != null && _findRow2_(sh, 1, sale.id, 12, sale.caissier || '')) {
    return { ok:true, saleId:sale.id, dedup:true };
  }

  // Écriture batch : une seule requête Sheets pour tous les articles (x5-10 plus rapide)
  const batchRows = sale.items.map(item => [
    sale.id, dateS, timeS, item.name, item.qty, item.price,
    item.price * item.qty, sale.total,
    modePaiement, sale.provider||'', sale.ref||'', sale.caissier||'',
    titulaire, pieceDateS,
    sale.clientName||'', sale.clientContact||'',
    Number(sale.remise)||0, Number(sale.accompte)||0,
    uid
  ]);
  if (batchRows.length > 0) {
    const lastRow = sh.getLastRow();
    sh.getRange(lastRow + 1, 1, batchRows.length, 19).setValues(batchRows);
  }

  // Stock + log (gardés séquentiels pour le LockService)
  sale.items.forEach(item => {
    updateStock_(ss, item.name, -item.qty);
    logStock_(ss, item.name, 'Vente', -item.qty, 'Vente #'+sale.id, sale.caissier||'');
  });

  //  Création automatique des dossiers de production
  creerDossiersFromVente_(ss, sale);

  _logAction_('VENTE', sale.caissier||'caissier',
    'ID:' + sale.id + ' Total:' + sale.total + ' Articles:' + sale.items.length);
  CacheService.getScriptCache().remove('dashboard_v1'); // invalider le dashboard
  return { ok:true, saleId:sale.id };
}

// Supprime toutes les lignes de la vente `id` (multi-lignes/article) de la feuille Ventes.
// Utilisé par la « dé-finalisation » admin d'une commande (corriger une facture finalisée
// par erreur sans laisser de doublon dans Ventes). Sous lock, du bas vers le haut.
function handleDeleteSale(data) {
  const id = String((data && data.id) || '');
  if (!id) return { ok:false, error:'id manquant' };
  const sh = getSS().getSheetByName(SHEET_SALES);
  if (!sh) return { ok:false, error:'Feuille Ventes introuvable' };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    const rows = sh.getDataRange().getValues();
    let deleted = 0;
    for (let i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][0]) === id) { sh.deleteRow(i + 1); deleted++; }
    }
    _logAction_('VENTE_SUPPR', (data && data.by) || 'admin', 'ID:' + id + ' lignes:' + deleted);
    CacheService.getScriptCache().remove('dashboard_v1');
    return { ok:true, deleted };
  } finally { try { lock.releaseLock(); } catch(e) {} }
}

// PROCHAIN ID SÉQUENTIEL DE DOSSIER — un seul calcul pour les deux écrivains.
//
// La colonne A mêle deux familles d'ids : les séquentiels D#### que le serveur
// écrit (1502 à ce jour) et ceux que le client fabrique lui-même,
// D_CMD_<id> / D_RES_<id> (1347). Seuls les premiers forment une suite.
//
// Or les deux écrivains calculaient ce maximum différemment, et l'un avalait
// les ids du client : `replace(/[^\d]/g,'')` transforme D_CMD_23_333460000 en
// 23333460000, et le maximum sortait à 1,78 × 10²⁷ — au-delà de la portée des
// entiers en virgule flottante, où max + 1 === max. Une seule création de
// dossier manuel aurait donc suffi à ce que TOUS les dossiers suivants portent
// le même id, et la contamination gagnait l'autre écrivain : son
// `replace('D','')` aurait lu cette ligne comme un nombre valide.
//
// D'où ce calcul unique, qui ne regarde QUE /^D\d{1,7}$/ — les ids du client
// sont ignorés, et une ligne aberrante ne peut plus emporter la suite.
function _maxIdSeqDossier_(rows) {
  let max = 0;
  for (let i = 1; i < rows.length; i++) {
    const id = String(((rows[i] || [])[0]) || '');
    if (!/^D\d{1,7}$/.test(id)) continue;
    const n = Number(id.slice(1));
    if (n > max) max = n;
  }
  return max;
}

// Les ids déjà pris, pour n'en réutiliser aucun. Le maximum ci-dessus suffit en
// théorie ; ce relevé est la garantie, lui, qu'aucun doublon ne peut sortir
// d'ici même si la suite a des trous ou une ligne biscornue.
function _idsDossierPris_(rows) {
  const pris = {};
  for (let i = 1; i < rows.length; i++) pris[String(((rows[i] || [])[0]) || '')] = 1;
  return pris;
}

function creerDossiersFromVente_(ss, sale) {
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh) return;
  // Verrou réentrant : évite les IDs dupliqués en cas de ventes simultanées sans
  // relâcher celui que handleAddSale tient déjà.
  return _lockedCall_(function() {
    const now    = new Date();
    const rows   = sh.getDataRange().getValues();
    const pris   = _idsDossierPris_(rows);
    let nextId   = _maxIdSeqDossier_(rows) + 1;
    // Rend le prochain numéro libre — jamais un déjà pris, même si le maximum
    // s'est trouvé faussé par une ligne héritée.
    const numLibre = function() {
      while (pris['D' + String(nextId).padStart(4,'0')]) nextId++;
      const n = nextId++;
      pris['D' + String(n).padStart(4,'0')] = 1;
      return n;
    };

    // Batch write : tous les dossiers en une seule requête
    const clientLabel = sale.clientName || sale.clientContact || sale.caissier || 'Client';
    const batchRows = sale.items.map(item => {
      const n = numLibre();
      const dossId = 'D' + String(n).padStart(4,'0');
      const row = [dossId, 'POS-'+sale.id+'-'+n, clientLabel,
        item.name, item.qty, 'CREE', 0, now, sale.deliveryDate||'', 'Normale', 'Vente #'+sale.id, ''];
      return row;
    });
    if (batchRows.length > 0) {
      const lastRow = sh.getLastRow();
      sh.getRange(lastRow + 1, 1, batchRows.length, 12).setValues(batchRows);
    }
  }, 6000);
}

// ── Dossier de production manuel (sans vente) ──────────────
function handleCreerDossierManuel(data) {
  const d = data.dossier;
  if (!d || !d.produit) return { ok:false, error:'Champ produit requis' };
  if (!d.quantite || Number(d.quantite) <= 0) return { ok:false, error:'Quantité invalide' };

  const ss  = getSS();
  const sh  = ensureSheet(ss, SHEET_DOSSIERS, DOSSIER_HEADERS);

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(6000);
    const rows   = sh.getDataRange().getValues();
    const pris   = _idsDossierPris_(rows);
    let num      = _maxIdSeqDossier_(rows) + 1;
    while (pris['D' + String(num).padStart(4,'0')]) num++;
    const dossId  = 'D' + String(num).padStart(4,'0');
    const numDoss = 'MAN-' + String(num).padStart(4,'0');
    const now     = new Date();
    const livDate = d.dateLivraison ? new Date(d.dateLivraison) : '';

    sh.appendRow([
      dossId,
      numDoss,
      d.client   || 'Interne',
      d.produit,
      Number(d.quantite),
      'CREE',
      0,
      now,
      livDate,
      d.priorite || 'Normale',
      'Manuel',
      d.notes    || ''
    ]);

    let stockInfo = { deduit: false };
    if (d.deduireStock && d.produit) {
      try {
        const newStock = updateStock_(ss, d.produit, -Number(d.quantite));
        if (newStock !== undefined) {
          logStock_(ss, d.produit, 'Sortie production', -Number(d.quantite),
            'Dossier manuel ' + numDoss, d.createdBy || 'admin');
          stockInfo = { deduit: true, newStock };
        }
      } catch(e) {
        stockInfo = { deduit: false, raison: e.message };
      }
    }

    _logAction_('DOSSIER_MANUEL', d.createdBy || 'admin',
      numDoss + ' — ' + d.produit + ' × ' + d.quantite);
    CacheService.getScriptCache().remove('dashboard_v1');

    return { ok:true, dossId, numDoss, stockInfo };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

function handleGetSales(data) {
  const sh      = getSS().getSheetByName(SHEET_SALES);
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:true, sales:[] };

  const PAGE   = Number(data.limit) || 200;
  // Lire les N*3 dernières lignes (3x pour grouper les articles par ID de vente)
  const start  = Math.max(2, lastRow - PAGE * 3 + 1);
  const nRows  = lastRow - start + 1;
  // 18 colonnes quand elles existent (Client/Contact/Remise/Accompte ont été
  // ajoutées après coup) ; on se limite au dernier en-tête réellement posé pour
  // ne pas sortir de la grille sur une feuille ancienne.
  const nCols  = Math.max(12, Math.min(18, sh.getLastColumn()));
  const rows   = sh.getRange(start, 1, nRows, nCols).getValues();

  const map   = {};
  const order = [];
  for (let i = 0; i < rows.length; i++) {
    const r  = rows[i];
    const id = String(r[0]);
    if (!id) continue;
    if (!map[id]) {
      // method = clé interne (cash|mobile|cheque|virement), pas le libellé de la
      // colonne Paiement : c'est ce que le front attend pour ventiler les totaux.
      // _cellTxt_ : Sheets reconvertit « 13/10/2026 » et « 14:35:02 » en vraies
      // dates → relus tels quels on renverrait « Mon Oct 13 2026… » et une heure
      // datée de 1899. Le front en a besoin en texte pour recomposer l'horodatage
      // (numéro de facture dérivé de la date → réimpression à l'identique).
      const total    = Number(r[7]) || 0;
      const remise   = nCols >= 17 ? (Number(r[16]) || 0) : 0;
      const accompte = nCols >= 18 ? (Number(r[17]) || 0) : 0;
      map[id] = { id, date:_cellTxt_(r[1], 'dd/MM/yyyy'), time:_cellTxt_(r[2], 'HH:mm:ss'),
                  total,
                  method:_payKeyFromLabel_(r[8]),
                  provider: String(r[9] || ''), ref: String(r[10] || ''),
                  caissier:r[11],
                  // Colonnes 15-18 : absentes des ventes antérieures à leur ajout
                  // → la réimpression sort alors sans client/remise/acompte.
                  clientName:    nCols >= 15 ? String(r[14] || '') : '',
                  clientContact: nCols >= 16 ? String(r[15] || '') : '',
                  remise, accompte,
                  subtotal: total + remise,
                  // Pas de `due` déduit ici : une vente issue d'une commande
                  // finalisée est soldée tout en gardant son acompte, donc
                  // total - accompte gonflerait les créances à tort.
                  items:[] };
      order.push(id);
    }
    map[id].items.push({ name:r[3], qty:Number(r[4]), price:Number(r[5]) });
  }

  let sales = order.map(id => map[id]).reverse();

  // Filtre optionnel par date de début
  if (data.dateDebut) {
    const debut = new Date(data.dateDebut);
    sales = sales.filter(s => {
      const parts = String(s.date).split('/');
      if (parts.length === 3) {
        const d = new Date(parts[2] + '-' + parts[1] + '-' + parts[0]);
        return d >= debut;
      }
      return true;
    });
  }

  return { ok:true, sales: sales.slice(0, PAGE) };
}

// ============================================================
// ENCAISSEMENTS — journal centralisé (fiche d'encaissement / arrêt de caisse)
// ============================================================
// ── C. PAYER N'EST PAS REMETTRE LES FONDS ──────────────────
// Le journal disait QUI a encaissé et COMMENT, jamais si l'argent était
// effectivement arrivé à la comptabilité. Deux faits distincts se confondaient
// donc dans une seule ligne : « le client a payé » et « la boutique a l'argent ».
// Entre les deux, l'espèce est dans la poche d'un caissier ou d'un coursier,
// et c'est précisément là qu'elle se perd.
//
// Quatre colonnes séparent désormais les deux :
//   Remise_Statut  EN_CAISSE (par défaut) | REMIS | ECART
//   Remise_Le / Remise_Par / Remise_Ref  — quand, par qui, contre quelle pièce
// Un encaissement naît toujours EN_CAISSE : la remise est un geste à part,
// porté par l'action `remettreFonds`, et jamais un effet de bord de la vente.
const ENC_COL_UID_      = 16;
const ENC_COL_REMISE_   = 17;  // Remise_Statut
const ENC_REMISE_COLS_  = ['UID','Remise_Statut','Remise_Le','Remise_Par','Remise_Ref'];
const ENC_REMISE_ETATS_ = ['EN_CAISSE','REMIS','ECART'];

function _ensureEncCols_(sh) { return _ensureTailCols_(sh, ENC_COL_UID_, ENC_REMISE_COLS_); }

function handleAddEncaissement(data) {
  // L'UID du geste à défaut la clé composite historique (ID + caissier) : les ID
  // d'encaissement sont des compteurs LOCAUX à chaque poste, donc répétés d'un
  // caissier à l'autre — l'ID seul ne désigne pas une écriture.
  const e   = (data && data.encaissement) || {};
  const uid = (data && data.uid) || e.uid ||
              ('enc|' + String(e.caissier || '') + '|' + String(e.id || ''));
  return _opIdem_('encaissement', uid, function() { return _addEncaissement_(data, uid); });
}

function _addEncaissement_(data, uid) {
  const e = data.encaissement;
  if (!e || !(Number(e.montant) > 0)) return { ok:false, error:'Encaissement invalide' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_ENCAISSEMENTS) ||
    ensureSheet(ss, SHEET_ENCAISSEMENTS, ['ID','Date','Heure','Caissier','Caissier_Label','Source','Ref','Ref_Label','Client','Montant','Mode','Fournisseur','Reference','Type','Reste_Apres']);
  _ensureEncCols_(sh);

  // Déduplication durable : l'UID du geste d'abord (il traverse le vidage du
  // cache), puis la clé composite ID + caissier pour les clients pas encore
  // à jour. Le tout SOUS VERROU (cf. _opIdem_) : sans lui, deux appels
  // simultanés passaient tous les deux ce contrôle et écrivaient deux lignes.
  if (_findRow_(sh, ENC_COL_UID_, uid))                        return { ok:true, id:e.id, dedup:true };
  if (_findRow2_(sh, 1, e.id, 4, e.caissier || ''))            return { ok:true, id:e.id, dedup:true };

  const d     = new Date(e.date);
  const tz    = Session.getScriptTimeZone();
  const dateS = isNaN(d.getTime()) ? String(e.date || '') : Utilities.formatDate(d, tz, 'dd/MM/yyyy');
  const timeS = isNaN(d.getTime()) ? '' : Utilities.formatDate(d, tz, 'HH:mm:ss');
  const modeS = _payLabel_(e.method);

  // B : `Reste_Apres` n'est plus ce que l'interface annonce — c'est le solde
  // recalculé après ce versement, pour que la ligne du journal et la commande
  // ne puissent pas raconter deux histoires.
  const srcKey  = String(e.source || '');
  const refKey  = String(e.refId || '');
  let resteApres = Number(e.resteApres) || 0;

  sh.appendRow([
    e.id, dateS, timeS, e.caissier || '', e.caissierLabel || '', srcKey,
    refKey, e.refLabel || '', e.client || '', Number(e.montant) || 0,
    modeS, e.provider || '', e.ref || '', e.type || '', resteApres,
    uid,
    'EN_CAISSE', '', '', ''   // C : encaissé ≠ remis. La remise est un geste à part.
  ]);

  // Le solde de la commande concernée suit immédiatement : c'est le même fait
  // vu des deux côtés, il ne doit pas exister de fenêtre où ils divergent.
  if (srcKey === 'commande' && refKey) {
    const solde = _majResteCommande_(ss, refKey, 0, null);
    if (solde) {
      resteApres = solde.reste;
      sh.getRange(sh.getLastRow(), 15).setValue(resteApres);
    }
  }

  _logAction_('ENCAISSEMENT', e.caissier || 'caissier', 'ID:' + e.id + ' ' + (Number(e.montant)||0) + ' ' + (e.type || ''));
  return { ok:true, id:e.id, resteApres: resteApres };
}

// Remise des fonds à la comptabilité : le geste qui fait passer l'argent de
// « encaissé par un caissier » à « détenu par la boutique ». Il porte sur une
// LISTE d'encaissements (une remise = l'enveloppe d'une fin de poste), et
// chaque ligne garde qui a remis, quand, et contre quelle pièce.
// Un écart constaté se dit avec son propre statut : ECART est une information
// comptable, pas un échec à masquer.
function handleRemettreFonds(data) {
  return _opIdem_('remise', data && data.uid, function() { return _remettreFonds_(data); });
}

function _remettreFonds_(data) {
  const ids    = Array.isArray(data && data.ids) ? data.ids : [];
  const statut = String((data && data.statut) || 'REMIS').toUpperCase();
  const par    = String((data && data.par) || '').trim();
  if (!ids.length) return { ok:false, error:'Aucun encaissement à remettre' };
  if (ENC_REMISE_ETATS_.indexOf(statut) < 0) return { ok:false, error:'Statut de remise inconnu : ' + statut };
  if (!par) return { ok:false, error:'Remise refusée : responsable non transmis' };
  if (statut === 'ECART' && !String(data.note || '').trim()) {
    return { ok:false, error:'Un écart doit être motivé' };
  }

  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_ENCAISSEMENTS);
  if (!sh) return { ok:false, error:'Feuille Encaissements introuvable' };
  _ensureEncCols_(sh);

  const last = sh.getLastRow();
  if (last < 2) return { ok:false, error:'Journal des encaissements vide' };

  const quand = new Date();
  const tz    = Session.getScriptTimeZone();
  const quandS = Utilities.formatDate(quand, tz, 'dd/MM/yyyy HH:mm');
  const ref    = String((data && data.ref) || '').trim() ||
                 (String(data.note || '').trim() ? String(data.note).trim() : '');

  // Les ID d'encaissement sont des compteurs locaux : on identifie chaque ligne
  // par son UID si on l'a, sinon par le couple ID + caissier.
  const rows = sh.getRange(2, 1, last - 1, Math.max(ENC_COL_UID_, sh.getLastColumn())).getValues();
  // Deux façons de désigner une ligne, et on accepte les deux : l'UID du geste,
  // ou le couple ID + caissier. Le client n'a pas forcément l'UID (ligne écrite
  // avant qu'ils existent) et le serveur ne l'a pas forcément non plus. Exiger
  // un accord sur la MÊME clé ferait rater des lignes pourtant identifiées.
  const parUid = {}, parCompo = {};
  ids.forEach(function(x) {
    if (x && typeof x === 'object') {
      if (x.uid) parUid[String(x.uid)] = true;
      if (x.id != null) parCompo[String(x.id) + '|' + String(x.caissier || '')] = true;
    } else if (x != null && String(x)) {
      parUid[String(x)] = true;                 // forme courte : UID seul
      parCompo[String(x) + '|'] = true;
    }
  });

  let n = 0, montant = 0;
  for (let i = 0; i < rows.length; i++) {
    const r   = rows[i];
    const uid = String(r[ENC_COL_UID_ - 1] || '');
    const compo = String(r[0]) + '|' + String(r[3] || '');
    if (!(uid && parUid[uid]) && !parCompo[compo]) continue;
    sh.getRange(i + 2, ENC_COL_REMISE_, 1, 4).setValues([[statut, quandS, par, ref]]);
    n++; montant += Number(r[9]) || 0;
  }
  if (!n) return { ok:false, error:'Aucun encaissement correspondant trouvé' };

  _logAction_(statut === 'ECART' ? 'FONDS_ECART' : 'FONDS_REMIS', par,
    n + ' encaissement(s) — ' + montant + ' Ar' + (ref ? ' — réf. ' + ref : ''));
  return { ok:true, remis:n, montant:montant, statut:statut, le:quandS, par:par };
}

function handleGetEncaissements(data) {
  const sh = getSS().getSheetByName(SHEET_ENCAISSEMENTS);
  if (!sh) return { ok:true, encaissements:[] };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:true, encaissements:[] };
  const PAGE  = Number(data && data.limit) || 2000;
  const start = Math.max(2, last - PAGE + 1);
  // 20 colonnes depuis l'ajout de l'UID et du suivi de remise — les feuilles
  // plus anciennes en ont 15, on ne lit donc que ce qui existe.
  const nCols = Math.max(15, Math.min(20, sh.getLastColumn()));
  const rows  = sh.getRange(start, 1, last - start + 1, nCols).getValues();
  let list = rows.map(r => ({
    id: r[0], date: r[1], time: r[2], caissier: r[3], caissierLabel: r[4],
    source: r[5], refId: r[6], refLabel: r[7], client: r[8],
    montant: Number(r[9]) || 0, method: _payKeyFromLabel_(r[10]), provider: r[11], ref: r[12],
    type: r[13], resteApres: Number(r[14]) || 0,
    uid: r[15] || '',
    // C : l'argent est-il arrivé à la comptabilité ? Une ligne écrite avant ces
    // colonnes n'a pas de statut — on ne la déclare donc pas remise, on la
    // laisse EN_CAISSE : le doute profite au contrôle, pas au confort.
    remiseStatut: String(r[16] || 'EN_CAISSE'),
    remiseLe: r[17] || '', remisePar: r[18] || '', remiseRef: r[19] || ''
  })).filter(x => String(x.id) !== '');
  if (data && data.caissier) list = list.filter(x => String(x.caissier) === String(data.caissier));
  return { ok:true, encaissements:list };
}

// ── DÉPENSES / ACHATS (sorties d'argent) ───────────────────
// Une ligne = une dépense. UPSERT par ID (la fiche est modifiable après coup).
// Deux champs distincts, souvent confondus :
//   • Mode      = COMMENT on a payé (Espèces / Mobile Money / Chèque / Virement)
//   • Operateur = avec QUEL opérateur ou banque (MVola, Airtel Money, BNI…)
//   • Source    = D'OÙ sort l'argent (« MVola perso », « Caisse boutique »…) —
//     texte LIBRE : chaque boutique a ses propres pots, aucune liste fermée ne
//     tiendrait. C'est ce champ qui permet de dire combien est sorti de quoi.
function handleSaveDepense(data) {
  const d = data.depense;
  if (!d || !d.id) return { ok:false, error:'Dépense invalide' };
  if (!(Number(d.montant) > 0)) return { ok:false, error:'Montant invalide' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_DEPENSES) || ensureSheet(ss, SHEET_DEPENSES, DEPENSE_HEADERS_);

  const dt    = new Date(d.date);
  const tz    = Session.getScriptTimeZone();
  const dateS = isNaN(dt.getTime()) ? String(d.date || '') : Utilities.formatDate(dt, tz, 'dd/MM/yyyy');
  const timeS = isNaN(dt.getTime()) ? String(d.heure || '') : Utilities.formatDate(dt, tz, 'HH:mm:ss');
  let imgJson = '[]';
  try { imgJson = JSON.stringify(Array.isArray(d.images) ? d.images : []); } catch (_) {}

  const row = [
    String(d.id), dateS, timeS,
    String(d.libelle || ''), String(d.categorie || ''), String(d.beneficiaire || ''),
    Number(d.montant) || 0, _payLabel_(d.mode), String(d.operateur || ''),
    String(d.source || ''), String(d.reference || ''), String(d.dossierRef || ''),
    String(d.notes || ''), String(d.enregistrePar || ''),
    String(d.timestamp || new Date().toISOString()), imgJson
  ];

  const last = sh.getLastRow();
  if (last > 1) {
    const ids = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(d.id)) {
        sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
        _logAction_('DEPENSE_MAJ', d.enregistrePar || 'utilisateur', 'ID:' + d.id + ' ' + (Number(d.montant)||0));
        return { ok:true, id:d.id, updated:true };
      }
    }
  }
  sh.appendRow(row);
  _logAction_('DEPENSE', d.enregistrePar || 'utilisateur',
    'ID:' + d.id + ' ' + (Number(d.montant)||0) + ' ' + String(d.libelle||'') + ' (' + String(d.source||'') + ')');
  return { ok:true, id:d.id };
}

function handleGetDepenses(data) {
  const sh = getSS().getSheetByName(SHEET_DEPENSES);
  if (!sh) return { ok:true, depenses:[] };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:true, depenses:[] };
  const PAGE  = Number(data && data.limit) || 3000;
  const start = Math.max(2, last - PAGE + 1);
  const width = Math.min(DEPENSE_HEADERS_.length, sh.getLastColumn());
  const rows  = sh.getRange(start, 1, last - start + 1, width).getValues();
  const list  = rows.map(r => {
    let images = [];
    if (r[15]) { try { const p = JSON.parse(r[15]); if (Array.isArray(p)) images = p; } catch (_) {} }
    return {
      id: String(r[0]), date: String(r[1]), heure: String(r[2]),
      libelle: String(r[3]), categorie: String(r[4]), beneficiaire: String(r[5]),
      montant: Number(r[6]) || 0, mode: _payKeyFromLabel_(r[7]), operateur: String(r[8]),
      source: String(r[9]), reference: String(r[10]), dossierRef: String(r[11]),
      notes: String(r[12]), enregistrePar: String(r[13]), timestamp: String(r[14]), images
    };
  }).filter(x => x.id);
  return { ok:true, depenses:list };
}

function handleDeleteDepense(data) {
  const id = String((data && data.id) || '');
  if (!id) return { ok:false, error:'ID manquant' };
  const sh = getSS().getSheetByName(SHEET_DEPENSES);
  if (!sh) return { ok:false, error:'Feuille Depenses introuvable' };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:false, error:'Dépense introuvable' };
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === id) {
      sh.deleteRow(i + 2);
      _logAction_('DEPENSE_SUPPR', (data && data.user) || 'utilisateur', 'ID:' + id);
      return { ok:true, id:id };
    }
  }
  return { ok:false, error:'Dépense introuvable' };
}

// ── Courses libres du coursier ─────────────────────────────
// Le coursier ne fait pas que livrer des commandes : passage à la banque, dépôt
// d'un dossier, achat de fournitures. Ces courses n'existent nulle part ailleurs
// dans le POS — elles sont saisies à la main sur la fiche coursier et écrites ici
// au moment de l'impression, pour que le comptable les retrouve.
// UPSERT par ID : réimprimer la même course (bourrage papier) ne crée pas de doublon.
function handleSaveCourseLibre(data) {
  const c = data.course;
  if (!c || !c.id) return { ok:false, error:'Course libre invalide' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_COURSES_LIBRES) || ensureSheet(ss, SHEET_COURSES_LIBRES, COURSE_LIBRE_HEADERS_);

  const dt    = new Date(c.date);
  const tz    = Session.getScriptTimeZone();
  const dateS = isNaN(dt.getTime()) ? String(c.date || '') : Utilities.formatDate(dt, tz, 'dd/MM/yyyy');
  const now   = new Date();

  const row = [
    String(c.id), dateS, String(c.heure || Utilities.formatDate(now, tz, 'HH:mm:ss')),
    String(c.coursier || ''), String(c.libelle || ''), String(c.destination || ''),
    String(c.demandeur || ''), String(c.motif || ''), String(c.detail || ''),
    Number(c.montant) || 0, String(c.fiche || ''), String(c.imprimePar || ''),
    String(c.timestamp || now.toISOString())
  ];

  const last = sh.getLastRow();
  if (last > 1) {
    const ids = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(c.id)) {
        sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
        return { ok:true, id:c.id, updated:true };
      }
    }
  }
  sh.appendRow(row);
  _logAction_('COURSE_LIBRE', c.imprimePar || 'utilisateur',
    'ID:' + c.id + ' ' + String(c.libelle || '') + ' ' + (Number(c.montant) || 0) +
    ' (' + String(c.fiche || '') + ')');
  return { ok:true, id:c.id };
}

// Sheets reconvertit « 08/10/2026 » et « 12:15:07 » en vraies dates : relus tels
// quels on renverrait « Thu Oct 08 2026… » et une heure datée de 1899. On reformate
// donc toute cellule Date avant de la rendre.
function _cellTxt_(v, pattern) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), pattern);
  return String(v == null ? '' : v);
}

function handleGetCoursesLibres(data) {
  const sh = getSS().getSheetByName(SHEET_COURSES_LIBRES);
  if (!sh) return { ok:true, coursesLibres:[] };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:true, coursesLibres:[] };
  const PAGE  = Number(data && data.limit) || 3000;
  const start = Math.max(2, last - PAGE + 1);
  const width = Math.min(COURSE_LIBRE_HEADERS_.length, sh.getLastColumn());
  const list  = sh.getRange(start, 1, last - start + 1, width).getValues().map(r => ({
    id: String(r[0]), date: _cellTxt_(r[1], 'dd/MM/yyyy'), heure: _cellTxt_(r[2], 'HH:mm:ss'), coursier: String(r[3]),
    libelle: String(r[4]), destination: String(r[5]), demandeur: String(r[6]),
    motif: String(r[7]), detail: String(r[8]), montant: Number(r[9]) || 0,
    fiche: String(r[10]), imprimePar: String(r[11]), timestamp: String(r[12])
  })).filter(x => x.id);
  return { ok:true, coursesLibres:list };
}

function handleDeleteCourseLibre(data) {
  const id = String((data && data.id) || '');
  if (!id) return { ok:false, error:'ID manquant' };
  const sh = getSS().getSheetByName(SHEET_COURSES_LIBRES);
  if (!sh) return { ok:false, error:'Feuille CoursesLibres introuvable' };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:false, error:'Course libre introuvable' };
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === id) {
      sh.deleteRow(i + 2);
      _logAction_('COURSE_LIBRE_SUPPR', (data && data.user) || 'utilisateur', 'ID:' + id);
      return { ok:true, id:id };
    }
  }
  return { ok:false, error:'Course libre introuvable' };
}

// ── État terrain des livraisons ────────────────────────────
// UPSERT par Cle (Kind:ID) : une course n'a qu'une ligne, réécrite à chaque
// changement d'état. Statut vide = le départ est annulé → la ligne disparaît,
// la course redevient une livraison en attente comme les autres.
// ── D. UNE COURSE PHYSIQUE A UN COURSIER NOMMÉ ─────────────
// `Coursier` était un champ libre et facultatif : une course pouvait partir en
// ville sans que personne n'en réponde, et la fiche « Sans coursier » du
// tableau des trajets le montrait déjà. Pire : rien n'enregistrait l'argent
// confié. Un coursier part avec une commande dont il reste 400 000 Ar à
// percevoir ; la seule trace de ce qu'il rapporte est sa parole.
//
// Désormais, pour une livraison physique (mode livraison, statut EN_LIVRAISON) :
//   • le coursier est OBLIGATOIRE — pas de départ anonyme ;
//   • le solde à récupérer est inscrit au départ, calculé par le SERVEUR
//     (même règle que B : il découle du total et des encaissements) ;
//   • à l'arrivée (LIVREE), le montant rapporté PEUT être déclaré, et la remise
//     de ces fonds est alors suivie comme celle de la caisse (cf. C) — mais le
//     pointage de la livraison ne l'attend pas (cf. D.3) : constater la remise
//     au client et déclarer de l'argent sont deux gestes séparés.
// Les retraits en boutique (`kind` sans livraison physique) ne sont pas
// concernés : il n'y a ni coursier ni transport.
const LIV_COL_SOLDE_   = 13;  // Solde_A_Recuperer … Fonds_Remis_Par
const LIV_SUIVI_COLS_  = ['Solde_A_Recuperer','Montant_Recupere','Fonds_Remis','Fonds_Remis_Le','Fonds_Remis_Par'];

function handleSaveLivraisonEtat(data) {
  return _opIdem_('livetat', data && data.uid, function() { return _saveLivraisonEtat_(data); });
}

function _saveLivraisonEtat_(data) {
  const e = data.etat;
  if (!e || !e.kind || !e.id) return { ok:false, error:'État de livraison invalide' };
  const ss  = getSS();
  const sh  = ss.getSheetByName(SHEET_LIVRAISONS) || ensureSheet(ss, SHEET_LIVRAISONS, LIVRAISON_HEADERS_);
  _ensureTailCols_(sh, LIV_COL_SOLDE_, LIV_SUIVI_COLS_);
  const cle    = String(e.kind) + ':' + String(e.id);
  const now    = new Date();
  const statut = String(e.statut || '');
  // Une course « physique » = celle qui sort du magasin. L'interface le dit
  // (`mode`), et à défaut on le déduit : seul un départ en livraison crée
  // l'état EN_LIVRAISON, un retrait comptoir passe directement à LIVREE.
  const physique = String(e.mode || '') === 'livraison' || statut === 'EN_LIVRAISON';

  const last = sh.getLastRow();
  let ligne = 0;
  if (last > 1) {
    const cles = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < cles.length; i++) {
      if (String(cles[i][0]) === cle) { ligne = i + 2; break; }
    }
  }
  const prec = ligne
    ? sh.getRange(ligne, 1, 1, Math.max(LIV_COL_SOLDE_ + 4, sh.getLastColumn())).getValues()[0]
    : [];

  if (!statut) {                           // départ annulé : on retire la ligne
    if (ligne) sh.deleteRow(ligne);
    _journalLivraison_(ss, e, 'DEPART_ANNULE');
    _logAction_('LIVRAISON_ANNUL_DEPART', e.par || 'utilisateur', cle);
    return { ok:true, cle:cle, supprime:true };
  }

  // D.1 — le coursier est nommé, ou la course ne part pas.
  const coursier = String(e.coursier || (prec[6] || '')).trim();
  if (statut === 'EN_LIVRAISON' && !coursier) {
    return { ok:false, error:'Départ refusé : le coursier responsable de la course doit être nommé',
             champManquant:'coursier' };
  }

  // D.2 — le solde à récupérer est calculé par le serveur, au départ.
  // Le solde est aussi inscrit AU POINTAGE DE LIVRAISON, et pas seulement au
  // départ : une remise au comptoir (retrait) n'a jamais de départ, sa ligne
  // naissait donc avec un solde à 0 alors que la commande restait due — c'est
  // ce qu'on a vu sur CMD-1045 (320 000 Ar dus, colonne solde à 0). « Livré »
  // n'encaisse rien, mais la somme due est inscrite sur la course : elle se
  // rappelle ensuite toute seule (bande de rappel et file « À encaisser »).
  let solde = Number(prec[LIV_COL_SOLDE_ - 1]) || 0;
  if ((statut === 'EN_LIVRAISON' || statut === 'LIVREE') && String(e.kind) === 'commande') {
    const shc = ss.getSheetByName(SHEET_COMMANDES);
    const rc  = shc ? _findRow_(shc, 1, String(e.id)) : 0;
    if (rc) {
      solde = _resteCommande_(ss, String(e.id),
        shc.getRange(rc, 13).getValue(), shc.getRange(rc, 14).getValue(), null).reste;
    }
  }

  // D.3 — POINTER « LIVRÉ » N'EST PAS ENCAISSER.
  // Cette écriture exigeait le montant récupéré dès qu'un solde restait dû, et
  // refusait la livraison sans lui. Deux gestes de métier distincts se trouvaient
  // soudés : constater que le client a reçu sa commande, et déclarer de l'argent.
  // Conséquence vécue le 18/12/2026 : côté app, la question du montant passait par
  // un window.prompt() ; annulé — ou bloqué par le navigateur, qui renvoie null dès
  // qu'il a coupé les boîtes de dialogue — la ligne était sautée SANS un mot. Deux
  // commandes (Bao Vola, Sabira Ramdjee) sont restées non livrées alors que
  // l'utilisateur les croyait pointées, pendant que les retraits, eux, passaient.
  // Désormais : le pointage de livraison n'exige plus rien. Le solde reste inscrit
  // sur la course (Solde_A_Recuperer, posé au départ) et la commande reste une
  // créance visible dans le cockpit. L'argent n'entre que par la caisse — le seul
  // endroit qui crée une vente. `montantRecupere` reste accepté s'il est transmis
  // (déclaration de ce que le coursier rapporte), mais n'est plus une condition.
  let recupere = Number(prec[LIV_COL_SOLDE_] ) || 0;
  if (statut === 'LIVREE' && physique) {
    if (e.montantRecupere != null) {
      recupere = Math.max(0, Number(e.montantRecupere) || 0);
      if (recupere > solde + CLOTURE_TOL_) {
        return { ok:false, error:'Montant récupéré (' + recupere + ' Ar) supérieur au solde dû (' + solde + ' Ar)' };
      }
    }
  }

  // Remise des fonds rapportés — même séparation que pour la caisse (cf. C) :
  // le coursier a encaissé n'est pas le coursier a rendu l'argent.
  let fondsRemis = String(prec[LIV_COL_SOLDE_ + 1] || '');
  let remisLe    = String(prec[LIV_COL_SOLDE_ + 2] || '');
  let remisPar   = String(prec[LIV_COL_SOLDE_ + 3] || '');
  if (e.fondsRemis) {
    fondsRemis = 'OUI';
    remisLe    = Utilities.formatDate(now, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
    remisPar   = String(e.fondsRemisPar || e.par || '').trim();
    if (!remisPar) return { ok:false, error:'Remise des fonds : responsable non transmis' };
  } else if (recupere > 0 && !fondsRemis) {
    fondsRemis = 'EN_ATTENTE';   // l'argent est chez le coursier : c'est un fait à suivre
  }

  const row = [
    cle, String(e.kind), String(e.id), String(e.ref || ''), String(e.client || ''),
    statut, coursier, String(e.depart || ''),
    String(e.retour || ''), String(e.note || ''), String(e.par || ''),
    String(e.timestamp || now.toISOString()),
    solde, recupere, fondsRemis, remisLe, remisPar
  ];
  if (ligne) sh.getRange(ligne, 1, 1, row.length).setValues([row]);
  else       sh.appendRow(row);

  // D + B + C — L'ARGENT RAPPORTÉ EST UN ENCAISSEMENT
  // Déclarer « le coursier a récupéré 400 000 Ar » et s'arrêter là laissait le
  // pire des états : le client a payé, la boutique réclame encore, et la somme
  // n'apparaît dans aucun journal de caisse. Le versement entre donc dans le
  // journal des encaissements — ce qui solde la commande (cf. B) — mais
  // EN_CAISSE, pas remis (cf. C) : l'argent est chez le coursier, et la
  // remise à la comptabilité reste un geste à faire.
  // uid déterministe (clé de la course) : un rejeu ne crée pas un 2e versement.
  const precRecup = Number(prec[LIV_COL_SOLDE_]) || 0;
  if (String(e.kind) === 'commande' && recupere > 0 && precRecup === 0) {
    _addEncaissement_({ encaissement: {
      id:       'LIV-' + cle,
      date:     (e.timestamp || now.toISOString()),
      caissier: coursier || String(e.par || ''),
      caissierLabel: coursier ? ('Coursier ' + coursier) : String(e.par || ''),
      source:   'commande',
      refId:    String(e.id),
      refLabel: String(e.ref || ''),
      client:   String(e.client || ''),
      montant:  recupere,
      method:   'cash',          // un coursier rapporte des espèces
      type:     (recupere + CLOTURE_TOL_ >= solde) ? 'solde' : 'paiement',
      resteApres: Math.max(0, solde - recupere)
    } }, 'livenc|' + cle);
  }

  _journalLivraison_(ss, e, statut);
  _logAction_('LIVRAISON_' + statut, e.par || 'utilisateur',
    cle + ' ' + String(e.client || '') + (coursier ? ' — ' + coursier : '') +
    (solde > 0 ? ' — à récupérer ' + solde + ' Ar' : '') +
    (statut === 'LIVREE' && recupere > 0 ? ' — récupéré ' + recupere + ' Ar' : ''));
  return { ok:true, cle:cle, soldeARecuperer:solde, montantRecupere:recupere, fondsRemis:fondsRemis };
}

// Ajout au journal. Le rejeu d'une file hors ligne renvoie le MÊME mouvement
// (même horodatage client) : on ne le réécrit pas, sinon un réseau capricieux
// gonflerait l'historique de doublons. On ne compare que la fin de la feuille,
// un mouvement rejoué arrivant forcément peu après l'original.
function _journalLivraison_(ss, e, mouvement) {
  try {
    const sh  = ss.getSheetByName(SHEET_LIV_JOURNAL) || ensureSheet(ss, SHEET_LIV_JOURNAL, LIV_JOURNAL_HEADERS_);
    const cle = String(e.kind) + ':' + String(e.id);
    const ts  = String(e.timestamp || new Date().toISOString());
    const last = sh.getLastRow();
    if (last > 1) {
      const depuis = Math.max(2, last - 49);
      const recent = sh.getRange(depuis, 1, last - depuis + 1, 9).getValues();
      for (let i = 0; i < recent.length; i++) {
        if (String(recent[i][0]) === ts && String(recent[i][3]) === cle && String(recent[i][8]) === mouvement) return;
      }
    }
    const tz = Session.getScriptTimeZone();
    const dt = new Date(ts);
    const d  = isNaN(dt.getTime()) ? new Date() : dt;
    sh.appendRow([ts, Utilities.formatDate(d, tz, 'dd/MM/yyyy'), Utilities.formatDate(d, tz, 'HH:mm:ss'),
      cle, String(e.kind), String(e.id), String(e.ref || ''), String(e.client || ''),
      mouvement, String(e.coursier || ''), String(e.note || ''), String(e.par || '')]);
    // Garde-fou de taille, comme le journal d'accès : 20 000 mouvements suffisent
    // largement et la feuille reste manipulable.
    const n = sh.getLastRow();
    if (n > 20001) sh.deleteRows(2, n - 20001);
  } catch (err) {} // un historique manquant ne doit jamais bloquer une livraison
}

function handleGetLivraisonsJournal(data) {
  const sh = getSS().getSheetByName(SHEET_LIV_JOURNAL);
  if (!sh) return { ok:true, mouvements:[] };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:true, mouvements:[] };
  const PAGE  = Number(data && data.limit) || 2000;
  const start = Math.max(2, last - PAGE + 1);
  const width = Math.min(LIV_JOURNAL_HEADERS_.length, sh.getLastColumn());
  const list  = sh.getRange(start, 1, last - start + 1, width).getValues().map(r => ({
    ts: _cellTxt_(r[0], "yyyy-MM-dd'T'HH:mm:ss"), date: _cellTxt_(r[1], 'dd/MM/yyyy'), heure: _cellTxt_(r[2], 'HH:mm:ss'),
    cle: String(r[3]), kind: String(r[4]), id: String(r[5]), ref: String(r[6]), client: String(r[7]),
    mouvement: String(r[8]), coursier: String(r[9]), note: String(r[10]), par: String(r[11])
  })).filter(x => x.cle && x.mouvement);
  return { ok:true, mouvements:list };
}

function handleGetLivraisonsEtats(data) {
  const sh = getSS().getSheetByName(SHEET_LIVRAISONS);
  if (!sh) return { ok:true, etats:[] };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:true, etats:[] };
  // 17 colonnes depuis le suivi des fonds confiés au coursier (cf. D) ; les
  // feuilles plus anciennes en ont 12, on ne lit que ce qui existe.
  const width = Math.max(LIVRAISON_HEADERS_.length,
                         Math.min(LIV_COL_SOLDE_ + 4, sh.getLastColumn()));
  const etats = sh.getRange(2, 1, last - 1, Math.min(width, sh.getLastColumn())).getValues().map(r => ({
    cle: String(r[0]), kind: String(r[1]), id: String(r[2]), ref: String(r[3]),
    client: String(r[4]), statut: String(r[5]), coursier: String(r[6]),
    depart: _cellTxt_(r[7], "yyyy-MM-dd'T'HH:mm:ss"), retour: _cellTxt_(r[8], "yyyy-MM-dd'T'HH:mm:ss"),
    note: String(r[9]), par: String(r[10]), timestamp: _cellTxt_(r[11], "yyyy-MM-dd'T'HH:mm:ss"),
    soldeARecuperer: Number(r[LIV_COL_SOLDE_ - 1]) || 0,
    montantRecupere: Number(r[LIV_COL_SOLDE_])     || 0,
    fondsRemis: String(r[LIV_COL_SOLDE_ + 1] || ''),
    fondsRemisLe: _cellTxt_(r[LIV_COL_SOLDE_ + 2], 'dd/MM/yyyy HH:mm'),
    fondsRemisPar: String(r[LIV_COL_SOLDE_ + 3] || '')
  })).filter(x => x.cle && x.statut);
  return { ok:true, etats:etats };
}

// ── REPORT DE LIVRAISON ────────────────────────────────────
// Une livraison qui ne part pas à la date prévue n'est pas une livraison en
// retard à rattraper : c'est une livraison REPLANIFIÉE, et toute la maison doit
// voir la nouvelle date (cockpit Livraisons, cockpit Commandes, Production,
// calendrier, planning imprimé). Un seul appel écrit donc les TROIS endroits où
// la date fait foi, pour qu'aucun écran ne reste sur l'ancienne :
//   • la source commerciale — Commandes col J (client) / col W (production),
//     Réservations col 26 ;
//   • le dossier de production — Dossiers col I (DateLivraison) ;
//   • le journal des livraisons — un mouvement REPORT qui garde la trace de
//     « ancienne date → nouvelle date · motif », jamais réécrit.
// La feuille Livraisons (état terrain : parti / livré / retour) n'est PAS
// touchée : un report ne sort pas une course de la rue ni ne l'y met.
function handleReporterLivraison(data) {
  const kind = String((data && data.kind) || '');
  const id   = String((data && data.id)   || '');
  if (!kind || !id) return { ok:false, error:'Livraison invalide' };
  if (kind !== 'commande' && kind !== 'reservation') return { ok:false, error:'Type de livraison inconnu : ' + kind };
  const dateApres = String((data.dateApres || '')).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateApres)) return { ok:false, error:'Nouvelle date attendue au format AAAA-MM-JJ' };
  const prodApres = data.prodApres === undefined || data.prodApres === null ? null : String(data.prodApres).trim();
  if (prodApres && !/^\d{4}-\d{2}-\d{2}$/.test(prodApres)) return { ok:false, error:'Date de production attendue au format AAAA-MM-JJ' };

  const lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch(e) { return { ok:false, error:'Système occupé, réessayez' }; }
  try {
    const ss  = getSS();
    const cle = kind + ':' + id;
    let touche = false;

    if (kind === 'commande') {
      const sh = ss.getSheetByName(SHEET_COMMANDES);
      if (!sh) return { ok:false, error:'Feuille Commandes introuvable' };
      const rows = sh.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) !== id) continue;
        sh.getRange(i+1, 10).setValue(dateApres);                        // col J = Date_Livraison (client)
        if (prodApres !== null) sh.getRange(i+1, 23).setValue(prodApres); // col W = Date_Livraison_Prod
        touche = true;
      }
      if (!touche) return { ok:false, error:'Commande introuvable' };
    } else {
      const sh = ss.getSheetByName(SHEET_RESERVATIONS);
      if (!sh) return { ok:false, error:'Feuille Réservations introuvable' };
      const need = 26 - sh.getMaxColumns();   // feuilles antérieures aux colonnes livraison
      if (need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), need);
      const rows = sh.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) !== id) continue;
        sh.getRange(i+1, 26).setValue(dateApres); // col 26 = Date livraison
        touche = true;
      }
      if (!touche) return { ok:false, error:'Réservation introuvable' };
    }

    // Dossier de production lié : c'est CETTE date que lisent la vue Production
    // et le tableau de bord. Un dossier absent n'est pas une erreur (vente sans
    // production), on continue.
    const dossierId = String((data.dossierId || '')).trim();
    if (dossierId) {
      const shD = ss.getSheetByName(SHEET_DOSSIERS);
      if (shD) {
        const rowsD = shD.getDataRange().getValues();
        for (let i = 1; i < rowsD.length; i++) {
          if (String(rowsD[i][0]) !== dossierId) continue;
          shD.getRange(i+1, 9).setValue(dateApres);  // col I = DateLivraison
          break;
        }
      }
    }

    // Trace : « 12/11/2025 → 20/11/2025 · Client absent ». Le motif est repris tel
    // quel pour que la raison des reports à répétition se lise d'un coup d'œil.
    const note = [
      _jourFr_(data.dateAvant) + ' → ' + _jourFr_(dateApres),
      String(data.motif || '').trim()
    ].filter(function(x){ return x; }).join(' · ');
    _journalLivraison_(ss, {
      kind: kind, id: id, ref: data.ref || '', client: data.client || '',
      coursier: '', note: note, par: data.par || '',
      timestamp: data.timestamp || new Date().toISOString()
    }, 'REPORT');

    CacheService.getScriptCache().remove('dashboard_v1');
    _logAction_('LIVRAISON_REPORT', data.par || 'utilisateur', cle + ' ' + String(data.client || '') + ' — ' + note);
    return { ok:true, cle:cle, dateApres:dateApres, prodApres:prodApres };
  } finally {
    lock.releaseLock();
  }
}

// 'yyyy-MM-dd' → 'dd/MM/yyyy' pour les libellés du journal (vide si absent).
function _jourFr_(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? (m[3] + '/' + m[2] + '/' + m[1]) : (String(iso || '') || 'sans date');
}

// ── Suivi BAT (épreuves) ─────────────────────────
// UPSERT par ID : un même BAT est mis à jour au fil de son cycle
// (à envoyer → envoyé client → validé / retour). 22 colonnes = BAT_HEADERS_.
//
// FUSION, et non écrasement : deux postes vivent sur le MÊME round. La PAO le crée,
// monte ses fichiers sur Drive (reprise jusqu'à plusieurs minutes plus tard) et pointe
// le retour physique ; le commercial marque « envoyé au client », « validé » ou saisit
// les retours. Chaque poste envoyait TOUTE sa copie locale, parfois périmée : la reprise
// d'upload de la PAO réécrivait alors « à envoyer » sur un BAT que le commercial venait
// de marquer envoyé ou validé — la mise à jour du commercial disparaissait sans trace.
// Trois règles : un champ vide n'efface jamais une valeur déjà posée, le statut ne
// RECULE pas dans le cycle, les fichiers des deux copies sont réunis. La ligne fusionnée
// est renvoyée pour que le poste appelant adopte tout de suite l'état réel.
var BAT_STATUS_RANK_ = { '':0, a_envoyer:1, envoye_client:2, retour:3, valide:3 };

function _batTxt_(v) { return (v === undefined || v === null) ? '' : String(v); }
// Un champ vide ne chasse pas une valeur déjà enregistrée par un autre poste.
function _batKeep_(incoming, existing) {
  const v = _batTxt_(incoming);
  return v !== '' ? v : _batTxt_(existing);
}
// Union dédupliquée des fichiers d'épreuve (même clé que le client : viewUrl/dlUrl/name).
function _batUnionFiles_(a, b) {
  const out = [], seen = {};
  [].concat(a || [], b || []).forEach(function (f) {
    if (!f) return;
    const key = String(f.viewUrl || f.dlUrl || f.name || '');
    if (!key || seen[key]) return;
    seen[key] = true; out.push(f);
  });
  return out;
}

function handleAddBat(data) {
  const b = data.bat;
  if (!b || !b.id) return { ok:false, error:'BAT invalide' };

  // Lire puis réécrire la ligne doit être indivisible : sans cela deux postes qui
  // sauvent le même round à la même seconde se marchent dessus (ou créent deux lignes
  // pour un même ID, ce qui fait clignoter l'état d'un poste à l'autre).
  const lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return { ok:false, error:'Système occupé, réessayez' }; }
  try {
    const ss = getSS();
    const sh = ss.getSheetByName(SHEET_BATS) || ensureSheet(ss, SHEET_BATS, BAT_HEADERS_);

    // Colonne Files (17) ajoutée après coup (multi-images) : les feuilles créées
    // avant n'ont que 16 colonnes → poser l'en-tête manquant plutôt que d'insérer
    // une colonne (réutilise le schéma de Total_Virement des arrêts de caisse).
    if (sh.getLastColumn() < 17) sh.getRange(1, 17).setValue('Files');
    // Colonne Kind (18) ajoutée après coup (Simulation / BAT) : même schéma de patch
    // d'en-tête que Files, pour ne pas décaler les lignes existantes.
    if (sh.getLastColumn() < 18) sh.getRange(1, 18).setValue('Kind');
    // Colonnes 19-22 : retour de l'épreuve PHYSIQUE signée (date, qui l'a pointée,
    // qui l'a rapportée, et les modifications relevées dessus). Même schéma de patch
    // d'en-tête : une feuille existante gagne les colonnes sans décaler ses lignes.
    if (sh.getLastColumn() < 22) {
      sh.getRange(1, 19, 1, 4).setValues([['RetourPhysiqueAt','RetourPhysiquePar','RetourPhysiqueRecu','RetourPhysiqueModifs']]);
    }

    // Ligne(s) déjà présente(s) pour ce BAT (upsert par ID) + leur contenu actuel.
    // ⚠️ TOUTES les lignes portant cet ID sont collectées, pas seulement la
    // première. La feuille en porte au moins un doublon (BATmx2vsm53d7fa, dossier
    // D_CMD_Cmwyon5p51s6j, relevé le 2026-12-15) : la boucle s'arrêtait au premier
    // ID trouvé, donc la seconde ligne restait FIGÉE pour toujours sur « à envoyer »
    // pendant que la première passait à « validé ». Le dossier ressortait alors
    // deux fois, avec deux états contraires, dans la feuille de suivi comme dans
    // `getBats`. Réécrire toutes les lignes les fait converger sans rien supprimer.
    let rowIndexes = [], rowIndex = 0, prev = null;
    const last = sh.getLastRow();
    if (last > 1) {
      const ids = sh.getRange(2, 1, last - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === String(b.id)) rowIndexes.push(i + 2);
      }
      if (rowIndexes.length) {
        // Référence = la ligne la PLUS AVANCÉE du lot : un doublon figé en arrière
        // ne doit pas servir de base et faire reculer une décision déjà prise.
        let bestRank = -1;
        for (let k = 0; k < rowIndexes.length; k++) {
          const v  = sh.getRange(rowIndexes[k], 1, 1, BAT_HEADERS_.length).getValues()[0];
          const rk = BAT_STATUS_RANK_[_batTxt_(v[4])] || 0;
          if (rk > bestRank) { bestRank = rk; rowIndex = rowIndexes[k]; prev = v; }
        }
        if (rowIndexes.length > 1) {
          _logAction_('BAT_LIGNES_EN_DOUBLE', b.createdBy || 'système',
            b.id + ' présent ' + rowIndexes.length + ' fois (lignes ' + rowIndexes.join(', ') + ') — toutes réalignées');
        }
      }
    }

    // ── Décision du client : le cycle n'est pas réversible ─────────
    // Une copie périmée (« à envoyer ») ne peut pas annuler une décision déjà prise
    // (« envoyé au client », « validé », « retours ») : statut, auteur, date et texte
    // des retours forment un bloc qui ne bouge que vers l'avant.
    const pStatus = prev ? _batTxt_(prev[4]) : '';
    const nStatus = _batTxt_(b.status);
    const takeDecision = !prev || (BAT_STATUS_RANK_[nStatus] || 0) >= (BAT_STATUS_RANK_[pStatus] || 0);
    const status    = takeDecision ? (nStatus || pStatus)                        : pStatus;
    const retours   = takeDecision ? _batKeep_(b.retours,   prev ? prev[5]  : '') : _batTxt_(prev[5]);
    const decidedBy = takeDecision ? _batKeep_(b.decidedBy, prev ? prev[14] : '') : _batTxt_(prev[14]);
    const decidedAt = takeDecision ? _batKeep_(b.decidedAt, prev ? prev[15] : '') : _batTxt_(prev[15]);

    // Le retour de l'épreuve PAPIER se modifie en bloc (on peut vouloir vider les
    // modifications relevées), mais un poste qui ne le connaît pas — date de retour
    // vide — ne l'efface pas.
    const retPhy = _batTxt_(b.retourPhysiqueAt) !== ''
      ? [_batTxt_(b.retourPhysiqueAt), _batTxt_(b.retourPhysiquePar), _batTxt_(b.retourPhysiqueRecu), _batTxt_(b.retourPhysiqueModifs)]
      : [_batTxt_(prev ? prev[18] : ''), _batTxt_(prev ? prev[19] : ''), _batTxt_(prev ? prev[20] : ''), _batTxt_(prev ? prev[21] : '')];

    // Fichiers : union des metadata Drive connues des deux côtés → aucune pièce jointe
    // ne disparaît parce qu'un poste ne l'avait pas encore vue.
    let prevFiles = [];
    if (prev && prev[16]) { try { const pf = JSON.parse(prev[16]); if (Array.isArray(pf)) prevFiles = pf; } catch (_) {} }
    const files = _batUnionFiles_(prevFiles, Array.isArray(b.files) ? b.files : []);
    let filesJson = '[]';
    try { filesJson = JSON.stringify(files); } catch (_) { filesJson = '[]'; }

    // Type d'épreuve : un poste qui ignore `kind` (version antérieure, champ perdu en
    // route) ne doit pas transformer une Simulation en BAT — toute la phase du dossier
    // en dépend. Sans valeur explicite, on garde celle déjà enregistrée.
    const kind = (b.kind === 'simulation' || b.kind === 'bat')
      ? b.kind
      : (prev ? (String(prev[17] || '').toLowerCase() === 'simulation' ? 'simulation' : 'bat') : 'bat');

    const row = [
      String(b.id),
      _batKeep_(b.dossierId,     prev ? prev[1]  : ''),
      _batKeep_(b.numeroDossier, prev ? prev[2]  : ''),
      Number(b.version) || (prev ? Number(prev[3]) || 1 : 1),
      status, retours,
      _batKeep_(b.fileName,  prev ? prev[6]  : ''),
      _batKeep_(b.fileUrl,   prev ? prev[7]  : ''),
      _batKeep_(b.fileDlUrl, prev ? prev[8]  : ''),
      _batKeep_(b.fileType,  prev ? prev[9]  : ''),
      _batKeep_(b.createdBy, prev ? prev[10] : ''),
      _batKeep_(b.createdAt, prev ? prev[11] : ''),
      _batKeep_(b.sentBy,    prev ? prev[12] : ''),
      _batKeep_(b.sentAt,    prev ? prev[13] : ''),
      decidedBy, decidedAt,
      filesJson, kind,
      retPhy[0], retPhy[1], retPhy[2], retPhy[3]
    ];

    if (rowIndexes.length) {                                    // mise à jour de la / des ligne(s) existante(s)
      for (let k = 0; k < rowIndexes.length; k++) sh.getRange(rowIndexes[k], 1, 1, row.length).setValues([row]);
    } else {
      sh.appendRow(row);
    }

    // La ligne fusionnée repart avec la réponse : le poste appelant adopte l'état réel
    // au lieu de continuer à afficher — et à repousser — sa copie périmée.
    const out = {
      id: row[0], dossierId: row[1], numeroDossier: row[2], version: row[3],
      status: row[4], retours: row[5],
      fileName: row[6], fileUrl: row[7], fileDlUrl: row[8], fileType: row[9], files: files,
      createdBy: row[10], createdAt: row[11], sentBy: row[12], sentAt: row[13],
      decidedBy: row[14], decidedAt: row[15], kind: kind,
      retourPhysiqueAt: row[18], retourPhysiquePar: row[19],
      retourPhysiqueRecu: row[20], retourPhysiqueModifs: row[21]
    };
    return { ok:true, id:b.id, updated: !!rowIndex, bat: out };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
    // Arborescence Drive du dossier, HORS du verrou : c'est cinq appels Drive la
    // premiere fois (ensuite la feuille DossiersDrive repond sans toucher Drive),
    // et un BAT qui n'a aucun fichier doit quand meme avoir son dossier, sinon la
    // colonne « Dossier Drive » de la vue reste vide pour lui.
    try {
      if (b && b.dossierId) _dossierDriveFolders_(String(b.dossierId), b.numeroDossier, '', b.createdBy || b.sentBy || b.decidedBy, false);
    } catch (e) { /* jamais bloquant : le BAT est deja enregistre */ }
  }
}

function handleGetBats(data) {
  const sh = getSS().getSheetByName(SHEET_BATS);
  if (!sh) return { ok:true, bats:[] };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:true, bats:[] };
  const width = Math.min(BAT_HEADERS_.length, sh.getLastColumn());   // feuilles anciennes = 16 col.
  const rows = sh.getRange(2, 1, last - 1, width).getValues();
  let list = rows.map(r => {
    const fileName = String(r[6]), fileUrl = String(r[7]), fileDlUrl = String(r[8]), fileType = String(r[9]);
    let files = [];
    const rawFiles = r[16];   // col 17 = Files (JSON), absente sur les feuilles antérieures
    if (rawFiles) { try { const p = JSON.parse(rawFiles); if (Array.isArray(p)) files = p; } catch (_) {} }
    if (!files.length && (fileUrl || fileName)) files = [{ name:fileName, viewUrl:fileUrl, dlUrl:fileDlUrl, type:fileType }];
    // col 18 = Kind (Simulation / BAT), absente des feuilles antérieures → 'bat' par défaut
    const kind = (String(r[17] || '').toLowerCase() === 'simulation') ? 'simulation' : 'bat';
    return {
      id: String(r[0]), dossierId: String(r[1]), numeroDossier: String(r[2]),
      version: Number(r[3]) || 1, status: String(r[4]), retours: String(r[5]),
      fileName, fileUrl, fileDlUrl, fileType, files, kind,
      createdBy: String(r[10]), createdAt: String(r[11]),
      sentBy: String(r[12]), sentAt: String(r[13]),
      decidedBy: String(r[14]), decidedAt: String(r[15]),
      // col 19-22 = retour de l'épreuve physique, absentes des feuilles antérieures
      retourPhysiqueAt:     String(r[18] || ''), retourPhysiquePar:    String(r[19] || ''),
      retourPhysiqueRecu:   String(r[20] || ''), retourPhysiqueModifs: String(r[21] || '')
    };
  }).filter(x => x.id);
  if (data && data.dossierId) list = list.filter(x => String(x.dossierId) === String(data.dossierId));
  return { ok:true, bats:list };
}

// ── Fiche de FINITION (étape atelier) : persistance Sheet ──
// Upsert par ID (= 'FIN_' + dossierId → une fiche par dossier). Traçabilité seule :
// on enregistre quels consommables ont servi, sans toucher au stock.
function handleSaveFinition(data) {
  const f = data.finition;
  if (!f || !f.dossierId) return { ok:false, error:'Finition invalide' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_FINITIONS) || ensureSheet(ss, SHEET_FINITIONS, FINITION_HEADERS_);
  // Migration douce : colonne Attachments_JSON ajoutée après coup → poser l'en-tête
  // manquant sur les feuilles créées avant (sinon les métadonnées seraient perdues).
  if (sh.getLastColumn() < FINITION_HEADERS_.length) {
    sh.getRange(1, 1, 1, FINITION_HEADERS_.length).setValues([FINITION_HEADERS_])
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }
  let conso = '{}';
  try { conso = (typeof f.consommables === 'string') ? f.consommables : JSON.stringify(f.consommables || {}); } catch (_) { conso = '{}'; }
  let atts = '[]';
  try { atts = (typeof f.attachments === 'string') ? f.attachments : JSON.stringify(f.attachments || []); } catch (_) { atts = '[]'; }
  const id = String(f.id || ('FIN_' + f.dossierId));
  const row = [
    id, String(f.dossierId), String(f.tacheId || ''), String(f.numeroDossier || ''),
    String(f.client || ''), String(f.produit || ''), String(f.variante || 'bois'),
    String(f.qtteCommandee || ''), String(f.qtteProduite || ''), String(f.responsable || ''),
    String(f.dateFinition || ''), String(f.heureDebut || ''), String(f.heureFin || ''),
    conso, String(f.remarques || ''), String(f.savedBy || ''), String(f.savedAt || ''), atts
  ];
  const last = sh.getLastRow();
  if (last > 1) {
    const ids = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === id) {
        sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
        return { ok:true, id, updated:true };
      }
    }
  }
  sh.appendRow(row);
  return { ok:true, id };
}

function handleGetFinition(data) {
  const sh = getSS().getSheetByName(SHEET_FINITIONS);
  if (!sh) return { ok:true, finition:null, finitions:[] };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:true, finition:null, finitions:[] };
  const width = Math.min(FINITION_HEADERS_.length, sh.getLastColumn());
  const rows = sh.getRange(2, 1, last - 1, width).getValues();
  let list = rows.map(r => {
    let conso = {};
    try { conso = r[13] ? JSON.parse(r[13]) : {}; } catch (_) { conso = {}; }
    let atts = [];
    try { atts = r[17] ? JSON.parse(r[17]) : []; } catch (_) { atts = []; }
    return {
      id:String(r[0]), dossierId:String(r[1]), tacheId:String(r[2]), numeroDossier:String(r[3]),
      client:String(r[4]), produit:String(r[5]), variante:String(r[6] || 'bois'),
      qtteCommandee:String(r[7]), qtteProduite:String(r[8]), responsable:String(r[9]),
      dateFinition:String(r[10]), heureDebut:String(r[11]), heureFin:String(r[12]),
      consommables:conso, remarques:String(r[14]), savedBy:String(r[15]), savedAt:String(r[16]),
      attachments:atts
    };
  }).filter(x => x.id);
  if (data && data.dossierId) list = list.filter(x => String(x.dossierId) === String(data.dossierId));
  return { ok:true, finition:(list[list.length - 1] || null), finitions:list };
}

// ══════════════════════════════════════════════════════════════
// SUIVI MANUEL — persistance de la fiche remplie à la main
// ══════════════════════════════════════════════════════════════
// Upsert par ID (= 'SM_' + dossierId → une fiche par dossier). Aucune incidence
// sur la progression, les tâches ou les états d'étape : c'est une MAIN COURANTE,
// pas un pointage. Le dossier avance par ses tâches, exactement comme avant.
function handleSaveSuiviManuel(data) {
  const f = (data && data.suivi) || null;
  if (!f || !f.dossierId) return { ok:false, error:'Suivi manuel invalide' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_SUIVI_MANUEL) ||
             ensureSheet(ss, SHEET_SUIVI_MANUEL, SUIVI_MANUEL_HEADERS_);
  // Migration douce : en-tête élargi après coup → on le repose (même parade que
  // la feuille Finitions, sinon les colonnes ajoutées sortiraient sans titre).
  if (sh.getLastColumn() < SUIVI_MANUEL_HEADERS_.length) {
    sh.getRange(1, 1, 1, SUIVI_MANUEL_HEADERS_.length).setValues([SUIVI_MANUEL_HEADERS_])
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }
  let achats = '[]';
  try { achats = (typeof f.achats === 'string') ? f.achats : JSON.stringify(f.achats || []); }
  catch (_) { achats = '[]'; }
  const id  = String(f.id || ('SM_' + f.dossierId));
  const txt = function(v) { return String(v == null ? '' : v); };
  const row = [
    id, String(f.dossierId), txt(f.numeroDossier), txt(f.client),
    txt(f.paoRecuLe), txt(f.paoHeure), txt(f.paoPar), txt(f.paoVisa),
    (f.suiviCoche ? 'oui' : ''), txt(f.suiviLe), txt(f.suiviPar),
    achats, txt(f.blocage), txt(f.blocageDetail),
    txt(f.dosRecuLe), txt(f.dosHeure), txt(f.dosPar), txt(f.dosVisa),
    txt(f.remarques), txt(f.savedBy), txt(f.savedAt) || new Date().toISOString()
  ];
  // ⚠️ TOUT en format TEXTE, et le format AVANT les valeurs. Sans ça Sheets relit
  // « 2026-12-22 » comme une Date (renvoyée « Tue Dec 22 2026 … GMT+0300 », que le
  // front refuse de lire) et « 11:05 » comme une heure du 30/12/1899. Constaté à
  // l'aller-retour du déploiement du 22/12 ; même parade que la colonne Echeance
  // des tâches. Poser le format APRÈS ne sert à rien : la valeur est déjà convertie.
  const poser = function(ligne) {
    const dest = sh.getRange(ligne, 1, 1, row.length);
    dest.setNumberFormat('@');
    dest.setValues([row]);
  };
  const last = sh.getLastRow();
  if (last > 1) {
    const ids = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === id) {
        poser(i + 2);
        _logAction_('SUIVI_MANUEL', txt(f.savedBy), id + ' / ' + txt(f.numeroDossier));
        return { ok:true, id:id, updated:true };
      }
    }
  }
  poser(last < 1 ? 2 : last + 1);
  _logAction_('SUIVI_MANUEL', txt(f.savedBy), id + ' / ' + txt(f.numeroDossier) + ' (creation)');
  return { ok:true, id:id };
}

function handleGetSuiviManuel(data) {
  const sh = getSS().getSheetByName(SHEET_SUIVI_MANUEL);
  if (!sh) return { ok:true, suivis:[] };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:true, suivis:[] };
  const width = Math.min(SUIVI_MANUEL_HEADERS_.length, sh.getLastColumn());
  const rows  = sh.getRange(2, 1, last - 1, width).getValues();
  let list = rows.map(function(r) {
    let achats = [];
    try { achats = r[11] ? JSON.parse(r[11]) : []; } catch (_) { achats = []; }
    if (!Array.isArray(achats)) achats = [];
    return {
      id:String(r[0] || ''), dossierId:String(r[1] || ''),
      numeroDossier:String(r[2] || ''), client:String(r[3] || ''),
      paoRecuLe:String(r[4] || ''), paoHeure:String(r[5] || ''),
      paoPar:String(r[6] || ''),    paoVisa:String(r[7] || ''),
      suiviCoche:String(r[8] || '').toLowerCase() === 'oui',
      suiviLe:String(r[9] || ''),   suiviPar:String(r[10] || ''),
      achats:achats,                blocage:String(r[12] || ''),
      blocageDetail:String(r[13] || ''),
      dosRecuLe:String(r[14] || ''), dosHeure:String(r[15] || ''),
      dosPar:String(r[16] || ''),    dosVisa:String(r[17] || ''),
      remarques:String(r[18] || ''), savedBy:String(r[19] || ''),
      savedAt:String(r[20] || '')
    };
  }).filter(function(x) { return x.id && x.dossierId; });
  if (data && data.dossierId) list = list.filter(function(x) { return String(x.dossierId) === String(data.dossierId); });
  return { ok:true, suivis:list };
}

// ── Arrêts de caisse (clôtures) : persistance Sheet ────────
// billetage (objet {denom:qty}) et lignes (fiche détaillée) sont stockés en JSON
function handleAddArretCaisse(data) {
  // Un arrêt de caisse rejoué, c'est un poste compté deux fois : même verrou et
  // même idempotence que le reste des écritures d'argent. La clé composite
  // ID + caissier reste le repli (les ID d'arrêt sont des compteurs locaux).
  const a   = (data && data.arret) || {};
  const uid = (data && data.uid) || a.uid ||
              ('arr|' + String(a.caissier || '') + '|' + String(a.id || ''));
  return _opIdem_('arret', uid, function() { return _addArretCaisse_(data); });
}

function _addArretCaisse_(data) {
  const a = data.arret;
  if (!a || a.id == null) return { ok:false, error:'Arrêt de caisse invalide' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_ARRETS) ||
    ensureSheet(ss, SHEET_ARRETS, ARRET_HEADERS_);

  // Total_Virement (col 17) ajouté après coup : les feuilles créées avant n'ont
  // que 16 colonnes → poser l'en-tête manquant plutôt que d'insérer une colonne
  // au milieu (ce qui décalerait toutes les lignes existantes).
  if (sh.getLastColumn() < 17) {
    sh.getRange(1, 17).setValue('Total_Virement')
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }

  // Déduplication : même caissier + même ID = déjà enregistré (rejeu réseau).
  // Désormais SOUS VERROU (cf. _opIdem_) — sans lui, deux appels simultanés
  // passaient tous les deux ce contrôle avant que l'un n'ait écrit.
  if (_findRow2_(sh, 1, a.id, 4, a.caissier || '')) return { ok:true, id:a.id, dedup:true };

  const d     = new Date(a.date);
  const tz    = Session.getScriptTimeZone();
  const dateS = isNaN(d.getTime()) ? String(a.date || '') : Utilities.formatDate(d, tz, 'dd/MM/yyyy');
  const timeS = isNaN(d.getTime()) ? '' : Utilities.formatDate(d, tz, 'HH:mm:ss');

  sh.appendRow([
    a.id, dateS, timeS, a.caissier || '', a.caissierLabel || '',
    Number(a.nbTransactions) || 0,
    Number(a.totalEspeces) || 0, Number(a.totalMobile) || 0, Number(a.totalCheque) || 0,
    Number(a.totalGeneral) || 0, Number(a.fondCaisse) || 0,
    (a.especesReelles == null ? '' : Number(a.especesReelles)),
    (a.ecart == null ? '' : Number(a.ecart)),
    JSON.stringify(a.billetage || {}),
    JSON.stringify(a.lignes || []),
    a.notes || '',
    Number(a.totalVirement) || 0
  ]);
  _logAction_('ARRET_CAISSE', a.caissier || 'caissier',
    'ID:' + a.id + ' total:' + (Number(a.totalGeneral)||0) + ' écart:' + (a.ecart==null?'—':a.ecart));
  return { ok:true, id:a.id };
}

function handleGetArretsCaisse(data) {
  const sh = getSS().getSheetByName(SHEET_ARRETS);
  if (!sh) return { ok:true, arrets:[] };
  const last = sh.getLastRow();
  if (last <= 1) return { ok:true, arrets:[] };
  const PAGE  = Number(data && data.limit) || 1000;
  const start = Math.max(2, last - PAGE + 1);
  // 17 colonnes depuis l'ajout de Total_Virement — les feuilles plus anciennes
  // n'en ont que 16, on ne lit donc que ce qui existe (r[16] vaut alors undefined).
  const nCols = Math.max(16, Math.min(17, sh.getLastColumn()));
  const rows  = sh.getRange(start, 1, last - start + 1, nCols).getValues();
  const parse = (s, def) => { try { return JSON.parse(s); } catch(e) { return def; } };
  let list = rows.map(r => ({
    id: r[0], date: r[1], time: r[2], caissier: r[3], caissierLabel: r[4],
    nbTransactions: Number(r[5]) || 0,
    totalEspeces: Number(r[6]) || 0, totalMobile: Number(r[7]) || 0, totalCheque: Number(r[8]) || 0,
    totalGeneral: Number(r[9]) || 0, fondCaisse: Number(r[10]) || 0,
    especesReelles: r[11] === '' ? null : Number(r[11]),
    ecart: r[12] === '' ? null : Number(r[12]),
    billetage: parse(r[13], {}), lignes: parse(r[14], []),
    notes: r[15] || '',
    totalVirement: Number(r[16]) || 0
  })).filter(x => String(x.id) !== '');
  if (data && data.caissier) list = list.filter(x => String(x.caissier) === String(data.caissier));
  return { ok:true, arrets:list };
}

// ============================================================
// JOURNAL D'ACTIVITÉ (audit) — lecture unifiée pour la vue patron/admin.
// RÉUTILISE la feuille existante `JournalAcces` (écrite par _logAction_ sur
// presque toutes les actions : VENTE, ENCAISSEMENT, ARRET_CAISSE, USER_*,
// TACHE_*, DOSSIER_*, LOGIN_*) + ENRICHIT avec ModifsCommandes (demandes de
// modification + validations, formulation lisible). Aucune feuille en double,
// aucune migration → historique complet immédiat.
// ============================================================

// Journalisation déclenchée par le FRONT pour les actions qui n'existent que
// côté client (édition / annulation directe d'une commande par l'admin).
// Réutilise _logAction_ → même feuille JournalAcces que le reste.
function handleLogActivity(data) {
  try {
    _logAction_(
      String((data && (data.auditAction || data.act)) || 'ACTION'),
      (data && (data.user || data.userLabel)) || 'anonyme',
      String((data && data.detail) || '')
    );
  } catch (e) { /* ne jamais planter pour un log */ }
  return { ok: true };
}

// Métadonnées d'affichage par code d'action : [catégorie, libellé lisible].
const _JMETA_ = {
  LOGIN_OK:['Accès','Connexion'], LOGIN_FAIL:['Accès','Échec de connexion'],
  VENTE:['Argent','Vente'], VENTE_SUPPR:['Argent','Vente supprimée'],
  ENCAISSEMENT:['Argent','Encaissement'], ARRET_CAISSE:['Argent','Arrêt de caisse'],
  COMMANDE_CREATE:['Commande','Commande créée'], COMMANDE_EDIT:['Commande','Commande modifiée'],
  COMMANDE_CANCEL:['Commande','Commande annulée'], COMMANDE_FINALISE:['Commande','Commande finalisée'],
  USER_CREATE:['Utilisateur','Utilisateur créé'], USER_UPDATE:['Utilisateur','Utilisateur modifié'],
  USER_DELETE:['Utilisateur','Utilisateur supprimé'],
  PRODUIT_DELETE:['Stock','Produit supprimé'],
  DOSSIER_CREATE:['Production','Dossier créé'], DOSSIER_MANUEL:['Production','Dossier manuel'],
  DOSSIER_CLOTURE:['Production','Dossier clôturé'],
  ETAPE_MANUELLE:['Production','État d\'étape modifié'],
  DOSSIER_INSTALLATION:['Production','Installation sur site'],
  DOSSIER_URGENT:['Production','Dossier urgent'],
  TACHE_ATTRIB:['Production','Tâche attribuée'], TACHE_LIBRE_CREATE:['Production','Tâche créée'],
  TACHE_ECHEANCE:['Production','Échéance de tâche'],
  TACHE_START:['Production','Tâche démarrée'], TACHE_FIN:['Production','Tâche terminée'],
  TACHES_RESET:['Production','Tâches réinitialisées'],
  RECALC_PROGRESSION:['Système','Recalcul progression'],
  BACKUP_AUTO:['Système','Sauvegarde'], BACKUP_ERREUR:['Système','Erreur sauvegarde']
};
function _jMeta_(code) { return _JMETA_[code] || ['Autre', code || 'Action']; }

function _jEpoch_(d) {
  try {
    if (d instanceof Date) return d.getTime();
    const t = Date.parse(String(d || ''));
    return isNaN(t) ? 0 : t;
  } catch (e) { return 0; }
}
function _jFieldLabel_(k) {
  const M = {
    clientName:'nom client', clientContact:'contact', accompte:'acompte', depositMethod:'mode de paiement',
    depositProvider:'opérateur', depositRef:'référence', remise:'remise', deliveryMode:'mode de remise',
    adresseLivraison:'adresse', fraisLivraison:'frais livraison', dateLivraison:'date livraison',
    dateLivraisonProd:'date production', dateBAT:'date BAT', notes:'notes', items:'articles'
  };
  return M[k] || k;
}

function handleGetJournal(data) {
  const ss  = getSS();
  const CAP = Number(data && data.limit) || 3000;
  const events = [];

  // 1) JournalAcces — audit natif déjà écrit par _logAction_
  const jSh = ss.getSheetByName(SHEET_JOURNAL); // 'JournalAcces'
  if (jSh) {
    const last = jSh.getLastRow();
    if (last > 1) {
      const start = Math.max(2, last - CAP + 1);
      // Colonnes : Timestamp, Utilisateur, Action, Detail, IP_Approx
      jSh.getRange(start, 1, last - start + 1, 5).getValues().forEach(r => {
        if (r[0] === '' || r[0] == null) return;
        const code = String(r[2] || '');
        const meta = _jMeta_(code);
        events.push({
          ts: _jEpoch_(r[0]), user: String(r[1] || ''), action: code,
          cat: meta[0], label: meta[1], details: String(r[3] || '')
        });
      });
    }
  }

  // 2) ModifsCommandes — demande + validation/refus (formulation lisible)
  const mSh = ss.getSheetByName(SHEET_MODIFS);
  if (mSh) {
    const last = mSh.getLastRow();
    if (last > 1) {
      const start = Math.max(2, last - CAP + 1);
      mSh.getRange(start, 1, last - start + 1, 12).getValues().forEach(r => {
        if (r[0] === '' || r[0] == null) return;
        const cmdId   = String(r[1] || '');
        const changes = (function () { try { return JSON.parse(r[6] || '{}'); } catch (e) { return {}; } })();
        const champs  = Object.keys(changes).map(_jFieldLabel_).join(', ');
        const type    = String(r[5] || 'edit');
        events.push({
          ts: _jEpoch_(r[2]), user: String(r[4] || r[3] || ''),
          action: type === 'cancel' ? 'MODIF_CANCEL_REQ' : 'MODIF_REQUEST', cat: 'Commande',
          label: type === 'cancel' ? 'Annulation demandée' : 'Modification demandée',
          details: 'CMD #' + cmdId + ' — ' +
                   (type === 'cancel' ? 'annulation' : (champs || '—')) +
                   (r[7] ? ' (' + String(r[7]) + ')' : '')
        });
        const statut = String(r[8] || '');
        if ((statut === 'approved' || statut === 'rejected') && r[10]) {
          events.push({
            ts: _jEpoch_(r[10]), user: String(r[9] || ''),
            action: statut === 'approved' ? 'MODIF_VALIDATE' : 'MODIF_REJECT', cat: 'Commande',
            label: statut === 'approved' ? 'Modification validée' : 'Modification refusée',
            details: 'CMD #' + cmdId + (r[11] ? ' — ' + String(r[11]) : '')
          });
        }
      });
    }
  }

  // Filtre date optionnel (from/to en YYYY-MM-DD, bornes incluses)
  let list = events;
  const from = data && data.from ? Date.parse(data.from + 'T00:00:00') : null;
  const to   = data && data.to   ? Date.parse(data.to   + 'T23:59:59') : null;
  if (from) list = list.filter(e => e.ts >= from);
  if (to)   list = list.filter(e => e.ts <= to);

  list.sort((a, b) => b.ts - a.ts);
  const MAX = Number(data && data.max) || 2500;
  return { ok: true, events: list.slice(0, MAX), total: list.length };
}

// ============================================================
// STOCK
// ============================================================
function handleStockMove(data) {
  const ss    = getSS();
  const delta = data.type==='in' ? Number(data.qty) : -Number(data.qty);
  updateStock_(ss, data.productName, delta);
  logStock_(ss, data.productName, data.type==='in'?'Entrée':'Sortie', delta, data.reason||'', data.caissier||'');
  return { ok:true };
}

function updateStock_(ss, name, delta) {
  // _lockedCall_ et non un verrou local : appelé DEPUIS handleAddSale, qui tient
  // déjà le verrou du geste. Un releaseLock() local l'aurait relâché en plein
  // milieu de l'écriture de la vente.
  return _lockedCall_(function() {
    const sh   = ss.getSheetByName(SHEET_PRODUCTS);
    const rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][1] === name) {
        const currentStock = Number(rows[i][7]);
        const newStock     = currentStock + delta;
        // Bloquer uniquement les ventes (delta négatif) qui mettraient le stock < 0
        if (newStock < 0 && delta < 0) {
          throw new Error('Stock insuffisant pour "' + name + '" : ' + currentStock + ' disponible(s)');
        }
        sh.getRange(i + 1, 8).setValue(newStock);
        sh.getRange(i + 1, 10).setValue(new Date());
        return newStock;
      }
    }
    return null;
  }, 8000);
}

function logStock_(ss, name, type, delta, reason, caissier) {
  const sh = ss.getSheetByName(SHEET_STOCK_LOG);
  const prodSh = ss.getSheetByName(SHEET_PRODUCTS);
  const rows = prodSh.getDataRange().getValues();
  let stock = 0;
  for (let i = 1; i < rows.length; i++) { if (rows[i][1]===name) { stock=Number(rows[i][7]); break; } }
  sh.appendRow([new Date(), name, type, delta, stock-delta, stock, reason, caissier]);
}

// ============================================================
// UTILISATEURS
// ============================================================
function handleGetUsers() {
  const cache    = CacheService.getScriptCache();
  const cacheKey = 'users_v1';
  const cached   = cache.get(cacheKey);
  if (cached) {
    try { return JSON.parse(cached); } catch(e) {}
  }
  const sh    = getSS().getSheetByName(SHEET_USERS);
  const rows  = sh.getDataRange().getValues();
  const users = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]; if (!r[0]) continue;
    let _cp = null; try { if (r[5]) _cp = JSON.parse(r[5]); } catch(e) {}
    const _su = String(r[6]||'').toLowerCase() === 'oui';
    users.push({ username:r[0], role:r[2], label:r[3], actif:String(r[4]||'oui').toLowerCase()!=='non', hasPwd: !!String(r[1]||'').trim(), customPages: _cp, superAdmin: _su });
  }
  const result = { ok:true, users };
  try { cache.put(cacheKey, JSON.stringify(result), 300); } catch(e) {}
  return result;
}

function handleSaveUser(data) {
  CacheService.getScriptCache().remove('users_v1'); // invalider le cache
  const ss  = getSS();
  const sh  = ss.getSheetByName(SHEET_USERS);
  const u   = data.user;
  // Hasher le mot de passe s'il est fourni en clair.
  // SEUL le champ "password" change le mot de passe : il n'existe que quand
  // l'opérateur en a saisi un dans le modal. Le champ "pass" du frontend n'est
  // plus accepté : c'est le hash local non salé, ou le mot de passe d'usine en
  // clair pour un compte jamais connecté sur le poste, et il remettait donc le
  // mot de passe d'usine au moindre Activer/Désactiver ou Sync Sheet.
  let pwd = u.password || '';
  if (pwd && !/^[0-9a-f]{64}$/i.test(pwd)) {
    pwd = _hashPwd_(pwd);
  }
  // Auto-réparation de l'en-tête : colonne 7 "SuperAdmin" (feuilles anciennes = 6 col.)
  if (sh.getLastColumn() < 7) sh.getRange(1, 7).setValue('SuperAdmin');
  const _suCell = u.superAdmin === true ? 'oui' : 'non';
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).toLowerCase() === String(u.username).toLowerCase()) {
      // Champ absent du payload = « inchangé » : on garde la cellule existante.
      // Sinon une simple modification de rôle effaçait les accès personnalisés
      // (le frontend ne les envoie que s'il les connaît).
      const storedPwd = pwd || rows[i][1];
      const storedCp  = (u.customPages === undefined) ? rows[i][5]
                      : (u.customPages ? JSON.stringify(u.customPages) : '');
      const storedSu  = (u.superAdmin  === undefined) ? rows[i][6] : _suCell;
      sh.getRange(i+1,1,1,7).setValues([[u.username, storedPwd, u.role, u.label||u.nom||u.username, u.actif!==false?'oui':'non', storedCp, storedSu]]);
      _logAction_('USER_UPDATE', data.editedBy||u.editedBy||'admin', 'Modifié: ' + u.username + ' rôle:' + u.role);
      return { ok:true };
    }
  }
  sh.appendRow([u.username, pwd, u.role||'caissier', u.label||u.nom||u.username, 'oui', u.customPages ? JSON.stringify(u.customPages) : '', _suCell]);
  _logAction_('USER_CREATE', data.editedBy||u.editedBy||'admin', 'Créé: ' + u.username + ' rôle:' + (u.role||'caissier'));
  return { ok:true };
}

function handleDeleteUser(data) {
  CacheService.getScriptCache().remove('users_v1'); // invalider le cache
  const sh   = getSS().getSheetByName(SHEET_USERS);
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).toLowerCase() === String(data.username).toLowerCase()) {
      _logAction_('USER_DELETE', data.deletedBy||'admin', 'Supprimé: ' + data.username);
      sh.deleteRow(i+1); return { ok:true };
    }
  }
  return { ok:false, error:'Utilisateur introuvable' };
}

// ============================================================
// RÉSERVATIONS
// Colonnes sheet (21) :
// [0]ID [1]Date [2]Heure [3]Client_Nom [4]Client_Contact
// [5]Article [6]Quantite [7]Prix_Unitaire [8]Sous_Total_Article
// [9]Sous_Total_Vente [10]Remise [11]Net_A_Payer [12]Accompte
// [13]Restant [14]Mode_Depot [15]Fournisseur_Mobile [16]Reference
// [17]Caissier [18]Statut [19]Date_Finalisation [20]Vente_ID
// UNE LIGNE PAR ARTICLE — grouper par ID pour reconstruire la réservation
// ============================================================
function handleGetReservations() {
  const sh = getSS().getSheetByName(SHEET_RESERVATIONS);
  if (!sh) return { ok:true, reservations:[] };
  const rows = sh.getDataRange().getValues();
  const map = {};   // id → réservation
  const order = []; // ordre d'apparition des IDs
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    const id = String(r[0]);
    if (!map[id]) {
      const sheetStatut = String(r[18] || '');
      const status = (sheetStatut === 'Terminée' || sheetStatut === 'Terminé' || sheetStatut === 'completed')
        ? 'completed'
        : (sheetStatut === 'Annulée' || sheetStatut === 'Annulé' || sheetStatut === 'cancelled')
        ? 'cancelled'
        : 'pending';
      map[id] = {
        id,
        date:           r[1],
        clientName:     String(r[3] || ''),
        clientContact:  String(r[4] || ''),
        items:          [],
        subtotal:       Number(r[9])  || 0,
        remise:         Number(r[10]) || 0,
        total:          Number(r[11]) || 0,
        accompte:       Number(r[12]) || 0,
        acompte:        Number(r[12]) || 0,
        restant:        Number(r[13]) || 0,
        depositMethod:  String(r[14] || ''),
        depositProvider:String(r[15] || ''),
        depositRef:     String(r[16] || ''),
        caissier:       String(r[17] || ''),
        status,
        statut:         sheetStatut,
        dateFinalisation: r[19] || null,
        saleId:         r[20] || null,
        attachments:    (function() {
          try { return r[21] ? JSON.parse(String(r[21])) : []; } catch(e) { return []; }
        })(),
        deliveryMode:    String(r[22] || 'retrait'),
        deliveryAddress: String(r[23] || ''),
        deliveryFee:     Number(r[24]) || 0,
        deliveryDate:    _fmtDateCell_(r[25]),
        finaliseParUser:  String(r[26] || ''),   // col 27 = qui a finalisé (username)
        finaliseParLabel: String(r[27] || ''),   // col 28 = qui a finalisé (libellé)
      };
      order.push(id);
    }
    // Ajouter l'article à la liste items
    const articleName = String(r[5] || '');
    if (articleName) {
      map[id].items.push({
        name:  articleName,
        qty:   Number(r[6]) || 1,
        price: Number(r[7]) || 0,
      });
    }
  }
  // Numéro de séquence STABLE (RES-NNN) = position dans l'ordre de création,
  // calculé côté serveur → identique sur tous les postes (cf. handleGetCommandes).
  order.forEach((id, idx) => { map[id].seq = idx + 1; });
  const list = order.map(id => map[id]);
  return { ok:true, reservations: list.reverse() };
}

function handleAddReservation(data) {
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_RESERVATIONS);
  const r   = data.reservation;
  const now = new Date();
  const tz  = Session.getScriptTimeZone();
  const dateStr  = Utilities.formatDate(now, tz, 'dd/MM/yyyy');
  const heureStr = Utilities.formatDate(now, tz, 'HH:mm:ss');
  const id           = r.id ? String(r.id) : ('R' + now.getTime());
  const clientNom    = r.clientName    || r.client || '';
  const clientTel    = r.clientContact || r.tel    || '';
  const total        = r.total    || 0;
  const accompte     = r.accompte !== undefined ? r.accompte : (r.acompte || 0);
  const restant      = r.restant  !== undefined ? r.restant  : Math.max(0, total - accompte);
  const remise       = r.remise   || 0;
  const modeDepot    = r.depositMethod ? _payLabel_(r.depositMethod) : '';
  const fournisseur  = r.depositProvider || '';
  const reference    = r.depositRef      || '';
  const caissier     = r.caissier        || '';
  const items        = Array.isArray(r.items) ? r.items : [];
  // Infos livraison (cols 23-26) + qui a finalisé (cols 27-28) — migration auto
  // si l'ancienne feuille s'arrête à 22.
  const need = 28 - sh.getMaxColumns();
  if (need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), need);
  const delivMode = r.deliveryMode    || 'retrait';
  const delivAddr = r.deliveryAddress || '';
  const delivFee  = Number(r.deliveryFee) || 0;
  const delivDate = r.deliveryDate    || '';

  // Métadonnées pièces jointes (fileId/URL Drive uniquement, pas de base64)
  var attachMeta = JSON.stringify(
    (Array.isArray(r.attachments) ? r.attachments : []).map(function(a) {
      return { name:a.name||'', type:a.type||'', fileId:a.fileId||'', viewUrl:a.viewUrl||'', dlUrl:a.dlUrl||'' };
    }).filter(function(a) { return a.fileId || a.viewUrl; })
  );

  if (items.length === 0) {
    // Aucun article — une ligne de repli
    sh.appendRow([id, dateStr, heureStr, clientNom, clientTel,
      '', 0, 0, 0, total, remise, total, accompte, restant,
      modeDepot, fournisseur, reference, caissier, 'En attente', '', '', attachMeta,
      delivMode, delivAddr, delivFee, delivDate]);
  } else {
    // Une ligne par article — Attachments_JSON uniquement sur la première ligne
    items.forEach(function(item, idx) {
      var sousTotal = (Number(item.price) || 0) * (Number(item.qty) || 0);
      sh.appendRow([id, dateStr, heureStr, clientNom, clientTel,
        item.name || '', Number(item.qty) || 1, Number(item.price) || 0,
        sousTotal, total, remise, total, accompte, restant,
        modeDepot, fournisseur, reference, caissier, 'En attente', '', '',
        idx === 0 ? attachMeta : '',
        delivMode, delivAddr, delivFee, delivDate]);
    });
  }
  return { ok:true, id };
}

function handleUpdateReservation(data) {
  const sh   = getSS().getSheetByName(SHEET_RESERVATIONS);
  if (data.deliveryDate !== undefined) {                 // feuilles antérieures aux colonnes livraison
    const need = 26 - sh.getMaxColumns();
    if (need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), need);
  }
  const rows = sh.getDataRange().getValues();
  const rawStatus = data.statut || data.status;
  const sheetStatut = rawStatus === 'completed' ? 'Terminée'
                    : rawStatus === 'cancelled'  ? 'Annulée'
                    : (rawStatus || '');
  let updated = false;
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) !== String(data.id)) continue;
    // Mettre à jour TOUTES les lignes de cette réservation (une par article)
    if (sheetStatut)     sh.getRange(i+1, 19).setValue(sheetStatut);   // col 19 = Statut
    if (data.dateFinalisation) sh.getRange(i+1, 20).setValue(data.dateFinalisation);
    if (data.saleId)     sh.getRange(i+1, 21).setValue(String(data.saleId));
    // Date de livraison (col 26) : une réservation se reporte comme une commande.
    // La migration de largeur a lieu AVANT la boucle (cf. plus haut).
    if (data.deliveryDate !== undefined) sh.getRange(i+1, 26).setValue(data.deliveryDate);
    // Qui a encaissé le solde à la finalisation (≠ caissier d'origine) : l'arrêt
    // de caisse s'en sert pour n'imputer la vente qu'à celui qui a reçu l'argent.
    if (data.finaliseParUser !== undefined) {                                   // col 27 = username
      const needF = 27 - sh.getMaxColumns();
      if (needF > 0) sh.insertColumnsAfter(sh.getMaxColumns(), needF);
      sh.getRange(i+1, 27).setValue(String(data.finaliseParUser || ''));
    }
    if (data.finaliseParLabel !== undefined) {                                  // col 28 = libellé
      const needL = 28 - sh.getMaxColumns();
      if (needL > 0) sh.insertColumnsAfter(sh.getMaxColumns(), needL);
      sh.getRange(i+1, 28).setValue(String(data.finaliseParLabel || ''));
    }
    updated = true;
  }
  return updated ? { ok:true } : { ok:false, error:'Réservation introuvable' };
}

// Met à jour uniquement la colonne Attachments_JSON (col 22) pour une réservation
function handleUpdateReservationAttachments(data) {
  if (!data.id || !Array.isArray(data.attachments)) return { ok:false, error:'Paramètres manquants' };
  var sh   = getSS().getSheetByName(SHEET_RESERVATIONS);
  if (!sh) return { ok:false, error:'Feuille introuvable' };
  var rows = sh.getDataRange().getValues();
  var meta = JSON.stringify(data.attachments);
  var updated = false;
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) !== String(data.id)) continue;
    // Écrire Attachments_JSON uniquement sur la première ligne de la réservation
    if (!updated) sh.getRange(i+1, 22).setValue(meta);
    updated = true;
    break; // une seule ligne suffit
  }
  return updated ? { ok:true } : { ok:false, error:'Réservation introuvable' };
}

// ============================================================
// COMMANDES — identiques à l'original
// ============================================================
// Parse la cellule "Pièces jointes" (JSON d'objets {name,type,fileId,viewUrl,dlUrl})
function _parseAttachments_(cell) {
  if (!cell) return [];
  try { const a = JSON.parse(cell); return Array.isArray(a) ? a : []; }
  catch (e) { return []; }
}

// Pôles atelier stockés en JSON (["print","bois"]) ou liste "print,bois". → array de clés.
function _parsePoles_(cell) {
  if (!cell) return [];
  const s = String(cell).trim();
  if (!s) return [];
  if (s[0] === '[') { try { const a = JSON.parse(s); if (Array.isArray(a)) return a.map(String).map(x=>x.trim()).filter(Boolean); } catch (e) {} }
  return s.split(',').map(x => x.trim()).filter(Boolean);
}

// Formate une cellule de date en ISO 'yyyy-MM-dd'. Les cellules saisies via
// <input type="date"> ('2026-06-28') sont auto-converties en objets Date par Sheets
// (à minuit dans le fuseau du classeur) ; un simple String() renverrait une chaîne
// longue type "Sun Jun 28 2026 21:00:00 GMT+0000" — impossible à reparser côté front,
// et décalée d'un jour si on la lit en UTC. On formate donc avec le fuseau du classeur
// (round-trip exact). Si la cellule est déjà une chaîne (anciennes lignes texte), on la
// renvoie telle quelle.
function _fmtDateCell_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    return Utilities.formatDate(v, getSS().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  }
  var s = String(v).trim();
  // Anciennes cellules texte 'dd/MM/yyyy' → ISO (sortie uniforme yyyy-MM-dd)
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return s;
}

// Variante affichage français 'dd/MM/yyyy' (mêmes garanties : fuseau du classeur,
// robuste si la cellule est déjà une chaîne). Pour les dates informatives (création).
function _fmtDateFr_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    return Utilities.formatDate(v, getSS().getSpreadsheetTimeZone(), 'dd/MM/yyyy');
  }
  return String(v);
}

// LECTURE PAR FENÊTRE. L'ancienne version lisait la feuille ENTIÈRE à chaque appel
// puis n'en renvoyait qu'une tranche : le client charge par pages de 100, donc
// 1100 commandes = 12 relectures complètes (8 à 66 s chacune, mesuré) avant que la
// page Commandes n'affiche quoi que ce soit de neuf. Une commande créée à l'instant
// n'apparaissait donc que plusieurs minutes plus tard — alors que l'Attribution, qui
// ne fait qu'UN appel sur la feuille Dossiers, montrait son dossier tout de suite.
// On ne lit plus que la colonne des ID (pour l'ordre et la numérotation stable),
// puis le seul bloc de lignes réellement demandé.
function handleGetCommandes(data) {
  const sh = getSS().getSheetByName(SHEET_COMMANDES);
  if (!sh) return { ok:true, commandes:[], total:0 };
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 3) return { ok:true, commandes:[], total:0 };
  // Ancien format (colonne 3 = Fournisseur) vs nouveau (colonne 3 = Caissier)
  if (String(sh.getRange(1, 3).getValue() || '').toLowerCase() === 'fournisseur') {
    return { ok:true, commandes:[], total:0 };
  }

  // 1) Ordre de la feuille = ordre de création → numéro de séquence STABLE (CMD-NNN),
  // calculé sur la liste COMPLÈTE, donc identique sur TOUS les postes quelle que soit
  // la tranche chargée (sinon les réf. divergent en Attribution/Production). Une seule
  // colonne lue : ~30 fois moins de cellules qu'une lecture complète de la feuille.
  const ids = sh.getRange(2, 1, lastRow - 1, 1).getValues();
  const order = [], rowsById = {};
  for (let i = 0; i < ids.length; i++) {
    if (!ids[i][0]) continue;
    const id = String(ids[i][0]);
    if (!rowsById[id]) { rowsById[id] = []; order.push(id); }
    rowsById[id].push(i + 2);            // n° de ligne dans la feuille
  }
  const total = order.length;
  const seq = {};
  order.forEach((id, idx) => { seq[id] = idx + 1; });

  // 2) Soit une LISTE D'IDS précise — synchronisation incrémentale : grâce à
  // l'index (handleGetCommandesIndex) le client sait les SEULES lignes qui ont
  // bougé depuis son dernier chargement, et ne redemande que celles-là — soit
  // l'ordre canonique paginé (plus récent en tête ; sans `limit`, tout est
  // renvoyé, rétro-compatible avec l'ancien frontend).
  const canon = order.slice().reverse();
  let pageIds;
  if (data && data.ids) {
    const vus = {};
    pageIds = String(data.ids).split(',').map(x => String(x).trim())
      .filter(id => id && rowsById[id] && !vus[id] && (vus[id] = true));
  } else {
    const offset = Math.max(0, Number(data && data.offset) || 0);
    const limit  = Number(data && data.limit) || 0;
    pageIds = limit > 0 ? canon.slice(offset, offset + limit) : canon;
  }
  if (!pageIds.length) return { ok:true, commandes:[], total:total };

  // 3) Lecture bornée aux lignes de la page. Elles sont presque toujours contiguës
  // (une page = une tranche de la feuille) ; un id en doublon posé bien plus loin
  // ferait sinon relire tout l'intervalle, donc on lit par segments dès que le trou
  // dépasse 25 lignes — un getValues de plus coûte moins que 1000 cellules inutiles.
  const nCols = Math.min(lastCol, 35);   // col 35 = Rang_Prod, la dernière lue ici
  const besoin = [];
  pageIds.forEach(id => rowsById[id].forEach(rw => besoin.push(rw)));
  besoin.sort((a, b) => a - b);
  const parLigne = {};
  let seg = 0;
  while (seg < besoin.length) {
    let fin = seg;
    while (fin + 1 < besoin.length && besoin[fin + 1] - besoin[fin] <= 25) fin++;
    const r0 = besoin[seg], nR = besoin[fin] - r0 + 1;
    const bloc = sh.getRange(r0, 1, nR, nCols).getValues();
    for (let k = seg; k <= fin; k++) parLigne[besoin[k]] = bloc[besoin[k] - r0];
    seg = fin + 1;
  }

  const commandes = pageIds.map(id =>
    _commandeFromRows_(id, rowsById[id].map(rw => parLigne[rw]), seq[id]));
  return { ok:true, commandes: commandes, total: total };
}

// Une commande depuis ses lignes de feuille. La première porte les champs ; une
// éventuelle ligne en doublon ne sert qu'à retrouver les articles quand la première
// n'en a pas (même règle que l'ancienne reconstruction par balayage).
function _commandeFromRows_(id, rws, seq) {
  const r = rws[0] || [];
  const rawStatut = String(r[19] || '');
  const status = (rawStatut === 'Terminée' || rawStatut === 'completed') ? 'completed'
               : (rawStatut === 'Annulée'  || rawStatut === 'cancelled')  ? 'cancelled'
               : 'pending';
  const c = {
    id: id, date: r[1], caissier: String(r[2]||''),
    clientName: String(r[3]||''), clientContact: String(r[4]||''),
    items: [],
    deliveryMode: String(r[6]||'retrait'), adresseLivraison: String(r[7]||''),
    fraisLivraison: Number(r[8])||0, dateLivraison: _fmtDateCell_(r[9]),
    subtotal: Number(r[10])||0, remise: Number(r[11])||0,
    total: Number(r[12])||0, accompte: Number(r[13])||0, restant: Number(r[14])||0,
    depositMethod: String(r[15]||''), depositProvider: String(r[16]||''), depositRef: String(r[17]||''),
    notes: String(r[18]||''),
    status: status, statut: rawStatut,
    dateFinalisation: r[20] || null, saleId: r[21] || null,
    dateLivraisonProd: _fmtDateCell_(r[22]),
    dateBAT: _fmtDateCell_(r[23]),
    attachments: _parseAttachments_(r[24]),
    remarque: String(r[25]||''),
    poles: _parsePoles_(r[26]),            // col 27 = Poles (JSON array de clés)
    finaliseParUser:  String(r[27]||''),   // col 28 = qui a finalisé (username)
    finaliseParLabel: String(r[28]||''),   // col 29 = qui a finalisé (libellé)
    rangProd: Number(r[34]) || 0,          // col 35 = rang dans la journée de production
    photos: [],
    seq: seq,
    // Empreinte de la ou des lignes de cette commande — MÊME calcul que
    // handleGetCommandesIndex. Le client la garde avec la commande : au
    // rafraîchissement suivant, l'index suffit à savoir qu'elle n'a pas changé,
    // et elle n'est plus retransférée. Vaut aussi pour le chargement par pages,
    // sinon le premier chargement d'un poste ne poserait aucune empreinte et
    // tout serait redemandé à chaque fois.
    sig: _rowsSig_(rws)
  };
  // Articles depuis la colonne Articles (format "nom×qty@prix" séparé par |)
  for (let i = 0; i < rws.length; i++) {
    const articlesStr = String(rws[i][5] || '');
    if (!articlesStr) continue;
    // Personnalisation par article (col 30, JSON aligné par index) — repli [] si absente/legacy
    let persoArr = [];
    try { persoArr = rws[i][29] ? JSON.parse(String(rws[i][29])) : []; } catch(e) { persoArr = []; }
    if (!Array.isArray(persoArr)) persoArr = [];
    c.items = articlesStr.split('|').map((s, idx) => {
      const m = s.match(/^(.+)×(\d+)@(\d+)$/);
      const it = m ? { name:m[1], qty:Number(m[2]), price:Number(m[3]) } : { name:s, qty:1, price:0 };
      if (persoArr[idx]) it.perso = String(persoArr[idx]);
      return it;
    }).filter(it => it.name);
    break;
  }
  return c;
}

// INDEX DES COMMANDES — UNE lecture, ~25 Ko, au lieu de 1,7 Mo en douze appels.
// Le poste garde les 1100 commandes dans son cache local ; d'un rafraîchissement à
// l'autre, ce qui change c'est une poignée de lignes. L'index donne pour chaque
// commande son id et une EMPREINTE de sa ligne : le client ne redemande ensuite que
// les lignes dont l'empreinte a bougé (action=getCommandes&ids=…). Deux appels là
// où il en fallait douze — c'est la chaîne de douze qui cassait (une page en
// échec, « Invocations simultanées trop nombreuses » ou page HTML de /macros/echo,
// et tout ce qui suivait manquait à l'écran).
// L'ordre de l'index = ordre de la feuille = numérotation stable CMD-NNN (seq).
function _cellSig_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? '' : String(v.getTime());
  }
  return String(v);
}

// djb2 en base 36, suffixé de la longueur : deux lignes différentes qui donneraient
// le même hash devraient aussi avoir exactement la même longueur.
function _hash32_(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) & 0x7fffffff;
  return h.toString(36) + '-' + s.length.toString(36);
}

// Empreinte des lignes d'une commande (plusieurs si l'id est en doublon), dans
// l'ordre de la feuille — l'index et la lecture complète doivent tomber sur la
// même valeur, sinon la commande serait redemandée à chaque passage.
function _rowsSig_(rws) {
  let brut = '';
  for (let i = 0; i < rws.length; i++) {
    const r = rws[i] || [];
    for (let c = 0; c < r.length; c++) brut += _cellSig_(r[c]) + '\u0001';
  }
  return _hash32_(brut);
}

function handleGetCommandesIndex(data) {
  const sh = getSS().getSheetByName(SHEET_COMMANDES);
  if (!sh) return { ok:true, index:[], total:0 };
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 3) return { ok:true, index:[], total:0 };
  // Ancien format (colonne 3 = Fournisseur) — même garde que handleGetCommandes
  if (String(sh.getRange(1, 3).getValue() || '').toLowerCase() === 'fournisseur') {
    return { ok:true, index:[], total:0 };
  }
  const nCols = Math.min(lastCol, 35);   // col 35 = Rang_Prod, la dernière lue
  const rows = sh.getRange(2, 1, lastRow - 1, nCols).getValues();
  const pos = {}, out = [];
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    const id = String(rows[i][0]);
    // Un id en doublon (collision inter-postes) : les deux lignes comptent dans
    // l'empreinte, comme les deux lignes comptent dans _commandeFromRows_.
    if (pos[id] === undefined) { pos[id] = out.length; out.push([id, [rows[i]]]); }
    else out[pos[id]][1].push(rows[i]);
  }
  for (let k = 0; k < out.length; k++) out[k][1] = _rowsSig_(out[k][1]);
  return { ok:true, index: out, total: out.length };
}

// Détecte les cellules en erreur (#ERROR!, #REF!…) de la feuille Commandes + leur formule
// (lecture seule — sert à comprendre la source avant de corriger). Route ?action=diagCommandeErrors
var _CELL_ERR_RE_ = /^#(ERROR!|REF!|N\/A|VALUE!|NAME\?|DIV\/0!|NUM!|NULL!)/;
function diagCommandeErrors() {
  const sh = getSS().getSheetByName(SHEET_COMMANDES);
  if (!sh) return { ok:false, error:'Feuille Commandes introuvable' };
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 2) return { ok:true, count:0, cells:[] };
  const vals = sh.getRange(1,1,lastRow,lastCol).getValues();
  const fmls = sh.getRange(1,1,lastRow,lastCol).getFormulas();
  const out = [];
  for (let r = 1; r < lastRow; r++) {
    for (let c = 0; c < lastCol; c++) {
      const v = vals[r][c];
      if (typeof v === 'string' && _CELL_ERR_RE_.test(v)) {
        out.push({ row:r+1, col:c+1, id:vals[r][0], display:v, formula:fmls[r][c] || '' });
      }
    }
  }
  return { ok:true, count:out.length, cells:out.slice(0,200) };
}

// Corrige les cellules en erreur : récupère la valeur depuis la formule (=261… -> 261…),
// force le format TEXTE pour éviter une ré-interprétation en formule, sinon vide la cellule.
// Route ?action=fixCommandeErrors (idempotente). ⚠️ backup conseillé (?action=runBackupNow).
function fixCommandeErrors() {
  const sh = getSS().getSheetByName(SHEET_COMMANDES);
  if (!sh) return { ok:false, error:'Feuille Commandes introuvable' };
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 2) return { ok:true, fixed:0, report:[] };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const vals = sh.getRange(1,1,lastRow,lastCol).getValues();
    const fmls = sh.getRange(1,1,lastRow,lastCol).getFormulas();
    let fixed = 0; const report = [];
    for (let r = 1; r < lastRow; r++) {
      for (let c = 0; c < lastCol; c++) {
        const v = vals[r][c];
        if (typeof v !== 'string' || !_CELL_ERR_RE_.test(v)) continue;
        // getFormulas renvoie le texte saisi avec son préfixe (ex. "+261 34…").
        // On garde +/-/@ (légitimes dans un n° de tél / email) et on ne retire que le "=".
        const f = fmls[r][c] || '';
        const recovered = !f ? '' : (f.charAt(0) === '=' ? f.slice(1) : f);
        const cell = sh.getRange(r+1, c+1);
        cell.setNumberFormat('@'); // texte → "=…" n'est plus interprété comme formule
        cell.setValue(recovered);
        report.push({ row:r+1, col:c+1, id:vals[r][0], was:v, now:recovered });
        fixed++;
      }
    }
    return { ok:true, fixed, report:report.slice(0,200) };
  } finally { try { lock.releaseLock(); } catch(e) {} }
}

// Migration unique : rend uniques les ids de commandes en double (collisions inter-postes)
function migrateCommandeIds() {
  const sh = getSS().getSheetByName(SHEET_COMMANDES);
  if (!sh) return { ok:false, error:'Feuille Commandes introuvable' };
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return { ok:true, fixed:0, total:0 };
  const idCells = sh.getRange(2, 1, lastRow - 1, 1).getValues();
  const seen = {};
  let fixed = 0;
  const stamp = Date.now();
  for (let i = 0; i < idCells.length; i++) {
    const id = String(idCells[i][0] || '').trim();
    if (!id) continue;
    if (seen[id]) {
      const newId = 'CMD' + stamp + '-' + (i + 2) + '-' + Math.floor(Math.random() * 10000);
      sh.getRange(i + 2, 1).setValue(newId);
      seen[newId] = true;
      fixed++;
    } else {
      seen[id] = true;
    }
  }
  return { ok:true, fixed:fixed, total:idCells.length };
}

// Migration : supprime les lignes de dossiers EN DOUBLE (même source commande/réservation),
// héritées des anciens ids basés sur la date. Conserve le dossier le plus avancé (progression
// max) et RE-POINTE d'abord les tâches vers lui (aucune perte). Idempotente.
// Route GET ?action=migrateDedupDossiers. ⚠️ Faire un backup avant (?action=runBackupNow).
function migrateDedupDossiers() {
  const ss  = getSS();
  const shD = ss.getSheetByName(SHEET_DOSSIERS);
  if (!shD) return { ok:false, error:'Feuille Dossiers introuvable' };
  const lastRow = shD.getLastRow();
  if (lastRow < 2) return { ok:true, removed:0, total:0 };

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const rows = shD.getDataRange().getValues(); // [0] = en-tête

    // Clé d'identité de la source d'une ligne dossier (col 11 = SourceVente)
    function srcKey(r) {
      const sv = String(r[10] || '');
      let m = sv.match(/Commande\s*#?\s*(\S+)/i);    if (m) return 'commande:' + m[1];
      m = sv.match(/R[ée]servation\s*#?\s*(\S+)/i);  if (m) return 'reservation:' + m[1];
      return null; // pas de source identifiable (ventes comptant, manuel…) → ne pas toucher
    }

    const groups = {};
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r[0]) continue;
      const k = srcKey(r);
      if (!k) continue;
      (groups[k] = groups[k] || []).push({ row: i + 1, id: String(r[0]), prog: Number(r[6]) || 0 });
    }

    const remap = {};        // id supprimé → id conservé
    const rowsToDelete = [];  // numéros de ligne (base 1)
    Object.keys(groups).forEach(function(k) {
      const g = groups[k];
      if (g.length < 2) return;
      let keep = g[0];
      g.forEach(function(x) { if (x.prog > keep.prog) keep = x; });
      g.forEach(function(x) {
        if (x.row === keep.row) return;
        remap[x.id] = keep.id;
        rowsToDelete.push(x.row);
      });
    });

    if (!rowsToDelete.length) return { ok:true, removed:0, total:lastRow - 1, remapped:0 };

    // 1) Re-pointer les tâches (col 2 = DossierID) vers le dossier conservé
    let tachesRepointed = 0;
    const shT = ss.getSheetByName(SHEET_TACHES);
    if (shT && shT.getLastRow() > 1) {
      const tRange = shT.getRange(2, 2, shT.getLastRow() - 1, 1);
      const tVals  = tRange.getValues();
      let changed = false;
      for (let i = 0; i < tVals.length; i++) {
        const cur = String(tVals[i][0] || '');
        if (remap[cur]) { tVals[i][0] = remap[cur]; changed = true; tachesRepointed++; }
      }
      if (changed) tRange.setValues(tVals);
    }

    // 2) Supprimer les lignes en double (du bas vers le haut pour préserver les indices)
    rowsToDelete.sort(function(a, b) { return b - a; }).forEach(function(rn) { shD.deleteRow(rn); });

    CacheService.getScriptCache().remove('dashboard_v1');
    return { ok:true, removed:rowsToDelete.length, total:lastRow - 1, remapped:tachesRepointed, groupes:Object.keys(remap).length };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// Champs numériques ne devant jamais être négatifs (montants, quantités).
const MONTANTS_NON_NEGATIFS_ = ['fraisLivraison', 'subtotal', 'remise', 'total', 'accompte', 'restant'];
function _validerMontantsPositifs_(obj) {
  for (const champ of MONTANTS_NON_NEGATIFS_) {
    if (obj[champ] !== undefined && Number(obj[champ]) < 0) {
      return 'Montant invalide (' + champ + ' ne peut pas être négatif)';
    }
  }
  return null;
}

// ── A + B. Création de commande : une seule ligne, un solde calculé ────────
// Avant : aucun contrôle d'unicité du tout — un rejeu réseau créait une
// deuxième commande, avec un deuxième dossier de production et un deuxième
// acompte à réclamer. Et `Restant` était recopié tel quel depuis l'interface.
function handleAddCommande(data) {
  return _opIdem_('commande', (data && data.uid) || (data && data.commande && data.commande.id),
                  function() { return _addCommande_(data); });
}

// La date de SAISIE, pas celle de l'écriture. Une commande remontée par la file
// de reprise — poste hors ligne, ou commande jamais écrite et renvoyée des jours
// plus tard — était horodatée à l'instant de son arrivée. Le 11 décembre 2026,
// sept commandes sont ainsi remontées, dont plusieurs saisies le 9 : elles
// gonflaient le chiffre du 11 et vidaient celui de leur vraie journée.
//
// On ne suit la date du poste que si elle est plausible, car une horloge de
// poste peut être fausse :
//   - écrite en ISO 8601, la seule forme que le poste émet (`toISOString`).
//     Une date « 11/12/2026 » serait lue à l'américaine et donnerait novembre ;
//   - pas dans le futur de plus d'un jour (poste en avance, fuseau) ;
//   - pas antérieure au 1er janvier 2020 (horloge jamais réglée).
// Hors de ces bornes, l'heure du serveur reste la référence : on préfère une
// date d'écriture à une date fausse.
function _dateSaisie_(brut, now, tz) {
  if (typeof brut === 'string' && /^\d{4}-\d{2}-\d{2}([T ]|$)/.test(brut)) {
    const d = new Date(brut);
    const MINI = Date.UTC(2020, 0, 1);          // avant : horloge jamais réglée
    const MAXI = now.getTime() + 86400000;      // après : poste en avance
    // Comparer des horodatages, jamais getFullYear() : celui-ci lit l'heure
    // LOCALE du script, et le 31/12/2019 en UTC passerait pour 2020 à Antananarivo.
    if (d && !isNaN(d.getTime()) && d.getTime() >= MINI && d.getTime() <= MAXI) {
      return Utilities.formatDate(d, tz, 'dd/MM/yyyy HH:mm');
    }
  }
  return Utilities.formatDate(now, tz, 'dd/MM/yyyy HH:mm');
}

// ── REDRESSEMENT DES DATES DE SAISIE ───────────────────────────────
// Avant `_dateSaisie_`, le serveur horodatait chaque ligne à l'instant de son
// ÉCRITURE. Une commande remontée par la file de reprise arrivait donc datée du
// jour de son retour. Le 11 décembre 2026, six commandes se sont retrouvées
// datées de ce jour alors qu'elles avaient été saisies du 20 octobre au
// 9 décembre : 30 016 700 Ar portés sur la mauvaise journée.
//
// La vérité vient du NUMÉRO DE DOSSIER, « CMD-AAMMJJ-HHMMSS », fabriqué à la
// création du dossier, donc au moment de la saisie, et jamais réécrit depuis.
// L'action ne corrige donc pas une liste figée : elle recalcule l'écart, ce qui
// la rend juste par construction et réutilisable si le cas se représentait.
//
// Trois garde-fous, parce qu'elle écrit dans la comptabilité de la boutique :
//   1. elle ne recule QUE dans le temps. Une commande remontée est forcément
//      plus ancienne que son écriture ; avancer une date signalerait autre
//      chose, et on s'abstient plutôt que de deviner ;
//   2. elle n'agit que si le JOUR diffère, pas pour quelques minutes d'écart ;
//   3. elle ne fait RIEN sans `appliquer:true`. Par défaut elle rend le plan,
//      ce qui permet de le lire avant de l'exécuter.
// Elle est idempotente : une fois la date juste, l'écart disparaît et le second
// passage ne trouve plus rien. Chaque correction est journalisée.
function handleCorrigerDatesSaisie(data) {
  const appliquer = !!(data && data.appliquer === true);
  const MAX = 200;
  return _lockedCall_(function() {
    const ss  = getSS();
    const shC = ss.getSheetByName(SHEET_COMMANDES);
    const shD = ss.getSheetByName(SHEET_DOSSIERS);
    if (!shC || !shD) return { ok:false, error:'Feuille Commandes ou Dossiers introuvable' };

    // 1) la date de saisie, lue dans le numéro de chaque dossier
    const vrai = {};
    const lastD = shD.getLastRow();
    if (lastD >= 2) {
      const rowsD = shD.getRange(2, 1, lastD - 1, 11).getValues();
      for (var i = 0; i < rowsD.length; i++) {
        const num = String(rowsD[i][1] || '');
        const src = String(rowsD[i][10] || '');
        const m = num.match(/^CMD-(\d{2})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/);
        const c = src.match(/Commande\s*#\s*(\S+)/);
        if (!m || !c) continue;
        vrai[c[1]] = new Date(2000 + Number(m[1]), Number(m[2]) - 1, Number(m[3]),
                              Number(m[4]), Number(m[5]), Number(m[6]));
      }
    }

    // 2) les lignes dont la date contredit celle du dossier
    const lastC = shC.getLastRow();
    if (lastC < 2) return { ok:true, appliquer:appliquer, corrections:[], total:0 };
    const rowsC = shC.getRange(2, 1, lastC - 1, 2).getValues();
    const jour  = function(d) { return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate(); };
    const plan  = [];
    for (var k = 0; k < rowsC.length && plan.length < MAX; k++) {
      const id = String(rowsC[k][0] || '');
      if (!id) continue;
      const actuelle = rowsC[k][1];
      const attendue = vrai[id];
      if (!attendue || !(actuelle instanceof Date) || isNaN(actuelle.getTime())) continue;
      if (jour(actuelle) === jour(attendue)) continue;        // même journée : rien à faire
      if (attendue.getTime() >= actuelle.getTime()) continue; // on ne recule que dans le temps
      plan.push({ ligne: k + 2, id: id,
                  de:   Utilities.formatDate(actuelle, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'),
                  vers: Utilities.formatDate(attendue, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') });
    }

    if (!appliquer) return { ok:true, appliquer:false, corrections:plan, total:plan.length };

    // 3) écrire une vraie Date, jamais une chaîne : une chaîne « 09/12/2026 »
    //    serait relue selon la langue du classeur et pourrait donner septembre.
    for (var j = 0; j < plan.length; j++) {
      shC.getRange(plan[j].ligne, 2).setValue(vrai[plan[j].id]);
      _logAction_('DATE_SAISIE_CORRIGEE', (data && data.operateur) || 'maintenance',
                  plan[j].id + ' : ' + plan[j].de + ' -> ' + plan[j].vers);
    }
    SpreadsheetApp.flush();
    return { ok:true, appliquer:true, corrections:plan, total:plan.length };
  });
}

function _addCommande_(data) {
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_COMMANDES);
  if (!sh) return { ok:false, error:'Feuille Commandes introuvable' };
  const c = data.commande;
  if (!c) return { ok:false, error:'Commande invalide' };
  const errMontant = _validerMontantsPositifs_(c || {});
  if (errMontant) return { ok:false, error: errMontant };
  const now = new Date();
  const tz  = Session.getScriptTimeZone();
  const id  = c.id ? String(c.id) : ('CMD' + now.getTime());
  const dateStr = _dateSaisie_(c.date, now, tz);
  const items   = Array.isArray(c.items) ? c.items : [];
  // Sérialiser les articles en une seule cellule : "nom×qty@prix|..."
  const articlesStr = items.map(i => `${i.name||'?'}×${i.qty||1}@${i.price||0}`).join('|');
  // Personnalisation PAR article, alignée par index (col 30, JSON) — texte libre,
  // stocké à part de la colonne Articles délimitée (× @ |) pour rester robuste.
  const persoStr = JSON.stringify(items.map(i => String(i.perso || '')));
  // Garantir assez de colonnes (30 : … 28=Finalisé_Par_User, 29=Finalisé_Par_Label, 30=PersoItems)
  const _need = 30 - sh.getMaxColumns();
  if (_need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), _need);
  // col 31 = UID du geste, col 32..34 = traçabilité de la clôture (cf. E)
  _ensureTailCols_(sh, 31, ['UID','Cloture_Motif','Cloture_Reste','Cloture_Par','Rang_Prod']);

  // Unicité : l'ID de commande est déjà unique par construction (CMD + horodatage)
  // — s'il existe, c'est le MÊME geste rejoué, pas une nouvelle commande.
  const uid = String((data && data.uid) || '');
  if (_findRow_(sh, 1, id) || (uid && _findRow_(sh, 31, uid))) {
    return { ok:true, id:id, dedup:true };
  }

  // B : le solde est CALCULÉ, pas reçu. À la création, les seuls versements
  // connus sont l'acompte annoncé et, s'il a déjà été journalisé (encaissement
  // envoyé avant la commande par la file hors ligne), ce que dit le journal.
  const _r = _resteCommande_(ss, id, c.total, c.accompte, null);

  sh.appendRow([
    id, dateStr, c.caissier||'',
    c.clientName||'', c.clientContact||'',
    articlesStr,
    c.deliveryMode||'retrait', c.adresseLivraison||'',
    Number(c.fraisLivraison)||0, c.dateLivraison||'',
    Number(c.subtotal)||0, Number(c.remise)||0,
    Number(c.total)||0, _r.encaisse, _r.reste,
    c.depositMethod||'', c.depositProvider||'', c.depositRef||'',
    c.notes||'',
    'En attente', '', '',
    c.dateLivraisonProd||'',
    c.dateBAT||'',
    JSON.stringify(Array.isArray(c.attachments) ? c.attachments : []),
    c.remarque||'',   // col 26 = Remarque (finance)
    JSON.stringify(Array.isArray(c.poles) ? c.poles : []),   // col 27 = Poles (pôles atelier)
    c.finaliseParUser||'',    // col 28 = qui a finalisé (username)
    c.finaliseParLabel||'',   // col 29 = qui a finalisé (libellé)
    persoStr,                 // col 30 = PersoItems (JSON, personnalisation par article)
    uid                       // col 31 = UID du geste (contrôle d'unicité)
  ]);
  // Forcer nom + contact en TEXTE (un contact "+261 34…" serait sinon évalué en formule → #ERROR!)
  const _row = sh.getLastRow();
  _setTextCell_(sh, _row, 4, c.clientName||'');
  _setTextCell_(sh, _row, 5, c.clientContact||'');
  _logAction_('COMMANDE_CREATE', c.caissier || 'caissier',
    'CMD #' + id + ' — ' + (c.clientName || 'client') + ' — ' + (Number(c.total)||0) + ' Ar');
  return { ok:true, id, accompte:_r.encaisse, restant:_r.reste };
}

// Écrit une valeur en cellule TEXTE (format @) → un libellé commençant par "+", "=",
// "-" ou "@" (ex. numéro "+261 34…") n'est plus interprété comme une formule par Sheets.
function _setTextCell_(sh, row, col, val) {
  const cell = sh.getRange(row, col);
  cell.setNumberFormat('@');
  cell.setValue(val == null ? '' : String(val));
}

// ── E. LA CLÔTURE EST CONTRÔLÉE PAR LE SERVEUR ─────────────
// Avant : le serveur écrivait le statut que l'interface lui transmettait, sans
// jamais vérifier qu'il était légitime. N'importe quel appel — rejeu de file
// hors ligne, écran resté ouvert sur des données périmées, requête forgée —
// pouvait donc clore une commande, ou en rouvrir une close.
//
// Ce qui est contrôlé ICI, et non plus côté interface :
//   1. La commande existe et n'est pas annulée.
//   2. Clore exige une identité (qui finalise) — une clôture anonyme n'est
//      pas auditable, donc n'a pas lieu.
//   3. Le reste dû est RECALCULÉ par le serveur. S'il n'est pas nul, la
//      clôture reste possible — « payé à la livraison » et les créances
//      assumées sont le quotidien de la boutique — mais seulement si l'appel
//      le déclare explicitement (`resteAssume`) et laisse un motif. Le solde
//      réel est inscrit à côté : une créance clôturée reste lisible comme telle.
//   4. Rouvrir une commande close (repasser en attente) est réservé à un appel
//      qui l'assume, avec motif, et laisse une trace au journal.
// Un appel refusé renvoie une erreur explicite : l'interface ne peut plus
// croire qu'elle a clos ce que le serveur a écarté.
function _clotureGuard_(ss, sh, row, data, rawStatus) {
  // 'pending' est normalisé en 'En attente' — la valeur qu'écrit la création.
  // Laisser passer le mot anglais inscrivait deux libellés pour un seul état.
  const cible = rawStatus === 'completed' ? 'Terminée'
              : rawStatus === 'cancelled' ? 'Annulée'
              : (rawStatus === 'pending' || rawStatus === 'En attente') ? 'En attente'
              : String(rawStatus || '');
  if (!cible) return { ok:true, statut:'' };
  if (['Terminée','Annulée','En attente'].indexOf(cible) < 0) {
    return { ok:false, error:'Statut de commande inconnu : ' + cible };
  }

  const id      = String(sh.getRange(row, 1).getValue());
  const courant = String(sh.getRange(row, 20).getValue() || '');

  // Annuler reste toujours permis : c'est la marche arrière, pas un engagement.
  if (cible === 'Annulée') return { ok:true, statut:cible };

  // Rétablir une commande annulée la remet en attente : ce n'est pas une
  // clôture, rien à contrôler. Seule la CLÔTURE d'une commande annulée est
  // absurde — on ne solde pas une vente qui n'a plus lieu.
  if (courant === 'Annulée') {
    if (cible === 'Terminée') return { ok:false, error:'Commande annulée : elle ne peut pas être clôturée' };
    return { ok:true, statut:cible };
  }

  // Rejeu d'une clôture déjà faite : idempotent, pas une erreur.
  if (cible === 'Terminée' && courant === 'Terminée') return { ok:true, statut:'', dejaClos:true };

  // Réouverture d'une commande close.
  if (cible !== 'Terminée' && courant === 'Terminée') {
    if (!data.reouvertureAssumee || !String(data.motif || '').trim()) {
      return { ok:false, error:'Commande déjà clôturée : la réouverture exige un motif explicite' };
    }
    _logAction_('COMMANDE_REOUVERTURE', data.finaliseParUser || data.by || 'inconnu',
      'CMD #' + id + ' — motif : ' + String(data.motif).trim());
    return { ok:true, statut:cible };
  }

  // Clôture.
  const qui = String(data.finaliseParUser || data.finaliseParLabel || data.by || '').trim();
  if (!qui) return { ok:false, error:'Clôture refusée : opérateur responsable non transmis' };

  const total = Number(data.total !== undefined ? data.total : sh.getRange(row, 13).getValue()) || 0;
  if (!(total > 0)) return { ok:false, error:'Clôture refusée : total de la commande nul' };

  const r = _resteCommande_(ss, id, total, sh.getRange(row, 14).getValue(), null);
  if (r.reste > CLOTURE_TOL_ && !data.resteAssume) {
    return { ok:false, resteDu:r.reste, encaisse:r.encaisse,
      error:'Clôture refusée : reste à percevoir ' + r.reste +
            ' Ar (encaissé ' + r.encaisse + ' Ar sur ' + total + ' Ar). ' +
            'Encaissez le solde, ou assumez la créance avec un motif.' };
  }
  if (r.reste > CLOTURE_TOL_ && !String(data.motif || '').trim()) {
    return { ok:false, resteDu:r.reste,
      error:'Créance assumée : un motif est obligatoire (reste ' + r.reste + ' Ar)' };
  }
  return { ok:true, statut:cible, reste:r.reste, motif:String(data.motif || '').trim(), par:qui };
}

function handleUpdateCommande(data) {
  return _opIdem_('cmdupd', data && data.uid, function() { return _updateCommande_(data); });
}

function _updateCommande_(data) {
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_COMMANDES);
  if (!sh) return { ok:false, error:'Feuille Commandes introuvable' };
  const errMontant = _validerMontantsPositifs_(data || {});
  if (errMontant) return { ok:false, error: errMontant };
  _ensureTailCols_(sh, 31, ['UID','Cloture_Motif','Cloture_Reste','Cloture_Par','Rang_Prod']);
  // LECTURE BORNÉE À LA COLONNE DES ID. Cette lecture ne servait qu'à UNE chose :
  // trouver la ligne qui porte `data.id`. Tout le reste de la mise à jour écrit par
  // `sh.getRange(ligne, …)` et ne relit jamais la table chargée. La feuille
  // ENTIÈRE était donc relue — 33 000 cellules pour 1122 commandes — à chaque
  // modification de commande : c'est le même coût que la lecture de la page
  // Commandes avant 830cfd8, et il alimente les refus « Invocations simultanées
  // trop nombreuses : Feuilles de calcul » du script. Une colonne suffit.
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return { ok:false, error:'Commande introuvable' };
  const ids = sh.getRange(2, 1, lastRow - 1, 1).getValues();
  const rawStatus = data.statut || data.status;
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) !== String(data.id)) continue;
    const ligne = i + 2;                 // n° de ligne dans la feuille

    // E : le serveur arbitre le statut, il ne le recopie pas.
    const g = _clotureGuard_(ss, sh, ligne, data, rawStatus);
    if (!g.ok) return g;
    const sheetStatut = g.statut;

    if (sheetStatut) {
      sh.getRange(ligne, 20).setValue(sheetStatut);
      if (sheetStatut === 'Terminée') {
        sh.getRange(ligne, 32).setValue(g.motif || '');
        sh.getRange(ligne, 33).setValue(Number(g.reste) || 0);
        sh.getRange(ligne, 34).setValue(g.par || '');
        _logAction_((Number(g.reste) || 0) > CLOTURE_TOL_ ? 'COMMANDE_CLOTURE_CREANCE' : 'COMMANDE_CLOTURE',
          g.par || 'inconnu',
          'CMD #' + String(data.id) + ' — reste ' + (Number(g.reste) || 0) + ' Ar' +
          (g.motif ? ' — ' + g.motif : ''));
      }
    }
    if (data.dateFinalisation) sh.getRange(ligne, 21).setValue(data.dateFinalisation);
    if (data.saleId)           sh.getRange(ligne, 22).setValue(String(data.saleId));
    if (data.adresseLivraison !== undefined) sh.getRange(ligne, 8).setValue(data.adresseLivraison); // col H = Adresse_Livraison
    if (data.deliveryMode !== undefined)     sh.getRange(ligne, 7).setValue(data.deliveryMode);     // col G = Mode_Livraison
    if (data.dateLivraison !== undefined)     sh.getRange(ligne, 10).setValue(data.dateLivraison);     // col J = Date_Livraison (client)
    if (data.dateLivraisonProd !== undefined) sh.getRange(ligne, 23).setValue(data.dateLivraisonProd); // col W = Date_Livraison_Prod
    // col AI = Rang_Prod : rang de passage dans la journée de production. Écrit par
    // « Travaux du jour ». Un rang sans date n'a pas de sens, mais on ne l'efface
    // pas d'office : retirer une commande du jour puis la replacer doit lui rendre
    // sa place, pas la renvoyer en fin de file.
    if (data.rangProd !== undefined) sh.getRange(ligne, 35).setValue(Number(data.rangProd) || 0);
    if (data.dateBAT !== undefined)           sh.getRange(ligne, 24).setValue(data.dateBAT);           // col X = Date_BAT
    if (data.fraisLivraison !== undefined)   sh.getRange(ligne, 9).setValue(Number(data.fraisLivraison)||0);  // col I = Frais_Livraison
    if (data.subtotal !== undefined)         sh.getRange(ligne, 11).setValue(Number(data.subtotal)||0);       // col K = Sous_Total
    if (data.total !== undefined)            sh.getRange(ligne, 13).setValue(Number(data.total)||0);          // col M = Total
    // col O = Restant : PLUS JAMAIS écrit depuis le client (cf. B). `data.restant`
    // est ignoré ; le solde est recalculé en fin de mise à jour d'après le total
    // et le journal des encaissements.
    if (data.items !== undefined) {                                                          // col F = Articles ("nom×qty@prix|…")
      const _its  = Array.isArray(data.items) ? data.items : [];
      const _arts = _its
        .map(it => `${it.name||'?'}×${Math.round(Number(it.qty)||1)}@${Math.round(Number(it.price)||0)}`).join('|');
      sh.getRange(ligne, 6).setValue(_arts);
      // Personnalisation par article (col 30, JSON aligné par index) maintenue en phase
      const _needP = 30 - sh.getMaxColumns();
      if (_needP > 0) sh.insertColumnsAfter(sh.getMaxColumns(), _needP);
      sh.getRange(ligne, 30).setValue(JSON.stringify(_its.map(it => String(it.perso || ''))));
    }
    if (data.clientName !== undefined)       _setTextCell_(sh, ligne, 4, data.clientName);    // col D = Client_Nom (texte)
    if (data.clientContact !== undefined)    _setTextCell_(sh, ligne, 5, data.clientContact); // col E = Client_Contact (texte : évite #ERROR! sur "+261…")
    if (data.remise !== undefined)           sh.getRange(ligne, 12).setValue(Number(data.remise)||0);   // col L = Remise
    // col N = Accompte : recalculé avec le reste (c'est le MÊME calcul, deux faces
    // d'un seul résultat). On n'accepte `data.accompte` que pour une commande
    // dont aucun encaissement n'est journalisé (reprise de données anciennes).
    if (data.accompte !== undefined && !_aEncaissements_(ss, String(data.id), null)) {
      sh.getRange(ligne, 14).setValue(Number(data.accompte)||0);
    }
    if (data.depositMethod !== undefined)    sh.getRange(ligne, 16).setValue(data.depositMethod);  // col P = Mode_Paiement (acompte)
    if (data.depositProvider !== undefined)  _setTextCell_(sh, ligne, 17, data.depositProvider);   // col Q = Opérateur Mobile Money — texte
    if (data.depositRef !== undefined)       _setTextCell_(sh, ligne, 18, data.depositRef);        // col R = Réf paiement (Mobile Money) — texte
    if (data.notes !== undefined)            sh.getRange(ligne, 19).setValue(data.notes);        // col S = Notes
    if (data.attachments !== undefined) {                                                      // col Y = Pièces_Jointes (JSON)
      const need = 25 - sh.getMaxColumns();
      if (need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), need);
      sh.getRange(ligne, 25).setValue(JSON.stringify(Array.isArray(data.attachments) ? data.attachments : []));
    }
    if (data.remarque !== undefined) {                                                         // col 26 = Remarque (finance)
      const need = 26 - sh.getMaxColumns();
      if (need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), need);
      sh.getRange(ligne, 26).setValue(String(data.remarque || ''));
    }
    if (data.poles !== undefined) {                                                            // col 27 = Poles (pôles atelier)
      const need = 27 - sh.getMaxColumns();
      if (need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), need);
      sh.getRange(ligne, 27).setValue(JSON.stringify(Array.isArray(data.poles) ? data.poles : []));
    }
    if (data.finaliseParUser !== undefined) {                                                  // col 28 = qui a finalisé (username)
      const need = 28 - sh.getMaxColumns();
      if (need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), need);
      sh.getRange(ligne, 28).setValue(String(data.finaliseParUser || ''));
    }
    if (data.finaliseParLabel !== undefined) {                                                 // col 29 = qui a finalisé (libellé)
      const need = 29 - sh.getMaxColumns();
      if (need > 0) sh.insertColumnsAfter(sh.getMaxColumns(), need);
      sh.getRange(ligne, 29).setValue(String(data.finaliseParLabel || ''));
    }
    // B : le solde découle du total et des encaissements vérifiés — toujours,
    // et quel que soit le champ que la mise à jour vient de toucher.
    var solde = _majResteCommande_(ss, String(data.id), ligne, null);
    // Une seule ligne par commande : on sort à la première trouvée, comme
    // handleGetCommandes qui ne retient lui aussi que la première occurrence.
    return { ok:true, accompte: solde ? solde.encaisse : null,
             restant: solde ? solde.reste : null, statut: sheetStatut || undefined };
  }
  return { ok:false, error:'Commande introuvable' };
}

// ── B (reprise) — REMETTRE TOUS LES SOLDES D'APLOMB ────────
// Les commandes déjà en feuille portent un `Restant` écrit par l'interface, à
// une date où il était juste. Depuis, des encaissements sont arrivés, des
// totaux ont bougé, et la file hors ligne a rejoué des écritures. Cette route
// recalcule TOUT d'après le journal, en un passage, et dit ce qu'elle a changé
// — sans rien supprimer : les écarts constatés sont une information, et les
// encaissements légitimes dont les ID se répètent d'un caissier à l'autre
// restent intacts (seul le couple ID + caissier identifie une écriture).
// Route : ?action=recalcRestes  (ajouter &dry=1 pour ne rien écrire et juste voir)
// Les deux sens de correction ne se valent PAS, et la simulation sur les
// données réelles l'a montré sans ambiguïté :
//
//   • BAISSER une créance s'appuie sur une PREUVE : le journal porte des
//     versements que la colonne Restant ignorait. On cesse de réclamer de
//     l'argent dont on a la trace. Aucun risque.
//   • AUGMENTER une créance s'appuie sur une ABSENCE : le journal ne montre pas
//     le solde. Or c'est exactement la signature de la panne qu'on corrige —
//     une écriture d'encaissement perdue en route. Sur les 31 cas constatés,
//     29 portaient une facture émise : le client avait payé, et seul l'appel
//     serveur s'était perdu. Les rouvrir aurait relancé des clients à jour.
//
// Par défaut on ne corrige donc QUE dans le sens sûr. `sens=tous` force les
// deux, et doit rester un geste délibéré, après examen des cas signalés.
function handleRecalcRestes(data) {
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_COMMANDES);
  if (!sh) return { ok:false, error:'Feuille Commandes introuvable' };
  const dry  = String((data && data.dry) || '') === '1';
  const sens = String((data && data.sens) || 'baisse').toLowerCase();
  if (['baisse','tous'].indexOf(sens) < 0) {
    return { ok:false, error:"sens attendu : 'baisse' (sûr, défaut) ou 'tous'" };
  }
  const last = sh.getLastRow();
  if (last < 2) return { ok:true, examinees:0, corrigees:0, ecarts:[] };

  const index = _encaisseParRef_(ss, 'commande');   // un seul passage du journal
  const bloc  = sh.getRange(2, 1, last - 1, 15).getValues();
  const corriges = [], signales = [];
  const sorties = [];

  for (let i = 0; i < bloc.length; i++) {
    const id = String(bloc[i][0] || '');
    if (!id) { sorties.push([bloc[i][13], bloc[i][14]]); continue; }
    const total    = Number(bloc[i][12]) || 0;
    const accAvant = Number(bloc[i][13]) || 0;
    const resAvant = Number(bloc[i][14]) || 0;
    const r = _resteCommande_(ss, id, total, accAvant, index);
    const ecart = Math.abs(r.reste - resAvant) > CLOTURE_TOL_ ||
                  Math.abs(r.encaisse - accAvant) > CLOTURE_TOL_;
    if (!ecart) { sorties.push([accAvant, resAvant]); continue; }

    const fiche = { id:id, total:total, accompteAvant:accAvant, accompteApres:r.encaisse,
                    resteAvant:resAvant, resteApres:r.reste, delta:r.reste - resAvant,
                    statut:String(bloc[i][19] || ''), facture:String(bloc[i][21] || '') };
    // Le sens sûr : la créance diminue (ou l'acompte constaté augmente).
    if (r.reste <= resAvant + CLOTURE_TOL_ || sens === 'tous') {
      corriges.push(fiche);
      sorties.push([r.encaisse, r.reste]);
    } else {
      // On NE TOUCHE PAS : on signale, pour examen à la main.
      signales.push(fiche);
      sorties.push([accAvant, resAvant]);
    }
  }
  if (!dry && sorties.length) sh.getRange(2, 14, sorties.length, 2).setValues(sorties);

  const sommeC = corriges.reduce(function(s, e) { return s + Math.abs(e.delta); }, 0);
  const sommeS = signales.reduce(function(s, e) { return s + Math.abs(e.delta); }, 0);
  _logAction_(dry ? 'RECALC_RESTES_SIMULATION' : 'RECALC_RESTES', (data && data.by) || 'admin',
    bloc.length + ' commandes — ' + corriges.length + ' corrigée(s) (' + sommeC + ' Ar) — '
    + signales.length + ' signalée(s) non modifiée(s) (' + sommeS + ' Ar) — sens ' + sens);
  return { ok:true, dry:dry, sens:sens, examinees:bloc.length,
           corrigees:corriges.length, montantCorrige:sommeC,
           signalees:signales.length, montantSignale:sommeS,
           // Les commandes dont le recalcul AUGMENTERAIT la dette : à vérifier
           // une par une avant d'y toucher, jamais en masse.
           aVerifier:signales.slice(0, 200), ecarts:corriges.slice(0, 200) };
}

// ============================================================
// DOSSIERS PRODUCTION
// ============================================================
function handleGetDossiers(data) {
  const sh = getSS().getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:true, dossiers:[] };

  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:true, dossiers:[] };

  const LIMIT  = Number((data && data.limit)) || 300;
  const start  = Math.max(2, lastRow - LIMIT + 1);
  const nRows  = lastRow - start + 1;
  // 12 colonnes historiques + les 2 du « client prévenu » et les états manuels
  // d'étapes quand le classeur les a déjà.
  const nCols  = Math.max(12, Math.min(sh.getLastColumn(), COL_URGENT));
  const rows   = sh.getRange(start, 1, nRows, nCols).getValues();

  let list   = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]; if (!r[0]) continue;
    const dc = _fmtDateFr_(r[7]);    // création : affichage dd/MM/yyyy (fuseau classeur)
    const dl = _fmtDateCell_(r[8]);  // livraison : ISO yyyy-MM-dd (harmonisé commandes/réservations)
    list.push({ id:r[0], numeroDossier:r[1], client:r[2], produit:r[3],
      quantite:Number(r[4]), statut:r[5], progression:Number(r[6]),
      dateCreation:dc, dateLivraison:dl, priorite:r[9], sourceVente:r[10], notes:r[11],
      clientPrevenuLe: _prevenuIso_(r[12]), clientPrevenuPar: r[13] ? String(r[13]) : '',
      etatsManuels: _etatsManuelsFromCell_(r[COL_ETATS_MANUELS - 1]),
      installation: _installationFromCell_(r[COL_INSTALLATION - 1]),
      annulation:   _annulationFromCell_(r[COL_ANNULATION - 1]),
      urgent:       _urgentFromCell_(r[COL_URGENT - 1]) });
  }

  if (data && data.statut && data.statut !== 'TOUS') {
    list = list.filter(d => d.statut === data.statut);
  }
  return { ok:true, dossiers:list.reverse() };
}

// INDEX MAIGRE DES DOSSIERS — TOUS, sans plafond.
//
// handleGetDossiers ne renvoie que les 300 DERNIÈRES lignes, et son filtre
// `statut` s'applique APRÈS cette coupe : il ne rattrape donc rien de plus
// ancien. Mesuré sur la feuille : 2859 dossiers, dont 2449 encore ouverts.
// Couper sur l'état plutôt que sur l'ancienneté ne filtrerait que 14 % — et le
// payload complet pèse 1170 Ko en 15 s, soit exactement le mal qu'on vient de
// soigner sur les commandes.
//
// Or le client n'a pas besoin de tout. Ce qui lui manque, c'est de SAVOIR
// qu'un dossier existe, et où il en est. Quatre champs y suffisent : l'id, la
// référence lisible, le statut et la progression — cette dernière étant déjà
// calculée ici même, états manuels compris, et réécrite à chaque pointage.
// 48 octets par dossier : 135 Ko pour les 2859, en UN appel, 11 % du payload
// complet. Le reste (client, produit, notes, états manuels) ne sert qu'aux
// écrans qui listent des dossiers, et ceux-là continuent de lire les 300
// derniers en entier.
function handleGetDossiersIndex() {
  const sh = getSS().getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:true, index:[], total:0 };
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return { ok:true, index:[], total:0 };
  // Colonnes A..G seulement : Id, NumeroDossier, Client, Produit, Quantite,
  // Statut, Progression. On s'arrête à G — inutile de tirer les 18 colonnes.
  const rows = sh.getRange(2, 1, lastRow - 1, 7).getValues();
  // UNE entrée par dossier, pas par ligne. La feuille porte des ids en double
  // (12 constatés, hérités d'un import POS passé deux fois) : sans ce
  // regroupement `total` compterait des lignes et non des dossiers, et savoir
  // laquelle des deux lignes l'emporte dépendrait de l'ordre d'écrasement chez
  // le client. La DERNIÈRE ligne gagne — c'est déjà ce que résout
  // handleGetDossiers, qui renvoie la liste inversée et que le client parcourt
  // au `.find()`. L'index dit donc la même chose que le payload complet.
  const out = [], pos = {};
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    const id = String(r[0]);
    const e  = [ id, String(r[1] || ''), String(r[5] || ''), Number(r[6]) || 0 ];
    if (pos[id] === undefined) { pos[id] = out.length; out.push(e); }
    else out[pos[id]] = e;
  }
  return { ok:true, index: out, total: out.length };
}

// INDEX MAIGRE DES TÂCHES — TOUTES, sans plafond.
//
// handleGetTaches ne renvoie que les 500 DERNIÈRES lignes. Sur 4 050 tâches, un
// dossier attribué il y a plus de trois semaines n'a donc AUCUNE tâche en
// mémoire, et tout écran qui NOMME qui travaille affiche une case vide — qui se
// lit exactement comme « personne n'est attribué ». Mesuré le 23/12/2026 sur la
// feuille réelle : 122 des 246 lignes du Suivi manuel étaient dans ce cas.
//
// Le payload complet des 4 050 tâches pèse 1 347 Ko : c'est le mal qu'on vient
// de soigner sur les commandes et les dossiers. Or pour dire QUI est sur un
// dossier, trois champs suffisent — l'étape, l'opérateur, le statut — et le
// dossier les regroupe. 211 Ko au lieu de 1 347, soit 16 %.
//
// ⚠️ Groupé PAR DOSSIER, pas une entrée par tâche : l'id de dossier fait 20
// caractères et se répète 4 fois en moyenne. Sans le regroupement, l'index
// pèserait 55 Ko de plus pour la même information.
function handleGetTachesIndex() {
  const sh = getSS().getSheetByName(SHEET_TACHES);
  if (!sh) return { ok:true, index:[], total:0 };
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return { ok:true, index:[], total:0 };
  // Colonnes A..G : Id, DossierId, NumeroDossier, EtapeCode, EtapeLabel, Operateur, Statut.
  // On ne garde que DossierId (B), EtapeCode (D), Operateur (F) et Statut (G).
  const rows = sh.getRange(2, 1, lastRow - 1, 7).getValues();
  const out = [], pos = {};
  let total = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;                 // ligne vide
    const dos = String(r[1] || '');
    if (!dos) continue;                  // tâche libre, sans dossier : rien à dire ici
    const t = [ String(r[3] || ''), String(r[5] || ''), String(r[6] || '') ];
    if (pos[dos] === undefined) { pos[dos] = out.length; out.push([dos, [t]]); }
    else out[pos[dos]][1].push(t);
    total++;
  }
  return { ok:true, index: out, total: total, dossiers: out.length };
}

// ── Persistance dossier RES/CMD depuis le frontend ─────────
function handleSaveDossier(data) {
  const d  = data.dossier;
  if (!d || !d.id) return { ok:false, error:'dossier.id requis' };
  const ss  = getSS();
  const sh  = ensureSheet(ss, SHEET_DOSSIERS, DOSSIER_HEADERS);

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(6000);
    const rows = sh.getDataRange().getValues();
    // Idempotent : ne pas créer de doublon
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(d.id)) {
        return { ok:true, created:false };
      }
    }
    const now = new Date();
    sh.appendRow([
      String(d.id),
      d.numeroDossier || '',
      d.client        || '',
      d.produit       || '',
      Number(d.quantite) || 1,
      d.statut        || 'CREE',
      Number(d.progression) || 0,
      d.dateCreation  ? new Date(d.dateCreation) : now,
      d.dateLivraison ? new Date(d.dateLivraison) : '',
      d.priorite      || 'Normale',
      d.sourceVente   || '',
      d.notes         || ''
    ]);
    _logAction_('DOSSIER_CREATE', data.createdBy || 'frontend',
      String(d.id) + ' ← ' + (d.sourceVente || ''));
    CacheService.getScriptCache().remove('dashboard_v1');
    return { ok:true, created:true };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// Mise à jour ciblée d'un dossier existant (client / produit / quantité / date livraison).
// Utilisé quand un admin approuve une correction d'articles d'une commande.
function handleUpdateDossier(data) {
  const sh = getSS().getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:false, error:'Feuille Dossiers introuvable' };
  const rows = sh.getDataRange().getValues();
  let updated = false;
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) !== String(data.id)) continue;
    if (data.client        !== undefined) sh.getRange(i+1, 3).setValue(data.client);          // col C = Client
    if (data.produit       !== undefined) sh.getRange(i+1, 4).setValue(data.produit);         // col D = Produit
    if (data.quantite      !== undefined) sh.getRange(i+1, 5).setValue(Number(data.quantite)||0); // col E = Quantite
    if (data.dateLivraison !== undefined) sh.getRange(i+1, 9).setValue(data.dateLivraison);   // col I = DateLivraison
    updated = true;
  }
  if (updated) CacheService.getScriptCache().remove('dashboard_v1');
  return updated ? { ok:true } : { ok:false, error:'Dossier introuvable' };
}

// Horodatage « client prévenu » : écrit en texte, mais un classeur peut l'avoir
// converti en date (saisie manuelle, import). On rend toujours de l'ISO au frontend.
function _prevenuIso_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? '' : v.toISOString();
  }
  return String(v);
}

// Accusé « client prévenu » posé depuis le Suivi commande quand la DATE DE PRODUCTION
// d'une commande est dépassée. Il vit sur le dossier (cols M/N) et non sur le poste :
// c'est ce qui évite que deux commerciaux appellent le même client, ou qu'aucun
// n'appelle en croyant que l'autre l'a fait. `le` vide = on défait le marquage.
function handleSetClientPrevenu(data) {
  if (!data || !data.id) return { ok:false, error:'id requis' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:false, error:'Feuille Dossiers introuvable' };
  // Migration douce : les classeurs créés avant cette version n'ont que 12 colonnes.
  if (sh.getLastColumn() < 14) {
    sh.getRange(1, 13, 1, 2).setValues([['ClientPrevenuLe','ClientPrevenuPar']])
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:false, error:'Dossier introuvable' };
  const match = sh.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(String(data.id)).matchEntireCell(true).findNext();
  if (!match) return { ok:false, error:'Dossier introuvable' };
  const le  = String(data.le  || '');
  const par = String(data.par || '');
  // Format texte imposé : Sheets convertirait l'ISO en date du classeur et l'heure
  // exacte de l'appel se relirait de travers selon le fuseau.
  sh.getRange(match.getRow(), 13, 1, 2).setNumberFormat('@').setValues([[le, le ? par : '']]);
  _logAction_(le ? 'CLIENT_PREVENU' : 'CLIENT_PREVENU_ANNULE', par || 'frontend',
    'Dossier ' + data.id + (le ? ' — client prévenu du retard de production' : ' — marquage annulé'));
  CacheService.getScriptCache().remove('dashboard_v1');
  return { ok:true };
}

// Clôture administrative d'un dossier : le passe directement à LIVRE / 100 % et
// date sa livraison, MÊME si aucune tâche n'a été attribuée (le pipeline habituel
// via majProgressionDossier_ exige des tâches terminées, ce qui bloquait les
// dossiers jamais attribués). Réservé aux admins côté client ; on trace l'auteur.
function handleCloturerDossier(data) {
  if (!data.id) return { ok:false, error:'id requis' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:false, error:'Feuille Dossiers introuvable' };
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:false, error:'Dossier introuvable' };
  const match = sh.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(String(data.id)).matchEntireCell(true).findNext();
  if (!match) return { ok:false, error:'Dossier introuvable' };
  const rowNum = match.getRow();
  // Les tâches encore ouvertes sont clôturées AVEC le dossier. Sans ça la clôture ne
  // tenait pas : majProgressionDossier_ recalcule le statut d'après les tâches à chaque
  // pointage (_computeDossierProgress_), donc le premier pointage venu rouvrait le
  // dossier qu'on vient de passer à LIVRE. Un dossier sans aucune tâche n'est pas
  // concerné : prog.statut === null et majProgressionDossier_ sort sans rien écrire.
  const nbTaches = _cloreTachesDossier_(ss, data.id);
  // Même raison pour les étapes pilotées à la main : laissées « à faire », elles
  // feraient redescendre le dossier au premier recalcul de progression.
  _cloreEtatsManuels_(sh, rowNum, data.par || 'admin');
  sh.getRange(rowNum, 6, 1, 2).setValues([['LIVRE', 100]]); // col F = Statut, col G = Progression
  sh.getRange(rowNum, 9, 1, 1).setValue(new Date());        // col I = DateLivraison
  _logAction_('DOSSIER_CLOTURE', data.par || 'admin',
    'Clôture dossier ' + data.id + (data.motif ? ' — ' + data.motif : '')
    + (nbTaches ? ' — ' + nbTaches + ' tâche(s) terminée(s)' : ' — aucune tâche attribuée'));
  CacheService.getScriptCache().remove('dashboard_v1');
  return { ok:true, tachesCloturees:nbTaches };
}

// ── Étapes pilotées à la main : tout le pipeline ──────────
// L'admin ou le responsable de production pose l'état de N'IMPORTE QUELLE étape
// directement sur le dossier — ni tâche ni pointage requis : l'atelier n'a pas
// d'ordinateur aux machines, et une validation obtenue au téléphone ou un achat
// réglé hors système ne doivent pas bloquer le circuit.
// Cet état devient la source de vérité de l'étape pour TOUT le système : statut et
// progression du dossier sont recalculés ici (même modèle que majProgressionDossier_),
// donc l'attribution, le suivi commande, le cockpit, le dashboard et le portail
// opérateur affichent le même avancement.
// statut vide = on retire l'état manuel et l'étape repasse sous le pointage.
function handleSetEtapeManuelle(data) {
  if (!data.id) return { ok:false, error:'id requis' };
  const code = String(data.etapeCode || '');
  if (ETAPES_PILOTABLES.indexOf(code) < 0) {
    return { ok:false, error:'Étape inconnue : ' + code };
  }
  const st = String(data.statut || '');
  if (st && ETATS_MANUELS_VALIDES.indexOf(st) < 0) {
    return { ok:false, error:'statut invalide : ' + st };
  }
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:false, error:'Feuille Dossiers introuvable' };
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:false, error:'Dossier introuvable' };
  const match = sh.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(String(data.id)).matchEntireCell(true).findNext();
  if (!match) return { ok:false, error:'Dossier introuvable' };
  const rowNum = match.getRow();

  _ensureEtatsManuelsCol_(sh);
  const etats = _etatsManuelsRow_(sh, rowNum);
  // Préserver la note et les collaborateurs : ils vivent sur la même entrée mais
  // ne sont pas l'état. Retirer l'état rend l'étape au pointage sans perdre ce qui
  // a été écrit dessus ; l'entrée n'est supprimée que si elle devient vide.
  const prev = etats[code] || {};
  if (st) {
    etats[code] = { st:st, par:String(data.par || ''), le:new Date().toISOString(),
                    note:prev.note || '', collabs:prev.collabs || [],
                    noteePar:prev.noteePar || '', noteeLe:prev.noteeLe || '' };
  } else if ((prev.note && String(prev.note).trim()) ||
             (Array.isArray(prev.collabs) && prev.collabs.length)) {
    etats[code] = { st:'', par:'', le:'',
                    note:prev.note || '', collabs:prev.collabs || [],
                    noteePar:prev.noteePar || '', noteeLe:prev.noteeLe || '' };
  } else {
    delete etats[code];
  }
  // Format texte imposé : sans ça Sheets prendrait le JSON pour une formule.
  sh.getRange(rowNum, COL_ETATS_MANUELS).setNumberFormat('@')
    .setValue(Object.keys(etats).length ? JSON.stringify(etats) : '');

  const prog = _computeDossierProgress_(ss, data.id, etats);
  if (prog.statut !== null) {
    sh.getRange(rowNum, 6, 1, 2).setValues([[prog.statut, prog.progression]]);
    if (prog.statut === 'LIVRE') sh.getRange(rowNum, 9).setValue(new Date());
  }
  _logAction_('ETAPE_MANUELLE', data.par || 'frontend',
    'Dossier ' + data.id + ' — ' + code + ' → ' + (st || 'pointage'));
  CacheService.getScriptCache().remove('dashboard_v1');
  return { ok:true, etatsManuels:etats,
           statut:prog.statut, progression:prog.progression };
}

// ── NOTE + COLLABORATEURS MARQUÉS SUR UNE ÉTAPE ────────────────
// Le pilotage des étapes ne disait que « où en est l'étape ». Il manquait le
// POURQUOI (pourquoi elle bloque, ce qui reste à faire) et le QUI pour les étapes
// d'atelier, jamais pointées et donc sans opérateur attribué : la finition faite à
// trois n'apparaissait nulle part.
// Les deux vivent sur la MÊME entrée JSON que l'état (colonne EtatsManuels), dans
// des clés distinctes : aucune colonne à créer, et `getDossiers` les renvoie déjà.
//   note / collabs / noteePar / noteeLe  ≠  st / par / le
// La note est une ANNOTATION, pas un état : elle ne touche ni la progression ni le
// statut du dossier, et une entrée qui ne porte qu'une note ne « pilote » pas le
// dossier (cf. _aEtatPose_). C'est ce qui permet de commenter une étape en la
// laissant sous son pointage.
function handleSetEtapeNote(data) {
  if (!data || !data.id) return { ok:false, error:'id requis' };
  const code = String(data.etapeCode || '');
  if (ETAPES_PILOTABLES.indexOf(code) < 0) {
    return { ok:false, error:'Étape inconnue : ' + code };
  }
  // Note bornée : la cellule EtatsManuels porte TOUT le pipeline et Sheets s'arrête
  // à 50 000 caractères. 1 000 par étape laisse large sous la limite à dix étapes.
  const note = String(data.note == null ? '' : data.note).trim().slice(0, 1000);
  const collabs = Array.isArray(data.collabs)
    ? data.collabs.map(function(c) { return String(c || '').trim(); })
                  .filter(function(c, i, a) { return c && a.indexOf(c) === i; })
                  .slice(0, 20)
    : [];

  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:false, error:'Feuille Dossiers introuvable' };
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:false, error:'Dossier introuvable' };
  const match = sh.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(String(data.id)).matchEntireCell(true).findNext();
  if (!match) return { ok:false, error:'Dossier introuvable' };
  const rowNum = match.getRow();

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    _ensureEtatsManuelsCol_(sh);
    const etats = _etatsManuelsRow_(sh, rowNum);
    const prev  = etats[code] || {};

    if (!note && !collabs.length) {
      // Plus rien à annoter : on retire l'entrée si elle ne portait que ça,
      // sinon on ne vide que les clés d'annotation et l'état reste en place.
      if (prev.st) etats[code] = { st:prev.st, par:prev.par || '', le:prev.le || '',
                                   note:'', collabs:[], noteePar:'', noteeLe:'' };
      else delete etats[code];
    } else {
      etats[code] = {
        st:  prev.st  || '', par: prev.par || '', le: prev.le || '',
        note: note, collabs: collabs,
        noteePar: String(data.par || ''), noteeLe: new Date().toISOString()
      };
    }
    // Format texte imposé : sans ça Sheets prendrait le JSON pour une formule.
    sh.getRange(rowNum, COL_ETATS_MANUELS).setNumberFormat('@')
      .setValue(Object.keys(etats).length ? JSON.stringify(etats) : '');

    _logAction_('ETAPE_NOTE', data.par || 'frontend',
      'Dossier ' + data.id + ' — ' + code + ' : ' +
      (note ? 'note (' + note.length + ' car.)' : 'note effacée') +
      (collabs.length ? ' · collaborateurs : ' + collabs.join(', ') : ''));
    // Pas de recalcul de progression : une annotation ne change pas l'avancement.
    return { ok:true, etatsManuels:etats };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// Marque (ou retire) l'URGENCE sur un dossier : a traiter dans les plus brefs
// delais. Comme l'installation, c'est une consigne d'atelier portee par le DOSSIER
// et non par la commande, et elle ressort en grand sur les fiches imprimees.
// `urgent` faux = on efface le marqueur (le dossier reprend son cours normal).
function handleSetDossierUrgent(data) {
  if (!data || !data.id) return { ok:false, error:'id requis' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:false, error:'Feuille Dossiers introuvable' };
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:false, error:'Dossier introuvable' };
  const match = sh.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(String(data.id)).matchEntireCell(true).findNext();
  if (!match) return { ok:false, error:'Dossier introuvable' };
  const rowNum = match.getRow();

  _ensureUrgentCol_(sh);
  const on   = data.urgent === true || data.urgent === 'true';
  const prev = (sh.getLastColumn() >= COL_URGENT)
    ? _urgentFromCell_(sh.getRange(rowNum, COL_URGENT).getValue()) : null;
  // Priorité au moment de la décision : mémorisée dans le marqueur pour être rendue
  // au dossier quand on retire l'urgence (un dossier « Haute » ne doit pas finir
  // « Normale » après un aller-retour sur le bouton).
  const prioActuelle = String(sh.getRange(rowNum, COL_PRIORITE).getValue() || '').trim();
  const prioAvant = (prev && prev.prioAvant)
    || ((prioActuelle && prioActuelle !== 'Urgente') ? prioActuelle : '');
  const val = on
    ? { on:true, par:String(data.par || ''), le:new Date().toISOString(),
        note:String(data.note || ''), prioAvant:prioAvant }
    : null;
  // Format texte imposé : sans ça Sheets prendrait le JSON pour une formule.
  sh.getRange(rowNum, COL_URGENT).setNumberFormat('@')
    .setValue(val ? JSON.stringify(val) : '');

  // Report sur la colonne Priorite : c'est elle que lisent déjà toutes les vues
  // (listes, cockpit, tri, écran opérateur), donc l'urgence remonte dans tout le
  // système sans qu'aucun écran n'ait à connaître le marqueur.
  const prioCible = on ? 'Urgente' : (prioAvant || 'Normale');
  sh.getRange(rowNum, COL_PRIORITE).setValue(prioCible);

  _logAction_('DOSSIER_URGENT', data.par || 'frontend',
    'Dossier ' + data.id + ' — ' + (on ? ('URGENT' + (val.note ? ' : ' + val.note : ''))
      : ('urgence retirée → ' + prioCible)));
  CacheService.getScriptCache().remove('dashboard_v1');
  return { ok:true, urgent: val, priorite: prioCible };
}

// Marque (ou retire) la POSE SUR SITE sur un dossier. Porté par le dossier et non
// par la commande : l'information sert l'atelier (prévoir le matériel de pose, ne
// pas emballer définitivement) et se pose depuis le Suivi de production.
// `installation` faux = on efface le marqueur.
function handleSetDossierInstallation(data) {
  if (!data || !data.id) return { ok:false, error:'id requis' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:false, error:'Feuille Dossiers introuvable' };
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:false, error:'Dossier introuvable' };
  const match = sh.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(String(data.id)).matchEntireCell(true).findNext();
  if (!match) return { ok:false, error:'Dossier introuvable' };
  const rowNum = match.getRow();

  _ensureInstallationCol_(sh);
  const on  = data.installation === true || data.installation === 'true';
  const val = on
    ? { on:true, par:String(data.par || ''), le:new Date().toISOString(), note:String(data.note || '') }
    : null;
  // Format texte imposé : sans ça Sheets prendrait le JSON pour une formule.
  sh.getRange(rowNum, COL_INSTALLATION).setNumberFormat('@')
    .setValue(val ? JSON.stringify(val) : '');

  _logAction_('DOSSIER_INSTALLATION', data.par || 'frontend',
    'Dossier ' + data.id + ' — ' + (on ? ('pose sur site' + (val.note ? ' : ' + val.note : '')) : 'pose retirée'));
  CacheService.getScriptCache().remove('dashboard_v1');
  return { ok:true, installation: val };
}

// ══ ABANDON D'UN DOSSIER ═══════════════════════════════════
// Deux situations, une seule mécanique :
//   • source 'COMMANDE'   — le client a annulé la vente, la production n'a plus d'objet ;
//   • source 'PRODUCTION' — l'atelier arrête le dossier (impossible à produire, doublon…)
//     alors que la commande, elle, peut tenir.
// L'abandon est un MARQUEUR (col Annulation), pas un statut : la colonne Statut est
// recalculée d'après les tâches à chaque pointage, un « ANNULE » écrit là ne tiendrait
// pas. majProgressionDossier_ et handleRecalcProgression sortent dès qu'ils voient le
// marqueur : l'avancement reste figé dans l'état où l'abandon l'a trouvé.
//
// Les tâches NON TERMINÉES sont supprimées — c'est ce qui fait disparaître le dossier
// des écrans d'atelier (operateur.html reconstruit ses listes à chaque getTaches).
// Les tâches TERMINÉES restent : le travail déjà fait a eu lieu, il doit rester au
// compte de l'opérateur qui l'a fait. On ne les passe PAS à TERMINE en bloc comme le
// fait la clôture : un abandon ne crédite personne d'un travail qui n'aura pas lieu.
function handleAnnulerDossier(data) {
  if (!data || !data.id) return { ok:false, error:'id requis' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh) return { ok:false, error:'Feuille Dossiers introuvable' };
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:false, error:'Dossier introuvable' };
  const match = sh.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(String(data.id)).matchEntireCell(true).findNext();
  if (!match) return { ok:false, error:'Dossier introuvable' };
  const rowNum = match.getRow();

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    _ensureAnnulationCol_(sh);

    // ── Rétablissement ──
    if (data.retablir) {
      const avant = _dossierAnnuleRow_(sh, rowNum);
      if (!avant) return { ok:true, annulation:null, retabli:false };
      sh.getRange(rowNum, COL_ANNULATION).setNumberFormat('@').setValue('');
      // Les tâches supprimées ne reviennent pas : il faut les réattribuer. On
      // recalcule donc l'avancement sur ce qu'il reste réellement.
      majProgressionDossier_(ss, data.id, '');
      _logAction_('DOSSIER_RETABLI', data.par || 'admin', 'Dossier ' + data.id + ' rétabli');
      CacheService.getScriptCache().remove('dashboard_v1');
      return { ok:true, annulation:null, retabli:true };
    }

    // ── Abandon ──
    const src = (data.source === 'COMMANDE' || data.source === 'PRODUCTION')
      ? data.source : 'PRODUCTION';
    const val = { on:true, par:String(data.par || ''), le:new Date().toISOString(),
                  motif:String(data.motif || '').slice(0, 500), source:src };
    // Format texte imposé : sans ça Sheets prendrait le JSON pour une formule.
    sh.getRange(rowNum, COL_ANNULATION).setNumberFormat('@').setValue(JSON.stringify(val));

    const supprimees = _supprimerTachesOuvertes_(ss, data.id);

    _logAction_('DOSSIER_ANNULE', data.par || 'admin',
      'Dossier ' + data.id + ' — ' + (src === 'COMMANDE' ? 'commande annulée' : 'production arrêtée')
      + (val.motif ? ' : ' + val.motif : '')
      + ' — ' + supprimees + ' tâche(s) ouverte(s) retirée(s)');
    CacheService.getScriptCache().remove('dashboard_v1');
    return { ok:true, annulation:val, tachesSupprimees:supprimees };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// Supprime les tâches ENCORE OUVERTES d'un dossier (statut ≠ TERMINE) et rend le
// nombre retiré. Parcours descendant : supprimer une ligne décale celles du dessous.
// Pas de recalcul de progression ici — l'appelant vient de poser le marqueur
// d'abandon, qui fige justement l'avancement.
function _supprimerTachesOuvertes_(ss, dossierId) {
  const sh = ss.getSheetByName(SHEET_TACHES);
  if (!sh || sh.getLastRow() <= 1) return 0;
  const rows = sh.getDataRange().getValues();
  let n = 0;
  for (let i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][1]) !== String(dossierId)) continue;   // col B = DossierID
    if (String(rows[i][6]) === 'TERMINE') continue;           // col G = Statut
    _deleteTacheDriveFiles_(rows[i][14]);
    sh.deleteRow(i + 1);
    n++;
  }
  return n;
}

// Clôture d'un dossier : passe à TERMINE ses étapes d'atelier (jamais pointées) et
// tout état déjà posé à la main ailleurs dans le pipeline. On ne crée PAS d'état
// sur les étapes restées au pointage : leurs tâches sont closes par
// _cloreTachesDossier_, et en inventer un les rendrait applicables après coup.
function _cloreEtatsManuels_(sh, rowNum, par) {
  _ensureEtatsManuelsCol_(sh);
  const etats = _etatsManuelsRow_(sh, rowNum);
  const le    = new Date().toISOString();
  ETAPES_ATELIER.concat(Object.keys(etats)).forEach(function(code) {
    const prev = etats[code] || {};
    // La clôture pose l'état, elle n'efface pas ce qui a été écrit sur l'étape.
    etats[code] = { st:'TERMINE', par:String(par || ''), le:le,
                    note:prev.note || '', collabs:prev.collabs || [],
                    noteePar:prev.noteePar || '', noteeLe:prev.noteeLe || '' };
  });
  sh.getRange(rowNum, COL_ETATS_MANUELS).setNumberFormat('@').setValue(JSON.stringify(etats));
}

// Passe à TERMINE toutes les tâches non terminées d'un dossier (feuille Taches :
// col B = DossierID, col G = Statut, col J = DateFin). Écriture ligne par ligne et
// seulement sur les lignes concernées (quelques unités par dossier) : réécrire la
// colonne entière remplacerait aussi des cellules qu'on n'a pas touchées.
function _cloreTachesDossier_(ss, dossierId) {
  const sh = ss.getSheetByName(SHEET_TACHES);
  if (!sh || sh.getLastRow() <= 1) return 0;
  const n     = sh.getLastRow() - 1;
  const ids   = sh.getRange(2, 2,  n, 1).getValues();
  const stats = sh.getRange(2, 7,  n, 1).getValues();
  const fins  = sh.getRange(2, 10, n, 1).getValues();
  const now   = new Date();
  let touched = 0;
  for (let i = 0; i < n; i++) {
    if (String(ids[i][0]) !== String(dossierId)) continue;
    if (String(stats[i][0]) === 'TERMINE') { touched++; continue; }
    sh.getRange(i + 2, 7).setValue('TERMINE');
    if (!fins[i][0]) sh.getRange(i + 2, 10).setValue(now);
    touched++;
  }
  return touched;
}

// ============================================================
// TÂCHES — ATTRIBUTION
// ============================================================
function handleAttribuerTache(data) {
  // Validation des entrées
  if (!data.dossierId)  return { ok:false, error:'dossierId requis' };
  if (!data.etapeCode)  return { ok:false, error:'etapeCode requis' };
  if (!data.operateur)  return { ok:false, error:'operateur requis' };
  const validEtapes = ETAPES_PROD.map(function(e) { return e.code; });
  if (!validEtapes.includes(data.etapeCode)) {
    return { ok:false, error:'etapeCode invalide : ' + data.etapeCode };
  }

  const ss   = getSS();
  const sh   = ss.getSheetByName(SHEET_TACHES);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    const now  = new Date();
    const rows = sh.getDataRange().getValues();

    // Supprimer les doublons (même dossier + étape + opérateur)
    for (let i = rows.length - 1; i >= 1; i--) {
      if (rows[i][1] === data.dossierId && rows[i][3] === data.etapeCode && rows[i][5] === data.operateur) {
        sh.deleteRow(i + 1);
      }
    }
    // Relire après suppression pour avoir le bon dernier ID
    const rowsAfter = sh.getDataRange().getValues();
    const lastId = rowsAfter.length > 1
      ? Math.max(...rowsAfter.slice(1).map(function(r) { return Number(String(r[0]).replace('T','')) || 0; }))
      : 0;
    const tId   = 'T' + String(lastId + 1).padStart(4, '0');
    const etape = ETAPES_PROD.find(function(e) { return e.code === data.etapeCode; }) || { label:data.etapeCode };
    // Équipe (Jour/Nuit) : normalisée, colonne 16. Réparation d'en-tête à la volée
    // si la feuille prod est antérieure à la colonne Equipe (avait 15 colonnes).
    const shift = (data.shift === 'Nuit' || data.shift === 'Jour') ? data.shift : '';
    if (sh.getLastColumn() < 16) sh.getRange(1, 16).setValue('Equipe');
    // Échéance de la tâche (col 14) : la date à laquelle CET opérateur doit avoir
    // fini CETTE étape. Les tâches libres l'utilisaient déjà ; une tâche de dossier
    // la laissait vide, et le « qui fait quoi quel jour » ne se déduisait que des
    // dates du DOSSIER (production, livraison, BAT) — les mêmes pour tout le monde.
    const ech = _normEcheance_(data.echeance);
    // Ligne complète 16 colonnes : Priorite (13) et Photos (15) restent vides pour une
    // tâche de dossier, Echeance (14) et Equipe (16) sont renseignées si fournies.
    sh.appendRow([tId, data.dossierId, data.numeroDossier, data.etapeCode, etape.label,
      data.operateur, 'A_FAIRE', now, '', '', data.commentaire||'', data.assignePar||'Admin',
      '', ech, '', shift]);
    // Format texte : sans ça Sheets reconvertit « 2026-11-27 » en Date et le fuseau
    // du script peut la décaler d'un jour à la relecture.
    if (ech) sh.getRange(sh.getLastRow(), TACHE_ECHEANCE_COL).setNumberFormat('@').setValue(ech);

    _logAction_('TACHE_ATTRIB', data.assignePar||'admin',
      data.operateur + ' → ' + data.etapeCode + ' (dossier:' + data.dossierId + ')');
    CacheService.getScriptCache().remove('dashboard_v1'); // invalider le dashboard
    return { ok:true, tacheId:tId };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// ── ÉCHÉANCE D'UNE TÂCHE — colonne 14 `Echeance` ─────────────────────
// La colonne existe depuis les tâches libres : rien à migrer, et handleGetTaches
// la renvoie déjà (`t.echeance`). Ce qui manquait, c'était de l'ÉCRIRE sur une
// tâche de dossier — à l'attribution, puis après coup quand le planning bouge.
// Format imposé : 'yyyy-MM-dd' en TEXTE. Toute autre forme est refusée plutôt que
// devinée : une date mal lue décalerait la journée d'un opérateur sans rien dire.
const TACHE_ECHEANCE_COL = 14;
function _normEcheance_(v) {
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(s + 'T00:00:00');
  return isNaN(d.getTime()) ? '' : s;
}

// Pose, change ou retire (echeance:'') l'échéance d'UNE tâche. N'écrit que la
// colonne 14 : ni le pointage, ni l'opérateur, ni la progression du dossier ne
// bougent — replanifier n'est pas faire avancer le travail.
function handleSetTacheEcheance(data) {
  const tacheId = data && data.tacheId;
  if (!tacheId) return { ok:false, error:'tacheId requis' };
  const brut = (data.echeance === null || data.echeance === undefined) ? '' : String(data.echeance).trim();
  const ech  = _normEcheance_(brut);
  if (brut && !ech) return { ok:false, error:'échéance invalide (attendu yyyy-MM-dd) : ' + brut };

  const sh = getSS().getSheetByName(SHEET_TACHES);
  if (!sh) return { ok:false, error:'Feuille Taches introuvable' };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(6000);
    // En-tête des colonnes 13-15 sur une feuille antérieure aux tâches libres.
    if (sh.getLastColumn() < 15) {
      sh.getRange(1, 13, 1, 3).setValues([['Priorite','Echeance','Photos']]);
    }
    const n = Math.max(0, sh.getLastRow() - 1);
    if (!n) return { ok:false, error:'Tâche introuvable' };
    const ids = sh.getRange(2, 1, n, 1).getValues();
    for (let i = 0; i < n; i++) {
      if (String(ids[i][0]) !== String(tacheId)) continue;
      sh.getRange(i + 2, TACHE_ECHEANCE_COL).setNumberFormat('@').setValue(ech);
      _logAction_('TACHE_ECHEANCE', (data.par) || 'admin',
        String(tacheId) + ' → ' + (ech || '(retirée)'));
      CacheService.getScriptCache().remove('dashboard_v1');
      return { ok:true, echeance:ech };
    }
    return { ok:false, error:'Tâche introuvable' };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// ── Réaffectation d'une tâche déjà attribuée ────────
// Change SEULEMENT la colonne Operateur (6) d'une tâche existante : l'ID, l'étape et
// l'historique de pointage restent les mêmes. Deux usages, distingués par resetPointage :
//   • passation de relais (opérateur absent en cours de route) → on garde le pointage,
//     le nouvel opérateur reprend la tâche où elle en est ;
//   • correction d'une erreur d'attribution → resetPointage:true remet la tâche à A_FAIRE
//     et efface DateDebut/DateFin, puis recalcule la progression du dossier (sinon le
//     dossier resterait figé sur l'avance d'une étape qui n'a en réalité pas été faite).
// Refuse la réaffectation vers un opérateur déjà présent sur la même étape du même
// dossier : deux lignes identiques compteraient l'étape deux fois dans la progression.
function handleChangerOperateurTache(data) {
  const tacheId = data && data.tacheId;
  const nouveau = String((data && data.operateur) || '').trim();
  if (!tacheId) return { ok:false, error:'tacheId requis' };
  if (!nouveau) return { ok:false, error:'operateur requis' };

  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_TACHES);
  if (!sh || sh.getLastRow() <= 1) return { ok:false, error:'Tâche introuvable' };

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    const rows = sh.getDataRange().getValues();
    let idx = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(tacheId)) { idx = i; break; }
    }
    if (idx < 0) return { ok:false, error:'Tâche introuvable' };

    const ancien    = String(rows[idx][5] || '');
    const dossierId = String(rows[idx][1] || '');
    const etapeCode = String(rows[idx][3] || '');

    if (ancien.trim().toLowerCase() === nouveau.toLowerCase() && !data.resetPointage) {
      return { ok:true, changed:false, ancien:ancien, operateur:ancien };
    }
    for (let i = 1; i < rows.length; i++) {
      if (i === idx) continue;
      if (String(rows[i][1]) !== dossierId) continue;
      if (String(rows[i][3]) !== etapeCode) continue;
      if (String(rows[i][5] || '').trim().toLowerCase() === nouveau.toLowerCase()) {
        return { ok:false, error:nouveau + ' est déjà assigné à cette étape' };
      }
    }

    sh.getRange(idx + 1, 6).setValue(nouveau);
    // Équipe (col 16) : ne bouge que si le front l'envoie explicitement.
    if (data.shift === 'Jour' || data.shift === 'Nuit') {
      if (sh.getLastColumn() < 16) sh.getRange(1, 16).setValue('Equipe');
      sh.getRange(idx + 1, 16).setValue(data.shift);
    }
    if (data.resetPointage) {
      // Statut(7), DateDebut(9), DateFin(10) — DateAssignation(8) reste la trace de
      // la première attribution, la réaffectation est journalisée à part.
      sh.getRange(idx + 1, 7).setValue('A_FAIRE');
      sh.getRange(idx + 1, 9, 1, 2).setValues([['', '']]);
    }
    if (data.commentaire != null) sh.getRange(idx + 1, 11).setValue(String(data.commentaire));

    _logAction_('TACHE_REASSIGN', (data.assignePar || 'admin'),
      'Tâche:' + tacheId + ' ' + (ancien || '(vide)') + ' → ' + nouveau +
      ' (étape:' + etapeCode + ' dossier:' + dossierId + ')' +
      (data.resetPointage ? ' [pointage remis à zéro]' : ''));

    if (data.resetPointage && dossierId && dossierId !== 'LIBRE') {
      majProgressionDossier_(ss, dossierId, etapeCode);
    }
    CacheService.getScriptCache().remove('dashboard_v1');
    return { ok:true, changed:true, ancien:ancien, operateur:nouveau };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// ── Tâche libre (indépendante) — sync depuis app.js ────────
function handleSaveTacheLibre(data) {
  const t = data.tache;
  if (!t || !t.id)  return { ok:false, error:'tache.id requis' };
  if (!t.operateur) return { ok:false, error:'operateur requis' };

  const ss = getSS();
  const sh = ensureSheet(ss, SHEET_TACHES,
    ['ID','DossierID','NumeroDossier','EtapeCode','EtapeLabel','Operateur',
     'Statut','DateAssignation','DateDebut','DateFin','Commentaire','AssignePar',
     'Priorite','Echeance','Photos']);

  // Photos = data URLs base64 dans un tableau. On les stocke en JSON dans une cellule,
  // MAIS la limite Google Sheets est de 50 000 caractères/cellule : au-delà on n'écrit
  // pas les photos (elles restent en local côté app) pour ne pas faire échouer le write.
  const photosJson = _serializeTacheLibrePhotos_(t.photos);

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(6000);
    // Idempotent : ne pas créer de doublon. Si la ligne existe déjà, on complète
    // les colonnes Priorite/Echeance/Photos si elles sont vides (backfill migration).
    const rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(t.id)) {
        const r = rows[i];
        if (!r[12] && (t.priorite || t.echeance || photosJson)) {
          sh.getRange(i + 1, 13, 1, 3).setValues([[t.priorite || '', t.echeance || '', photosJson]]);
        }
        return { ok:true, created:false };
      }
    }
    sh.appendRow([
      String(t.id),
      'LIBRE',
      'LIBRE',
      'LIBRE',
      t.etapeLabel || t.titre || 'Tâche libre',
      t.operateur,
      'A_FAIRE',
      new Date(),
      '', '',
      t.commentaire || '',
      data.createdBy || 'admin',
      t.priorite || '',
      t.echeance || '',
      photosJson
    ]);
    _logAction_('TACHE_LIBRE_CREATE', data.createdBy || 'admin',
      String(t.id) + ' → ' + t.operateur);
    CacheService.getScriptCache().remove('dashboard_v1');
    return { ok:true, created:true };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// Sérialise le tableau de photos en JSON borné à la limite cellule Sheets.
// En pratique le front envoie des métadonnées Drive (fileId/URL, ~qq centaines d'octets),
// pas du base64 : ça rentre toujours. Le garde-fou 45k protège contre un base64 accidentel.
// Retourne '' si absent ou trop volumineux (les photos restent alors en local seulement).
function _serializeTacheLibrePhotos_(photos) {
  if (!Array.isArray(photos) || !photos.length) return '';
  try {
    const json = JSON.stringify(photos);
    return json.length <= 45000 ? json : ''; // marge sous la limite Sheets de 50 000
  } catch (e) {
    return '';
  }
}

// Met à jour uniquement la colonne Photos (15) d'une tâche libre — appelée par le front
// après l'upload asynchrone des photos sur Drive (URLs courtes qui remplacent le base64).
function handleSetTacheLibrePhotos(data) {
  if (!data.tacheId) return { ok:false, error:'tacheId requis' };
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_TACHES);
  if (!sh) return { ok:false, error:'Feuille Taches introuvable' };
  const photosJson = _serializeTacheLibrePhotos_(data.photos);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(6000);
    const ids = sh.getRange(2, 1, Math.max(0, sh.getLastRow() - 1), 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(data.tacheId)) {
        sh.getRange(i + 2, 15).setValue(photosJson);
        return { ok:true };
      }
    }
    return { ok:false, error:'Tâche introuvable' };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// ── SOUS-TÂCHES (checklist d'une tâche) — colonne 17 `Subtasks`, JSON ──────
// Une sous-tâche = { id, texte, done, par, ts }. La progression d'une tâche
// affichée dans le tableau Kanban en est déduite (done / total).
const TACHE_SUBTASKS_COL = 17;

// Migration douce : les feuilles Taches créées avant ces colonnes en ont 12 ou 15.
function _ensureTacheCols_(sh) {
  if (sh.getLastColumn() < 16) sh.getRange(1, 16).setValue('Equipe');
  if (sh.getLastColumn() < TACHE_SUBTASKS_COL) sh.getRange(1, TACHE_SUBTASKS_COL).setValue('Subtasks');
}

// Même garde-fou que pour les photos : la limite Sheets est de 50 000 car./cellule.
function _serializeSubtasks_(list) {
  if (!Array.isArray(list) || !list.length) return '';
  try {
    const json = JSON.stringify(list);
    return json.length <= 45000 ? json : '';
  } catch (e) { return ''; }
}

function handleSaveTacheSubtasks(data) {
  if (!data.tacheId) return { ok:false, error:'tacheId requis' };
  const sh = getSS().getSheetByName(SHEET_TACHES);
  if (!sh) return { ok:false, error:'Feuille Taches introuvable' };
  const json = _serializeSubtasks_(data.subtasks);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(6000);
    _ensureTacheCols_(sh);
    const ids = sh.getRange(2, 1, Math.max(0, sh.getLastRow() - 1), 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(data.tacheId)) {
        sh.getRange(i + 2, TACHE_SUBTASKS_COL).setValue(json);
        CacheService.getScriptCache().remove('dashboard_v1');
        return { ok:true };
      }
    }
    return { ok:false, error:'Tâche introuvable' };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

function handleGetTaches(data) {
  const sh = getSS().getSheetByName(SHEET_TACHES);
  if (!sh) return { ok:true, taches:[] };

  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:true, taches:[] };

  // Lecture paginée depuis la fin de la feuille. Largeur = colonnes réellement présentes
  // (min 12) : les feuilles antérieures aux colonnes Priorite/Echeance/Photos ont 12 cols,
  // les nouvelles en ont 15 → on lit ce qui existe et on défend les index manquants.
  const nCols  = Math.max(12, sh.getLastColumn());
  const LIMIT  = Number((data && data.limit)) || 500;
  const start  = Math.max(2, lastRow - LIMIT + 1);
  const nRows  = lastRow - start + 1;
  const rows   = sh.getRange(start, 1, nRows, nCols).getValues();

  const tz  = Session.getScriptTimeZone();
  const fmt = function(dt) { return dt ? Utilities.formatDate(new Date(dt), tz, 'dd/MM/yyyy HH:mm') : ''; };
  // Epoch absolu (ms) pour le chronomètre : immunise le minuteur contre tout écart
  // de fuseau entre le script (appsscript.json) et le téléphone de l'opérateur.
  // Sans ça, le front reparsait la chaîne "dd/MM/yyyy HH:mm" (formatée en TZ script)
  // comme heure locale → le minuteur sautait de l'écart de fuseau après le polling.
  const ms  = function(dt) { if (!dt) return null; const d = new Date(dt); return isNaN(d.getTime()) ? null : d.getTime(); };
  let list  = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]; if (!r[0]) continue;
    const t = { id:r[0], dossierId:r[1], numeroDossier:r[2], etapeCode:r[3], etapeLabel:r[4],
      operateur:r[5], statut:r[6], dateAssignation:fmt(r[7]), dateDebut:fmt(r[8]),
      dateFin:fmt(r[9]), commentaire:r[10], assignePar:r[11],
      startTs:ms(r[8]), endTs:ms(r[9]) };
    // Champs spécifiques aux tâches libres (colonnes 13-15, absentes des tâches normales)
    if (r[12]) t.priorite = r[12];
    // Échéance : Sheets peut avoir auto-converti "yyyy-MM-dd" en Date → re-formater en
    // chaîne yyyy-MM-dd (le front fait `new Date(echeance+'T00:00:00')`).
    if (r[13]) t.echeance = (r[13] instanceof Date)
      ? Utilities.formatDate(r[13], tz, 'yyyy-MM-dd')
      : String(r[13]);
    if (r[14]) { try { t.photos = JSON.parse(r[14]); } catch (e) {} }
    if (r[15]) t.shift = String(r[15]); // Équipe : 'Jour' | 'Nuit' (col 16)
    if (r[16]) { try { t.subtasks = JSON.parse(r[16]); } catch (e) {} } // checklist (col 17)
    if (data && data.operateur && data.operateur !== 'TOUS' && t.operateur !== data.operateur) continue;
    if (data && data.dossierId && t.dossierId !== data.dossierId) continue;
    list.push(t);
  }
  return { ok:true, taches:list };
}

function handleDeleteTache(data) {
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_TACHES);
  const rows = sh.getDataRange().getValues();
  for (let i = rows.length-1; i >= 1; i--) {
    if (rows[i][0]===data.id) {
      const dossierId = String(rows[i][1] || '');
      const etapeCode = String(rows[i][3] || '');
      const operateur = String(rows[i][5] || '');
      // Nettoyer les fichiers Drive référencés par la tâche (photos des tâches libres)
      // AVANT de supprimer la ligne — sinon ils resteraient orphelins dans POS_PiecesJointes.
      _deleteTacheDriveFiles_(rows[i][14]);
      sh.deleteRow(i+1);
      // Retirer un opérateur d'une étape change ce qui reste à faire : sans ce recalcul,
      // le dossier restait figé sur l'avance que la tâche supprimée lui donnait (et une
      // étape redevenue vide continuait à compter comme terminée). majProgressionDossier_
      // ne touche rien si le dossier n'a plus aucune tâche (statut null).
      if (dossierId && dossierId !== 'LIBRE') {
        majProgressionDossier_(ss, dossierId, etapeCode);
        _logAction_('TACHE_DELETE', (data.assignePar || data.operateur || 'admin'),
          'Tâche:' + String(data.id) + ' ' + operateur + ' retiré de ' + etapeCode +
          ' (dossier:' + dossierId + ')');
      }
      CacheService.getScriptCache().remove('dashboard_v1');
      return {ok:true};
    }
  }
  return { ok:false, error:'Tâche introuvable' };
}

// Réinitialisation d'un dossier : supprime TOUTES ses tâches côté Sheet (assignations,
// statuts, pointages) puis remet le dossier au début du pipeline.
// Sans ce handler, l'action « Réinitialiser les tâches » n'était que locale : les tâches
// restaient dans le Sheet et le polling 30 s les faisait réapparaître sur les autres
// appareils (et revenaient sur le poste admin après vidage du localStorage) — d'où
// l'impossibilité de réinitialiser ce que les opérateurs s'étaient assigné eux-mêmes.
function handleDeleteTachesDossier(data) {
  const dossierId = data && data.dossierId;
  if (!dossierId) return { ok:false, error:'dossierId requis' };

  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_TACHES);
  if (!sh || sh.getLastRow() <= 1) return { ok:true, deleted:0 };

  const rows = sh.getDataRange().getValues();
  let deleted = 0;
  // Parcours descendant : supprimer une ligne décale toutes celles du dessous.
  for (let i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][1]) !== String(dossierId)) continue; // col 2 = DossierId
    _deleteTacheDriveFiles_(rows[i][14]);
    sh.deleteRow(i + 1);
    deleted++;
  }

  // Remettre le dossier au début du pipeline : sans tâche, _progressFromByEtape_ renvoie
  // statut null (« ne rien écraser ») — on écrit donc explicitement l'état initial,
  // sinon le dossier resterait figé à son ancienne progression.
  if (deleted) {
    const shD = ss.getSheetByName(SHEET_DOSSIERS);
    const lastRow = shD ? shD.getLastRow() : 0;
    if (lastRow > 1) {
      const match = shD.getRange(2, 1, lastRow - 1, 1)
        .createTextFinder(String(dossierId)).matchEntireCell(true).findNext();
      if (match) {
        shD.getRange(match.getRow(), 6, 1, 2).setValues([[ETAPES_PROD[0].code, 0]]);
      }
    }
    CacheService.getScriptCache().remove('dashboard_v1');
    _logAction_('TACHES_RESET', (data.operateur || data.assignePar || ''),
      'Dossier:' + dossierId + ' tâches supprimées:' + deleted);
  }
  return { ok:true, deleted:deleted };
}

// Supprime (best-effort) les fichiers Drive dont les métadonnées sont stockées dans la
// colonne Photos (JSON). Silencieux : un fichier déjà supprimé ne doit pas bloquer la suppression.
function _deleteTacheDriveFiles_(photosCell) {
  if (!photosCell) return;
  let photos;
  try { photos = JSON.parse(photosCell); } catch (e) { return; }
  if (!Array.isArray(photos)) return;
  photos.forEach(function(p) {
    const fileId = p && p.fileId;
    if (!fileId) return;
    try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { /* déjà supprimé/introuvable */ }
  });
}

// ============================================================
// POINTAGE PRODUCTION
// ============================================================
function handlePointerAction(data) {
  if (!data.tacheId) return { ok:false, error:'tacheId requis' };
  if (!data.action_) return { ok:false, error:'action_ requise' };
  // REOPEN / RESET : marche arrière du tableau Kanban (glisser une carte d'une colonne
  // vers une colonne précédente). Réservées côté front aux admins / chefs d'atelier.
  const validActions = ['START','END','VALIDER','REOPEN','RESET'];
  if (!validActions.includes(data.action_)) {
    return { ok:false, error:'action_ invalide : ' + data.action_ };
  }

  const ss   = getSS();
  const sh   = ss.getSheetByName(SHEET_TACHES);
  const now  = new Date();
  const rows = sh.getDataRange().getValues();

  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] !== data.tacheId) continue;

    // Batch write : une seule requête getRange/setValues au lieu de 3 setValue séparés
    const rowData = rows[i].slice();
    if (data.action_ === 'START') {
      rowData[6] = 'EN_COURS';
      rowData[8] = now;
      // rowData.length (pas 12 en dur) : préserve les colonnes 13-15 (Priorite/Echeance/
      // Photos) des tâches libres, sinon setValues échoue (largeur ≠ celle du range).
      sh.getRange(i + 1, 1, 1, rowData.length).setValues([rowData]);
      _logAction_('TACHE_START', data.operateur||String(rows[i][5]),
        'Tâche:' + data.tacheId + ' étape:' + rows[i][3]);
    } else if (data.action_ === 'REOPEN' || data.action_ === 'RESET') {
      // Marche arrière : on efface la date de fin (et la date de début pour un RESET
      // complet), puis on recalcule la progression du dossier d'après les tâches
      // réelles — sinon le dossier resterait figé sur son ancienne avance.
      const back = data.action_ === 'REOPEN';
      rowData[6] = back ? 'EN_COURS' : 'A_FAIRE';
      rowData[9] = '';                                  // DateFin effacée
      if (back) { if (!rowData[8]) rowData[8] = now; }   // rouvrir sans début connu → repart maintenant
      else      { rowData[8] = ''; }                     // RESET : DateDebut effacée aussi
      sh.getRange(i + 1, 1, 1, rowData.length).setValues([rowData]);
      _logAction_(back ? 'TACHE_REOPEN' : 'TACHE_RESET', data.operateur||String(rows[i][5]),
        'Tâche:' + data.tacheId + ' étape:' + rows[i][3]);
      const dossierR = rows[i][1];
      if (dossierR && String(dossierR) !== 'LIBRE') majProgressionDossier_(ss, dossierR, rows[i][3]);
    } else {
      rowData[6]  = 'TERMINE';
      rowData[9]  = now;
      if (data.commentaire) rowData[10] = data.commentaire;
      sh.getRange(i + 1, 1, 1, rowData.length).setValues([rowData]);
      _logAction_('TACHE_FIN', data.operateur||String(rows[i][5]),
        'Tâche:' + data.tacheId + ' étape:' + rows[i][3]);
      const dossierId_  = rows[i][1];
      const etapeCode_  = data.etapeCode || rows[i][3];
      // Relire les tâches après écriture pour avoir l'état à jour
      const allRows     = sh.getDataRange().getValues();
      const tachesEtape = allRows.slice(1).filter(function(r) {
        return r[1] === dossierId_ && r[3] === etapeCode_;
      });
      const toutesTerminees = tachesEtape.length > 0 &&
        tachesEtape.every(function(r) { return r[6] === 'TERMINE'; });
      if (toutesTerminees) {
        majProgressionDossier_(ss, dossierId_, etapeCode_);
      }
    }
    CacheService.getScriptCache().remove('dashboard_v1'); // invalider le dashboard
    return { ok:true };
  }
  return { ok:false, error:'Tâche introuvable' };
}

// ============================================================
// SUIVI MACHINES — sessions de travail (module indépendant piloté
// par le responsable de production ; les opérateurs machines n'ont
// pas d'ordinateur). Une session = un travail sur une machine, avec
// début/fin. Une seule session EN_COURS par machine à la fois.
// ============================================================

// Lit une valeur epoch ms robuste : si la cellule contient déjà un nombre (ms)
// on le garde, sinon on reparse la Date. Immunise le chrono contre le fuseau.
function _msFromCell_(cell) {
  if (cell === '' || cell === null || cell === undefined) return null;
  const n = Number(cell);
  if (isFinite(n) && n > 1e11) return n;         // déjà un epoch ms
  const d = new Date(cell);
  return isNaN(d.getTime()) ? null : d.getTime();
}

function handleStartMachineSession(data) {
  if (!data.machine)  return { ok:false, error:'machine requise' };
  const ss   = getSS();
  const sh   = ensureSheet(ss, SHEET_MACHINES, MACHINE_HEADERS);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    const rows = sh.getDataRange().getValues();
    // Garde-fou : une seule session EN_COURS par machine.
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][1]) === String(data.machine) && rows[i][7] === 'EN_COURS') {
        return { ok:false, error:'Machine déjà en cours d\'utilisation', busy:true };
      }
    }
    const lastId = rows.length > 1
      ? Math.max.apply(null, rows.slice(1).map(function(r){ return Number(String(r[0]).replace('M','')) || 0; }))
      : 0;
    const id  = 'M' + String(lastId + 1).padStart(5, '0');
    const now = new Date();
    _ensureMachineAccumCol_(sh);
    sh.appendRow([id, String(data.machine), String(data.refType||''), String(data.refId||''),
      String(data.refLabel||''), String(data.client||''), String(data.operateur||''),
      'EN_COURS', now, '', now.getTime(), '', String(data.demarrePar||''), String(data.note||''), 0]);
    _logAction_('MACHINE_START', data.demarrePar||'admin',
      'Machine:' + data.machine + ' ref:' + (data.refLabel||data.refId||''));
    return { ok:true, id:id, startTs:now.getTime() };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// Ajoute la colonne AccumMs (15) si la feuille est antérieure (14 col.).
function _ensureMachineAccumCol_(sh) {
  if (sh.getLastColumn() < 15) sh.getRange(1, 15).setValue('AccumMs');
}
function _numCell_(v) { const n = Number(v); return isFinite(n) ? n : 0; }

function handleEndMachineSession(data) {
  if (!data.id) return { ok:false, error:'id requis' };
  const ss   = getSS();
  const sh   = ss.getSheetByName(SHEET_MACHINES);
  if (!sh) return { ok:false, error:'Feuille MachinesSessions introuvable' };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    _ensureMachineAccumCol_(sh);
    const rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(data.id)) continue;
      if (rows[i][7] === 'TERMINE') return { ok:true, already:true };
      const now   = new Date();
      const nowMs = now.getTime();
      // Temps actif final : cumul + (si en cours, le segment courant depuis StartTs).
      let accum = _numCell_(rows[i][14]);
      if (rows[i][7] === 'EN_COURS') accum += Math.max(0, nowMs - _numCell_(rows[i][10]));
      const rowData = rows[i].slice();
      while (rowData.length < 15) rowData.push('');
      rowData[7]  = 'TERMINE';
      rowData[9]  = now;
      rowData[11] = nowMs;
      rowData[14] = accum;
      if (data.note) rowData[13] = String(data.note);
      sh.getRange(i + 1, 1, 1, rowData.length).setValues([rowData]);
      _logAction_('MACHINE_END', data.demarrePar||String(rows[i][12]||'admin'),
        'Machine:' + rows[i][1] + ' session:' + data.id);
      return { ok:true, endTs:nowMs, accumMs:accum };
    }
    return { ok:false, error:'Session introuvable' };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// Met une session EN_COURS en pause : fige le temps actif cumulé (la machine se libère).
function handlePauseMachineSession(data) {
  if (!data.id) return { ok:false, error:'id requis' };
  const ss   = getSS();
  const sh   = ss.getSheetByName(SHEET_MACHINES);
  if (!sh) return { ok:false, error:'Feuille MachinesSessions introuvable' };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    _ensureMachineAccumCol_(sh);
    const rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(data.id)) continue;
      if (rows[i][7] !== 'EN_COURS') return { ok:false, error:'La session n\'est pas en cours' };
      const nowMs = Date.now();
      const accum = _numCell_(rows[i][14]) + Math.max(0, nowMs - _numCell_(rows[i][10]));
      const rowData = rows[i].slice();
      while (rowData.length < 15) rowData.push('');
      rowData[7]  = 'EN_PAUSE';
      rowData[14] = accum;
      if (data.note) rowData[13] = String(data.note);
      sh.getRange(i + 1, 1, 1, rowData.length).setValues([rowData]);
      _logAction_('MACHINE_PAUSE', data.demarrePar||String(rows[i][12]||'admin'),
        'Machine:' + rows[i][1] + ' session:' + data.id);
      return { ok:true, accumMs:accum };
    }
    return { ok:false, error:'Session introuvable' };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// Reprend une session EN_PAUSE : nouveau segment actif. Refuse si la machine
// a déjà un travail EN_COURS (une seule session active à la fois).
function handleResumeMachineSession(data) {
  if (!data.id) return { ok:false, error:'id requis' };
  const ss   = getSS();
  const sh   = ss.getSheetByName(SHEET_MACHINES);
  if (!sh) return { ok:false, error:'Feuille MachinesSessions introuvable' };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    _ensureMachineAccumCol_(sh);
    const rows = sh.getDataRange().getValues();
    let target = -1, machine = '';
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(data.id)) { target = i; machine = rows[i][1]; break; }
    }
    if (target < 0) return { ok:false, error:'Session introuvable' };
    if (rows[target][7] !== 'EN_PAUSE') return { ok:false, error:'La session n\'est pas en pause' };
    // Garde-fou : pas d'autre session EN_COURS sur cette machine
    for (let i = 1; i < rows.length; i++) {
      if (i !== target && String(rows[i][1]) === String(machine) && rows[i][7] === 'EN_COURS') {
        return { ok:false, error:'Machine occupée par un autre travail', busy:true };
      }
    }
    const nowMs = Date.now();
    const rowData = rows[target].slice();
    while (rowData.length < 15) rowData.push('');
    rowData[7]  = 'EN_COURS';
    rowData[10] = nowMs;   // nouveau début de segment actif
    sh.getRange(target + 1, 1, 1, rowData.length).setValues([rowData]);
    _logAction_('MACHINE_RESUME', data.demarrePar||String(rows[target][12]||'admin'),
      'Machine:' + machine + ' session:' + data.id);
    return { ok:true, startTs:nowMs };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

function handleGetMachineSessions(data) {
  const sh = getSS().getSheetByName(SHEET_MACHINES);
  if (!sh) return { ok:true, sessions:[] };
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok:true, sessions:[] };
  const nCols = Math.max(MACHINE_HEADERS.length, sh.getLastColumn());
  const LIMIT = Number((data && data.limit)) || 800;
  const start = Math.max(2, lastRow - LIMIT + 1);
  const rows  = sh.getRange(start, 1, lastRow - start + 1, nCols).getValues();
  const tz  = Session.getScriptTimeZone();
  const fmt = function(dt){ return dt ? Utilities.formatDate(new Date(dt), tz, 'dd/MM/yyyy HH:mm') : ''; };
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]; if (!r[0]) continue;
    list.push({
      id:r[0], machine:r[1], refType:r[2], refId:r[3], refLabel:r[4], client:r[5],
      operateur:r[6], statut:r[7], dateDebut:fmt(r[8]), dateFin:fmt(r[9]),
      startTs:_msFromCell_(r[10]) || _msFromCell_(r[8]),
      endTs:_msFromCell_(r[11]) || (r[9] ? _msFromCell_(r[9]) : null),
      demarrePar:r[12], note:r[13],
      accumMs:(r.length > 14 && r[14] !== '' && r[14] !== null && r[14] !== undefined) ? (Number(r[14])||0) : null
    });
  }
  return { ok:true, sessions:list };
}

function handleDeleteMachineSession(data) {
  if (!data.id) return { ok:false, error:'id requis' };
  const sh = getSS().getSheetByName(SHEET_MACHINES);
  if (!sh) return { ok:false, error:'Feuille MachinesSessions introuvable' };
  const rows = sh.getDataRange().getValues();
  for (let i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][0]) === String(data.id)) { sh.deleteRow(i + 1); return { ok:true }; }
  }
  return { ok:false, error:'Session introuvable' };
}

// Calcule statut + progression d'un dossier À PARTIR DES TÂCHES RÉELLES.
// Modèle « étapes applicables » : progression = étapes terminées ÷ étapes ayant au
// moins une tâche assignée (× 100). Une étape jamais assignée ne compte pas (les
// produits simples n'utilisent pas les 10 étapes du pipeline).
// ⚠️ Corrige le bug historique : la progression était indexée sur la POSITION de
// l'étape terminée dans le pipeline ((idx+1)×10) → terminer une étape tardive gonflait
// le % pour des étapes jamais travaillées (« progression qui se complète toute seule »).
// Retour { statut, progression }. statut=null si le dossier n'a AUCUNE tâche (ne rien
// changer → préserve un dossier créé ou clôturé manuellement).
// Calcul pur à partir d'un map { etapeCode: [statuts] } d'un dossier.
function _progressFromByEtape_(byEtape) {
  const out = { statut:null, progression:0 };
  let applicable = 0, done = 0, firstUnfinished = null;
  for (let k = 0; k < ETAPES_PROD.length; k++) {             // parcours DANS L'ORDRE du pipeline
    const st = byEtape[ETAPES_PROD[k].code];
    if (!st || !st.length) continue;                         // étape non assignée → non applicable
    applicable++;
    if (st.every(function(s) { return s === 'TERMINE'; })) done++;
    else if (firstUnfinished === null) firstUnfinished = ETAPES_PROD[k].code;
  }
  if (applicable === 0) return out;                          // aucune tâche → ne rien changer
  out.progression = Math.round(done / applicable * 100);
  out.statut = (done === applicable) ? 'LIVRE' : firstUnfinished;
  return out;
}

// `etatsManuels` optionnel : passé par l'appelant qui a déjà la ligne Dossiers sous
// la main (évite une seconde recherche) ; omis, on le relit depuis la feuille.
function _computeDossierProgress_(ss, dossierId, etatsManuels) {
  const byEtape = {}; // etapeCode -> [statuts]
  const shT = ss.getSheetByName(SHEET_TACHES);
  if (shT && shT.getLastRow() > 1) {
    const rows = shT.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][1]) !== String(dossierId)) continue; // col 2 = DossierId
      const code = rows[i][3];                                 // col 4 = EtapeCode
      (byEtape[code] = byEtape[code] || []).push(rows[i][6]);  // col 7 = Statut
    }
  }
  const etats = (etatsManuels === undefined)
    ? _etatsManuelsDossier_(ss, dossierId)
    : (etatsManuels || {});
  _overlayEtatsManuels_(byEtape, etats);
  if (!Object.keys(byEtape).length) return { statut:null, progression:0 };
  return _progressFromByEtape_(byEtape);
}

function majProgressionDossier_(ss, dossierId, etapeCode) {
  const sh  = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh) return;

  // Recherche le dossier sur toute la feuille (pas seulement les dossiers récents :
  // un dossier ancien ne se voyait plus mettre à jour sa progression au-delà des 200
  // dernières lignes). TextFinder évite de rapatrier toutes les colonnes en mémoire.
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return;
  const match = sh.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(dossierId).matchEntireCell(true).findNext();
  if (!match) return;
  const rowNum = match.getRow();

  // Dossier abandonné : son avancement est figé. Sans cette sortie, le premier
  // pointage venu (une tâche qu'un opérateur termine sans avoir vu l'annulation)
  // réécrirait Statut/Progression et le dossier repartirait dans les vues actives.
  if (_dossierAnnuleRow_(sh, rowNum)) return;

  // Recalcule d'après les tâches réelles (et non la position de l'étape terminée),
  // états manuels du responsable de production inclus.
  const prog = _computeDossierProgress_(ss, dossierId, _etatsManuelsRow_(sh, rowNum));
  if (prog.statut === null) return; // dossier sans tâche : ne rien écraser
  sh.getRange(rowNum, 6, 1, 2).setValues([[prog.statut, prog.progression]]);
  if (prog.statut === 'LIVRE') {
    sh.getRange(rowNum, 9, 1, 1).setValue(new Date()); // DateLivraison (col 9)
  }
}

// Maintenance : recalcule statut + progression de TOUS les dossiers d'après leurs
// tâches réelles (même modèle « étapes applicables »). Corrige les dossiers
// historiquement sur-évalués par l'ancien calcul indexé sur la position d'étape.
// Prudence : on NE touche PAS les dossiers déjà LIVRÉS (statut LIVRE) ni ceux sans
// tâche → on ne « dé-livre » pas une commande réellement remise, on ne rouvre pas une
// clôture administrative. Seuls les dossiers EN COURS sur-évalués sont réalignés.
function handleRecalcProgression() {
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_DOSSIERS);
  if (!sh || sh.getLastRow() <= 1) return { ok:true, updated:0, skipped:0, total:0, changes:[] };

  // Lire la feuille Tâches UNE SEULE FOIS → map dossierId -> etapeCode -> [statuts]
  // (évite 1 lecture complète par dossier, qui faisait dépasser le délai d'exécution).
  const byDossier = {};
  const shT = ss.getSheetByName(SHEET_TACHES);
  if (shT && shT.getLastRow() > 1) {
    const trows = shT.getDataRange().getValues();
    for (let i = 1; i < trows.length; i++) {
      const dId = String(trows[i][1]); if (!dId) continue;
      const code = trows[i][3];
      const m = (byDossier[dId] = byDossier[dId] || {});
      (m[code] = m[code] || []).push(trows[i][6]);
    }
  }

  const rows = sh.getDataRange().getValues();
  let updated = 0, skipped = 0;
  const changes = [];
  for (let i = 1; i < rows.length; i++) {
    const oldStatut = String(rows[i][5]);
    if (oldStatut === 'LIVRE') { skipped++; continue; } // ne pas rouvrir un dossier livré/clôturé
    // Dossier abandonné : même raison, la maintenance ne doit pas le remettre en route.
    if (_annulationFromCell_(rows[i][COL_ANNULATION - 1])) { skipped++; continue; }
    const id   = String(rows[i][0]);
    const prog = _progressFromByEtape_(byDossier[id] || {});
    if (prog.statut === null) { skipped++; continue; }  // aucune tâche → laisser tel quel
    const oldProg = Number(rows[i][6]) || 0;
    if (oldStatut !== prog.statut || oldProg !== prog.progression) {
      sh.getRange(i + 1, 6, 1, 2).setValues([[prog.statut, prog.progression]]);
      if (prog.statut === 'LIVRE') sh.getRange(i + 1, 9, 1, 1).setValue(new Date());
      changes.push({ ref:String(rows[i][1]), from:oldStatut + '/' + oldProg,
                     to:prog.statut + '/' + prog.progression });
      updated++;
    }
  }
  CacheService.getScriptCache().remove('dashboard_v1');
  _logAction_('RECALC_PROGRESSION', 'maintenance', updated + ' dossier(s) recalculé(s)');
  return { ok:true, updated:updated, skipped:skipped, total:rows.length - 1, changes:changes.slice(0, 80) };
}

// ============================================================
// DASHBOARD UNIFIÉ
// ============================================================
function handleGetDashboard() {
  const cache    = CacheService.getScriptCache();
  const cacheKey = 'dashboard_v1';
  const cached   = cache.get(cacheKey);
  if (cached) {
    try { return JSON.parse(cached); } catch(e) {}
  }

  const ss  = getSS();

  // Ventes : lire les 2 000 dernières lignes seulement (KPI du mois courant)
  let totalVentes = 0, nbVentes = 0;
  const shVentes  = ss.getSheetByName(SHEET_SALES);
  if (shVentes && shVentes.getLastRow() > 1) {
    const vLast  = shVentes.getLastRow();
    const vStart = Math.max(2, vLast - 1999);
    const venteRows = shVentes.getRange(vStart, 1, vLast - vStart + 1, 8).getValues();
    const seen = {};
    for (let i = 0; i < venteRows.length; i++) {
      const id = String(venteRows[i][0]);
      if (!seen[id]) { seen[id] = true; nbVentes++; totalVentes += Number(venteRows[i][7]) || 0; }
    }
  }

  // Dossiers : lire les 500 derniers
  const kpi = { total:0, cree:0, enCours:0, livre:0, annule:0 };
  const shDoss = ss.getSheetByName(SHEET_DOSSIERS);
  if (shDoss && shDoss.getLastRow() > 1) {
    const dLast  = shDoss.getLastRow();
    const dStart = Math.max(2, dLast - 499);
    const dCols    = Math.max(6, Math.min(shDoss.getLastColumn(), COL_ANNULATION));
    const dossRows = shDoss.getRange(dStart, 1, dLast - dStart + 1, dCols).getValues();
    for (let i = 0; i < dossRows.length; i++) {
      const r = dossRows[i]; if (!r[0]) continue;
      // Dossier abandonné : compté à part, jamais dans « en cours » — sinon il
      // gonflerait éternellement la charge d'atelier affichée au patron.
      if (dCols >= COL_ANNULATION && _annulationFromCell_(r[COL_ANNULATION - 1])) {
        kpi.annule++; continue;
      }
      kpi.total++;
      const s = String(r[5]);
      if (s === 'CREE') kpi.cree++;
      else if (s === 'LIVRE') kpi.livre++;
      else kpi.enCours++;
    }
  }

  // Tâches : lire les 500 dernières
  const opStats = {};
  const shTaches = ss.getSheetByName(SHEET_TACHES);
  if (shTaches && shTaches.getLastRow() > 1) {
    const tLast  = shTaches.getLastRow();
    const tStart = Math.max(2, tLast - 499);
    const tacheRows = shTaches.getRange(tStart, 1, tLast - tStart + 1, 7).getValues();
    for (let i = 0; i < tacheRows.length; i++) {
      const r = tacheRows[i]; if (!r[0]) continue;
      const op = String(r[5]);
      if (!opStats[op]) opStats[op] = { nom:op, aFaire:0, enCours:0, termine:0 };
      if (r[6] === 'A_FAIRE')   opStats[op].aFaire++;
      if (r[6] === 'EN_COURS')  opStats[op].enCours++;
      if (r[6] === 'TERMINE')   opStats[op].termine++;
    }
  }

  const result = {
    ok:true,
    ventes:     { total:totalVentes, nb:nbVentes },
    dossiers:   kpi,
    operateurs: Object.values(opStats)
  };
  try { cache.put(cacheKey, JSON.stringify(result), 180); } catch(e) {} // cache 3 min
  return result;
}

// ============================================================
// CONTRÔLE PATRON — agrégation financière par période
// Ventes (terminées, encaissées) + Commandes/Réservations EN COURS
// (non finalisées). Pas de double compte : une commande/réservation
// finalisée (Vente_ID rempli) est déjà comptée dans Ventes.
// Filtre [from,to] en epoch ms (calculés côté client selon la période).
// ============================================================
function handleGetControlPatron(data) {
  data = data || {};
  var from = (data.from !== undefined && data.from !== null && data.from !== '') ? Number(data.from) : null;
  var to   = (data.to   !== undefined && data.to   !== null && data.to   !== '') ? Number(data.to)   : null;
  function inRange_(v) {
    if (from === null && to === null) return true;
    var d = _ctrlParseDate(v);
    if (!d) return false;
    var t = d.getTime();
    if (from !== null && t < from) return false;
    if (to   !== null && t > to)   return false;
    return true;
  }

  var ss = getSS();
  var totals = { engage:0, encaisse:0, restant:0, nbVentes:0, nbEnCours:0 };
  var parCais = {}, parClient = {};
  function cais_(nom) {
    var n = String(nom || '').trim() || 'Inconnu';
    if (!parCais[n]) parCais[n] = { nom:n, nb:0, nbVentes:0, engage:0, encaisse:0, restant:0 };
    return parCais[n];
  }
  function client_(nom) {
    var n = String(nom || '').trim() || 'Sans nom';
    if (!parClient[n]) parClient[n] = { client:n, nb:0, engage:0, accompte:0, restant:0 };
    return parClient[n];
  }

  // ── Ventes (terminées) — multi-lignes par ID ──
  var shV = ss.getSheetByName(SHEET_SALES);
  if (shV && shV.getLastRow() > 1) {
    var vRows = shV.getRange(2, 1, shV.getLastRow() - 1, 12).getValues();
    var vSeen = {};
    for (var i = 0; i < vRows.length; i++) {
      var vid = String(vRows[i][0]); if (!vid || vSeen[vid]) continue;
      vSeen[vid] = true;
      if (!inRange_(vRows[i][1])) continue;
      var tot = Number(vRows[i][7]) || 0;
      totals.engage += tot; totals.encaisse += tot; totals.nbVentes++;
      var cv = cais_(vRows[i][11]); cv.nb++; cv.nbVentes++; cv.engage += tot; cv.encaisse += tot;
    }
  }

  // ── Commandes EN COURS (Statut != Annulée, Vente_ID vide) ──
  var shC = ss.getSheetByName(SHEET_COMMANDES);
  if (shC && shC.getLastRow() > 1) {
    var cRows = shC.getRange(2, 1, shC.getLastRow() - 1, 22).getValues();
    for (var j = 0; j < cRows.length; j++) {
      var rc = cRows[j]; if (!rc[0]) continue;
      if (String(rc[21] || '').trim()) continue;                 // finalisée → dans Ventes
      var stC = String(rc[19] || '');
      if (stC === 'Annulée' || stC === 'Annulé') continue;
      if (!inRange_(rc[1])) continue;
      var tC = Number(rc[12]) || 0, aC = Number(rc[13]) || 0, reC = Number(rc[14]) || 0;
      totals.engage += tC; totals.encaisse += aC; totals.restant += reC; totals.nbEnCours++;
      var ccC = cais_(rc[2]); ccC.nb++; ccC.engage += tC; ccC.encaisse += aC; ccC.restant += reC;
      var clC = client_(rc[3]); clC.nb++; clC.engage += tC; clC.accompte += aC; clC.restant += reC;
    }
  }

  // ── Réservations EN COURS — multi-lignes par ID ──
  var shR = ss.getSheetByName(SHEET_RESERVATIONS);
  if (shR && shR.getLastRow() > 1) {
    var rRows = shR.getRange(2, 1, shR.getLastRow() - 1, 22).getValues();
    var rSeen = {};
    for (var k = 0; k < rRows.length; k++) {
      var rr = rRows[k]; var rid = String(rr[0]); if (!rid || rSeen[rid]) continue;
      rSeen[rid] = true;
      if (String(rr[20] || '').trim()) continue;                 // finalisée → dans Ventes
      var stR = String(rr[18] || '');
      if (stR === 'Annulée' || stR === 'Annulé') continue;
      if (!inRange_(rr[1])) continue;
      var tR = Number(rr[11]) || 0, aR = Number(rr[12]) || 0, reR = Number(rr[13]) || 0;
      totals.engage += tR; totals.encaisse += aR; totals.restant += reR; totals.nbEnCours++;
      var ccR = cais_(rr[17]); ccR.nb++; ccR.engage += tR; ccR.encaisse += aR; ccR.restant += reR;
      var clR = client_(rr[3]); clR.nb++; clR.engage += tR; clR.accompte += aR; clR.restant += reR;
    }
  }

  var caissiers = Object.keys(parCais).map(function(x){ return parCais[x]; })
    .sort(function(a, b){ return b.engage - a.engage; });
  var clients = Object.keys(parClient).map(function(x){ return parClient[x]; })
    .filter(function(c){ return c.restant > 0; })
    .sort(function(a, b){ return b.restant - a.restant; });

  // ── VENTES PAR JOUR : chaque entrée POS comptée comme une vente à sa DATE D'ENTRÉE ──
  // (commandes + réservations + ventes comptant ; chaque transaction comptée une seule fois)
  var parJour = {};
  var tz = Session.getScriptTimeZone();
  function jourKey_(v) { var d = _ctrlParseDate(v); return d ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : null; }
  function addJour_(v, montant) {
    var j = jourKey_(v); if (!j) return;
    if (!parJour[j]) parJour[j] = { jour:j, nb:0, montant:0 };
    parJour[j].nb++; parJour[j].montant += (Number(montant) || 0);
  }
  var finalizedIds = {};
  if (shC && shC.getLastRow() > 1) {
    var cJ = shC.getRange(2, 1, shC.getLastRow() - 1, 22).getValues();
    for (var ja = 0; ja < cJ.length; ja++) {
      var rcj = cJ[ja]; if (!rcj[0]) continue;
      var vidc = String(rcj[21] || '').trim(); if (vidc) finalizedIds[vidc] = true;
      var stc = String(rcj[19] || ''); if (stc === 'Annulée' || stc === 'Annulé') continue;
      if (!inRange_(rcj[1])) continue;
      addJour_(rcj[1], rcj[12]);
    }
  }
  if (shR && shR.getLastRow() > 1) {
    var rJ = shR.getRange(2, 1, shR.getLastRow() - 1, 22).getValues();
    var rSeenJ = {};
    for (var jb = 0; jb < rJ.length; jb++) {
      var rrj = rJ[jb]; var ridj = String(rrj[0]); if (!ridj || rSeenJ[ridj]) continue; rSeenJ[ridj] = true;
      var vidr = String(rrj[20] || '').trim(); if (vidr) finalizedIds[vidr] = true;
      var str = String(rrj[18] || ''); if (str === 'Annulée' || str === 'Annulé') continue;
      if (!inRange_(rrj[1])) continue;
      addJour_(rrj[1], rrj[11]);
    }
  }
  if (shV && shV.getLastRow() > 1) {
    var vJ = shV.getRange(2, 1, shV.getLastRow() - 1, 12).getValues();
    var vSeenJ = {};
    for (var jc = 0; jc < vJ.length; jc++) {
      var vrj = vJ[jc]; var vidj = String(vrj[0]); if (!vidj || vSeenJ[vidj]) continue; vSeenJ[vidj] = true;
      if (finalizedIds[vidj]) continue;     // déjà comptée via sa commande/réservation
      if (!inRange_(vrj[1])) continue;
      addJour_(vrj[1], vrj[7]);
    }
  }
  var jours = Object.keys(parJour).map(function(k){ return parJour[k]; })
    .sort(function(a, b){ return a.jour < b.jour ? 1 : (a.jour > b.jour ? -1 : 0); });

  return { ok:true, totals:totals, parCaissier:caissiers, parClient:clients, parJour:jours };
}

function _ctrlParseDate(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var s = String(v || '').trim(); if (!s) return null;
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
  var d = new Date(s); return isNaN(d.getTime()) ? null : d;
}

// ============================================================
// COMMENTAIRES DOSSIER
// ============================================================
const SHEET_COMMENTS = 'Commentaires';

// Colonne 10 `Reactions` : { "👍": ["Gino","Malala"], … } — ajoutée après coup,
// d'où la migration douce sur les feuilles Commentaires déjà créées à 9 colonnes.
const COMMENT_HEADERS = ['ID','DossierID','NumeroDossier','Auteur','Role','Texte',
  'Mentions','Attachments','Timestamp','Reactions'];
function _ensureCommentCols_(sh) {
  if (sh.getLastColumn() < COMMENT_HEADERS.length) {
    sh.getRange(1, COMMENT_HEADERS.length).setValue('Reactions');
  }
}

function handleGetComments(data) {
  const dossierId = data.dossierId || '';
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ensureSheet(ss, SHEET_COMMENTS, COMMENT_HEADERS);
  _ensureCommentCols_(sh);
  const rows = sh.getDataRange().getValues().slice(1);
  const comments = rows
    .filter(r => !dossierId || String(r[1]) === String(dossierId))
    .map(r => ({
      id:            String(r[0]),
      dossierId:     String(r[1]),
      numeroDossier: String(r[2]),
      author:        String(r[3]),
      authorRole:    String(r[4]),
      text:          String(r[5]),
      mentions:      _safeParse(r[6], []),
      attachments:   _safeParse(r[7], []),
      timestamp:     String(r[8]),
      reactions:     _safeParse(r[9], {})
    }));
  return { ok: true, comments };
}

function handleAddComment(data) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ensureSheet(ss, SHEET_COMMENTS, COMMENT_HEADERS);
  _ensureCommentCols_(sh);
  const id = data.id || ('CMT_' + Date.now() + '_' + Math.random().toString(36).slice(2,6));
  sh.appendRow([
    id,
    data.dossierId     || '',
    data.numeroDossier || '',
    data.author        || '',
    data.authorRole    || '',
    data.text          || '',
    JSON.stringify(data.mentions     || []),
    JSON.stringify(data.attachments  || []),
    data.timestamp     || new Date().toISOString(),
    JSON.stringify(data.reactions    || {})
  ]);
  return { ok: true, commentId: id };
}

// Réactions emoji sur un commentaire : le front envoie la map complète
// { emoji: [auteurs] } après un toggle local (dernier écrivain gagne, comme
// pour les autres écritures de l'app — le volume de réactions ne justifie pas
// une fusion côté serveur).
function handleSetCommentReactions(data) {
  if (!data.commentId) return { ok:false, error:'commentId requis' };
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ensureSheet(ss, SHEET_COMMENTS, COMMENT_HEADERS);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(6000);
    _ensureCommentCols_(sh);
    const ids = sh.getRange(2, 1, Math.max(0, sh.getLastRow() - 1), 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(data.commentId)) {
        sh.getRange(i + 2, COMMENT_HEADERS.length)
          .setValue(JSON.stringify(data.reactions || {}));
        return { ok:true };
      }
    }
    return { ok:false, error:'Commentaire introuvable' };
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

function _safeParse(val, fallback) {
  try { return val ? JSON.parse(val) : fallback; } catch(e) { return fallback; }
}

// ============================================================
// DEMANDES D'ACHAT — partagées entre tous (gestionnaire de stock)
// Images stockées via l'action générique 'uploadFile' (Drive partagé) →
// on ne persiste ici que les métadonnées {name,type,fileId,viewUrl,dlUrl}.
// ============================================================
const SHEET_DEMANDES_ACHAT  = 'DemandesAchat';
const DEMANDE_ACHAT_HEADERS = ['ID','Ref','DossierID','Besoin','Quantite',
  'DateLivraisonClient','Motif','DateDemande','Statut','Images','Notes','CreePar','Timestamp',
  'Prix','Fournisseur','Contact','Client','Demandeur'];

// Ajoute les colonnes manquantes à une feuille DemandesAchat déjà créée (migration
// en douceur : Prix/Fournisseur/Contact ajoutés après coup).
function _ensureDemandeHeaders_(sh) {
  if (sh.getLastColumn() < DEMANDE_ACHAT_HEADERS.length) {
    sh.getRange(1, 1, 1, DEMANDE_ACHAT_HEADERS.length).setValues([DEMANDE_ACHAT_HEADERS])
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }
}

// Un champ date saisi en "05/08/2026" est auto-converti en Date par Sheets →
// le renvoyer en jj/mm/aaaa (sinon String(Date) = "Wed Aug 05 2026 …"). Les
// dates au format libre (ex "23.07.26") restent des chaînes et sont conservées.
function _daDateStr_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy');
  return String(v || '');
}
function handleGetDemandesAchat(data) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ensureSheet(ss, SHEET_DEMANDES_ACHAT, DEMANDE_ACHAT_HEADERS);
  _ensureDemandeHeaders_(sh);
  const rows = sh.getDataRange().getValues().slice(1);
  const demandes = rows.filter(r => r[0]).map(r => ({
    id:                  String(r[0]),
    ref:                 String(r[1]  || ''),
    dossierId:           String(r[2]  || ''),
    besoin:              String(r[3]  || ''),
    quantite:            r[4],
    dateLivraisonClient: _daDateStr_(r[5]),
    motif:               String(r[6]  || ''),
    dateDemande:         _daDateStr_(r[7]),
    statut:              String(r[8]  || 'A_ACHETER'),
    images:              _safeParse(r[9], []),
    notes:               String(r[10] || ''),
    creePar:             String(r[11] || ''),
    timestamp:           String(r[12] || ''),
    prix:                Number(r[13]) || 0,
    fournisseur:         String(r[14] || ''),
    contact:             String(r[15] || ''),
    client:              String(r[16] || ''),
    demandeur:           String(r[17] || '')
  }));
  return { ok:true, demandes };
}

function handleSaveDemandeAchat(data) {
  const d = data.demande;
  if (!d || !d.id) return { ok:false, error:'demande.id requis' };
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ensureSheet(ss, SHEET_DEMANDES_ACHAT, DEMANDE_ACHAT_HEADERS);
  _ensureDemandeHeaders_(sh);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(6000);
    const row = [
      String(d.id), d.ref || '', d.dossierId || '', d.besoin || '',
      d.quantite != null ? d.quantite : '', d.dateLivraisonClient || '',
      d.motif || '', d.dateDemande || '', d.statut || 'A_ACHETER',
      JSON.stringify(d.images || []), d.notes || '', d.creePar || '',
      d.timestamp || new Date().toISOString(),
      d.prix != null ? d.prix : '', d.fournisseur || '', d.contact || '',
      d.client || '', d.demandeur || ''
    ];
    const rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(d.id)) {
        sh.getRange(i + 1, 1, 1, row.length).setValues([row]);
        return { ok:true, updated:true };
      }
    }
    sh.appendRow(row);
    return { ok:true, created:true };
  } finally { try { lock.releaseLock(); } catch(e) {} }
}

function handleDeleteDemandeAchat(data) {
  const id = data.id;
  if (!id) return { ok:false, error:'id requis' };
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ensureSheet(ss, SHEET_DEMANDES_ACHAT, DEMANDE_ACHAT_HEADERS);
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) { sh.deleteRow(i + 1); return { ok:true, deleted:true }; }
  }
  return { ok:true, deleted:false };
}

// ============================================================
// EFFACER TOUTES LES DONNÉES (garde Utilisateurs / Config / Journal)
// ============================================================
function handleClearAllData(data) {
  // Onglets de données à vider (on conserve les en-têtes, ligne 1)
  const sheetsToClear = [
    SHEET_PRODUCTS, SHEET_SALES, SHEET_STOCK_LOG,
    SHEET_RESERVATIONS, SHEET_COMMANDES,
    SHEET_DOSSIERS, SHEET_TACHES,
    SHEET_COMMENTS, SHEET_NOTIFS
  ];
  // Option : effacer aussi la messagerie / commentaires ? (par défaut oui)
  const ss = getSS();
  const cleared = [];
  sheetsToClear.forEach(name => {
    const sh = ss.getSheetByName(name);
    if (!sh) return;
    const lastRow = sh.getLastRow();
    const lastCol = sh.getLastColumn();
    if (lastRow > 1 && lastCol > 0) {
      sh.getRange(2, 1, lastRow - 1, lastCol).clearContent();
      cleared.push(name);
    }
  });
  return { ok:true, cleared, message: 'Données effacées : ' + (cleared.join(', ') || 'aucune') };
}

// ============================================================
// UPLOAD FICHIERS → GOOGLE DRIVE
// ============================================================
const ALLOWED_MIMES_  = [
  'image/jpeg','image/png','image/webp','image/gif','application/pdf',
  // Formats photo natifs des téléphones / scanners : sans eux, une photo iPhone
  // (image/heic) était refusée et la pièce jointe n'arrivait jamais sur Drive —
  // donc invisible sur tous les postes sauf celui qui l'avait ajoutée.
  'image/heic','image/heif','image/heic-sequence','image/heif-sequence',
  'image/avif','image/bmp','image/tiff',
  'application/msword',                                                       // .doc
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',  // .docx
  'application/vnd.ms-excel',                                                 // .xls
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',        // .xlsx
  'text/csv'                                                                  // .csv
];
const MAX_FILE_BYTES_ = 10 * 1024 * 1024; // 10 Mo

// Déduit le type MIME depuis l'extension du fichier — certains navigateurs n'envoient
// pas file.type pour les .docx/.xlsx (vide ou "application/octet-stream").
const EXT_MIMES_ = {
  jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', gif:'image/gif',
  heic:'image/heic', heif:'image/heif', avif:'image/avif', bmp:'image/bmp', tif:'image/tiff', tiff:'image/tiff',
  pdf:'application/pdf',
  doc:'application/msword',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls:'application/vnd.ms-excel',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv:'text/csv'
};
function _mimeFromExt_(fileName) {
  const ext = String(fileName || '').split('.').pop().toLowerCase();
  return EXT_MIMES_[ext] || '';
}

function _getPOSAttachmentsFolder() {
  const FOLDER_NAME = 'POS_PiecesJointes';
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
  // Rendre le dossier accessible à tous sans compte Google
  try {
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch(e) { /* ignore si déjà configuré */ }
  return folder;
}

function handleGetDriveFolderUrl() {
  try {
    const folder = _getPOSAttachmentsFolder();
    const folderId = folder.getId();
    // URL directe — accessible sans compte Google (anyone with link)
    return {
      ok: true,
      url: 'https://drive.google.com/drive/folders/' + folderId + '?usp=sharing',
      folderId: folderId
    };
  } catch(e) {
    return { ok:false, error: e.message };
  }
}

function handleGetSharedFiles() {
  try {
    const folder = _getPOSAttachmentsFolder();
    const files  = [];
    const it     = folder.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      files.push({
        id       : f.getId(),
        name     : f.getName(),
        mimeType : f.getMimeType(),
        size     : f.getSize(),
        date     : f.getDateCreated().toISOString(),
        viewUrl  : 'https://drive.google.com/uc?id=' + f.getId() + '&export=view',
        dlUrl    : 'https://drive.google.com/uc?id=' + f.getId() + '&export=download'
      });
    }
    // Plus récents en premier
    files.sort((a, b) => new Date(b.date) - new Date(a.date));
    return { ok: true, files: files };
  } catch(e) {
    return { ok: false, error: e.message };
  }
}

function handleUploadFile(data) {
  try {
    const fileName = data.fileName || ('fichier_' + Date.now());
    // Certains navigateurs n'envoient pas le type MIME des .docx/.xlsx (vide ou
    // application/octet-stream) → le déduire de l'extension du nom de fichier.
    let mimeType = data.mimeType || '';
    if (!mimeType || mimeType === 'application/octet-stream') {
      mimeType = _mimeFromExt_(fileName) || mimeType || 'application/octet-stream';
    }

    // Validation du type MIME
    if (!ALLOWED_MIMES_.includes(mimeType)) {
      return { ok:false, error:'Type non autorisé (' + mimeType + '). Formats acceptés : images, PDF, Word, Excel.' };
    }

    const base64     = data.base64Data || '';
    const base64Pure = base64.includes(',') ? base64.split(',')[1] : base64;
    const bytes      = Utilities.base64Decode(base64Pure);

    // Validation de la taille (10 Mo max)
    if (bytes.length > MAX_FILE_BYTES_) {
      return { ok:false, error:'Fichier trop volumineux (' + Math.round(bytes.length / 1048576) + ' Mo, max 10 Mo).' };
    }

    const blob   = Utilities.newBlob(bytes, mimeType, fileName);

    // ── DESTINATION — créer là où le partage marche, PUIS ranger ──────────────
    // Créer le fichier directement dans l'arborescence du client était un piège :
    // le fichier arrivait bien, mais `setSharing(ANYONE_WITH_LINK)` y est REFUSÉ
    // par Drive (« Accès refusé : DriveApp. »), alors qu'il passe dans
    // POS_PiecesJointes — ce dossier-là est partagé par lien, l'enfant hérite.
    // L'exception remontait au catch général : le serveur répondait ok:false bien
    // que le fichier soit sur Drive, et le POS, qui lit un ok:false comme un refus
    // définitif, jetait la pièce jointe. 24 épreuves du 15 au 17 décembre 2026 ont
    // ainsi leur fichier sur Drive et aucun lien dans la feuille.
    // On crée donc à plat (le partage y fonctionne), on partage, puis on DÉPLACE
    // dans POS_Clients/<CLIENT>/<N° commande>/<étape> : le déplacement garde
    // l'identifiant, le lien ET la permission — c'est déjà ce que fait
    // handleRangerFichiersBat pour les ~800 fichiers historiques.
    // Un échec du rangement ne coûte donc plus rien : le fichier reste à plat,
    // exactement comme avant le rangement par client, et son lien fonctionne.
    let folderUrl = '', warn = '', target = null;
    const routeKind = _uploadKind_(data.kind);
    if (data.dossierId && routeKind) {
      let arbo = _dossierDriveFolders_(String(data.dossierId), data.numeroDossier, data.client, data.user, false);
      if (arbo.ok) {
        try { target = DriveApp.getFolderById(arbo.subs[routeKind]); folderUrl = arbo.folderUrl; }
        catch (e) {
          // Sous-dossier supprime a la main : on reconstruit l'arborescence une fois.
          const redo = _dossierDriveFolders_(String(data.dossierId), data.numeroDossier, data.client, data.user, true);
          if (redo.ok) { try { target = DriveApp.getFolderById(redo.subs[routeKind]); folderUrl = redo.folderUrl; } catch (e2) { warn = 'rangé à plat : ' + e2.message; } }
          else warn = 'rangé à plat : ' + redo.error;
        }
      } else warn = 'rangé à plat : ' + arbo.error;
    }

    // Reprise après coupure : le POS réutilise le MÊME nom de fichier (il est
    // calculé une fois puis mémorisé). Si ce nom est déjà dans le sous-dossier du
    // dossier — dont le nom porte le dossierId, donc aucune collision possible
    // entre deux clients — on rend le fichier existant au lieu d'en créer un
    // jumeau. Trois exemplaires du même visuel traînent sur Drive à cause de ça.
    if (target) {
      const dup = target.getFilesByName(fileName);
      if (dup.hasNext()) {
        const old = dup.next();
        const oldId = old.getId();
        return { ok:true, fileId:oldId, fileName, folderUrl,
                 viewUrl:'https://drive.google.com/file/d/' + oldId + '/view',
                 dlUrl:'https://drive.google.com/uc?id=' + oldId + '&export=download',
                 warn: warn || 'fichier déjà monté — lien existant réutilisé' };
      }
    }

    const file = _getPOSAttachmentsFolder().createFile(blob);
    // Le partage est un confort (ouvrir le lien sans compte Google), jamais une
    // raison de perdre le fichier : s'il échoue, on le signale et on continue.
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
    catch (e) { warn = warn || ('partage du lien refusé : ' + e.message); }
    if (target) {
      try { file.moveTo(target); }
      catch (e) { warn = warn || ('rangé à plat : ' + e.message); }
    }

    const fileId  = file.getId();
    const viewUrl = 'https://drive.google.com/file/d/' + fileId + '/view';
    const dlUrl   = 'https://drive.google.com/uc?id=' + fileId + '&export=download';
    return { ok:true, fileId, viewUrl, dlUrl, fileName, folderUrl, warn };
  } catch(err) {
    return { ok:false, error: err.message };
  }
}

// ============================================================
// NOTIFICATIONS — partagées entre tous les opérateurs
// ============================================================
const SHEET_NOTIFS = 'Notifications';

function handleGetNotifs(data) {
  const since = data.since || '';
  const ss = getSS();
  const sh = ensureSheet(ss, SHEET_NOTIFS,
    ['ID','Timestamp','DossierID','NumeroDossier','EtapeCode','EtapeLabel','Operateur','Message']);

  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok: true, notifs: [] };

  // Lire uniquement les 300 dernières lignes (appendRow ajoute en bas → les plus récentes y sont)
  // Évite le scan linéaire de toute la feuille quand elle grossit
  const startRow = Math.max(2, lastRow - 299);
  const numRows  = lastRow - startRow + 1;
  const rows = sh.getRange(startRow, 1, numRows, 8).getValues()
    .filter(r => r[0]); // ignorer lignes vides

  const notifs = rows
    .map(r => ({
      id:            String(r[0]),
      timestamp:     String(r[1]),
      dossierId:     String(r[2]),
      numeroDossier: String(r[3]),
      etapeCode:     String(r[4]),
      etapeLabel:    String(r[5]),
      operateur:     String(r[6]),
      message:       String(r[7]),
      readBy:        []
    }))
    .filter(n => !since || n.timestamp >= since)
    .slice(-50); // 50 dernières suffisent pour un poll delta
  return { ok: true, notifs };
}

function handleSaveNotif(data) {
  const ss = getSS();
  const sh = ensureSheet(ss, SHEET_NOTIFS,
    ['ID','Timestamp','DossierID','NumeroDossier','EtapeCode','EtapeLabel','Operateur','Message']);
  // Certaines notifications sont DÉDUITES d'un état (retard de production) et portent
  // une clé déterministe : chaque poste ouvert constate le même retard et l'envoie de
  // son côté. On n'en garde qu'une, sinon l'atelier reçoit la même alerte N fois.
  const notifId = String(data.id || ('N_' + Date.now()));
  const lastRowN = sh.getLastRow();
  if (lastRowN > 1) {
    const dup = sh.getRange(2, 1, lastRowN - 1, 1)
      .createTextFinder(notifId).matchEntireCell(true).findNext();
    if (dup) return { ok:true, duplicate:true };
  }
  sh.appendRow([
    notifId,
    data.timestamp     || new Date().toISOString(),
    data.dossierId     || '',
    data.numeroDossier || '',
    data.etapeCode     || '',
    data.etapeLabel    || '',
    data.operateur     || '',
    data.message       || ''
  ]);
  return { ok: true };
}

// ============================================================
// MODIFICATIONS COMMANDES — demandes commerciaux + validation admin
// ============================================================
const SHEET_MODIFS = 'ModifsCommandes';
const MODIFS_HEADERS = ['ID','CommandeID','Timestamp','Auteur','AuteurLabel','Type','Changes','Reason','Statut','ResoluPar','ResoluLe','Motif'];

function handleSaveModif(data) {
  const ss = getSS();
  const sh = ensureSheet(ss, SHEET_MODIFS, MODIFS_HEADERS);
  // Une seule demande en attente par commande : marquer les anciennes "superseded"
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][1]) === String(data.commandeId) && String(rows[i][8]) === 'pending') {
      sh.getRange(i + 1, 9).setValue('superseded');
    }
  }
  sh.appendRow([
    data.id            || ('M_' + Date.now()),
    String(data.commandeId || ''),
    data.timestamp     || new Date().toISOString(),
    data.auteur        || '',
    data.auteurLabel   || '',
    data.type          || 'edit',
    JSON.stringify(data.changes || {}),
    data.reason        || '',
    'pending', '', '', ''
  ]);
  return { ok: true };
}

function handleGetModifs(data) {
  const ss = getSS();
  const sh = ensureSheet(ss, SHEET_MODIFS, MODIFS_HEADERS);
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok: true, modifs: [] };
  const startRow = Math.max(2, lastRow - 299);
  const rows = sh.getRange(startRow, 1, lastRow - startRow + 1, 12).getValues().filter(r => r[0]);
  const modifs = rows.map(r => ({
    id:          String(r[0]),
    commandeId:  String(r[1]),
    timestamp:   String(r[2]),
    auteur:      String(r[3]),
    auteurLabel: String(r[4]),
    type:        String(r[5]),
    changes:     (function(){ try { return JSON.parse(r[6] || '{}'); } catch(e) { return {}; } })(),
    reason:      String(r[7]),
    statut:      String(r[8]),
    resoluPar:   String(r[9]),
    resoluLe:    String(r[10]),
    motif:       String(r[11])
  }));
  return { ok: true, modifs };
}

function handleResolveModif(data) {
  const sh = getSS().getSheetByName(SHEET_MODIFS);
  if (!sh) return { ok: false, error: 'Feuille ModifsCommandes introuvable' };
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(data.id)) {
      sh.getRange(i + 1, 9).setValue(data.statut || 'approved');
      sh.getRange(i + 1, 10).setValue(data.resoluPar || '');
      sh.getRange(i + 1, 11).setValue(new Date().toISOString());
      sh.getRange(i + 1, 12).setValue(data.motif || '');
      return { ok: true };
    }
  }
  return { ok: false, error: 'Demande introuvable' };
}

// ============================================================
// CONFIG BOUTIQUE — partagée entre tous les postes
// ============================================================
const SHEET_CONFIG = 'ConfigBoutique';

function handleSaveShopConfig(data) {
  const ss = getSS();
  const sh = ensureSheet(ss, SHEET_CONFIG, ['Cle', 'Valeur', 'MiseAJour']);
  const config = data.config || {};
  const now = new Date();

  // Lire les lignes existantes pour savoir quelles clés existent déjà
  const rows = sh.getDataRange().getValues();
  const keyMap = {}; // cle → numéro de ligne (1-based)
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0]) keyMap[String(rows[i][0])] = i + 1;
  }

  // Sauvegarder chaque clé de la config (une ligne par clé)
  Object.entries(config).forEach(([key, val]) => {
    const strVal = typeof val === 'object' ? JSON.stringify(val) : String(val);
    if (keyMap[key]) {
      sh.getRange(keyMap[key], 2, 1, 2).setValues([[strVal, now]]);
    } else {
      sh.appendRow([key, strVal, now]);
    }
  });

  return { ok: true };
}

function handleGetShopConfig() {
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_CONFIG);
  if (!sh) return { ok: true, config: {} };

  const rows = sh.getDataRange().getValues();
  const config = {};
  for (let i = 1; i < rows.length; i++) {
    const key = String(rows[i][0] || '').trim();
    const val = rows[i][1];
    if (!key) continue;
    try {
      const parsed = JSON.parse(val);
      config[key] = parsed;
    } catch(e) {
      config[key] = val;
    }
  }
  // Toujours inclure l'URL du dossier Drive partagé
  try {
    const folder = _getPOSAttachmentsFolder();
    config.driveFolderUrl = 'https://drive.google.com/drive/folders/' + folder.getId() + '?usp=sharing';
  } catch(e) { /* silencieux */ }
  return { ok: true, config };
}

// ============================================================
// BACKUP AUTOMATIQUE — copie quotidienne dans Google Drive
// ============================================================

function dailyBackup() {
  try {
    const now        = new Date();
    const tz         = Session.getScriptTimeZone();
    const dateStr    = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
    const backupName = 'Backup_POS_' + dateStr;
    const folderName = 'POS_Backups';

    const folders = DriveApp.getFoldersByName(folderName);
    const folder  = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);

    // Supprimer les backups de plus de 30 jours
    const files = folder.getFiles();
    const limit = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    while (files.hasNext()) {
      const f = files.next();
      if (f.getDateCreated() < limit) f.setTrashed(true);
    }

    // Copier le fichier Sheets entier
    const file = DriveApp.getFileById(SHEET_ID);
    file.makeCopy(backupName, folder);

    _logAction_('BACKUP_AUTO', 'système', backupName + ' créé dans ' + folderName);
    return { ok:true, message:'Backup créé : ' + backupName };
  } catch(err) {
    _logAction_('BACKUP_ERREUR', 'système', err.message);
    return { ok:false, error:err.message };
  }
}

function createDailyBackupTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  const exists   = triggers.some(t => t.getHandlerFunction() === 'dailyBackup');
  if (!exists) {
    ScriptApp.newTrigger('dailyBackup')
      .timeBased().atHour(2).everyDays(1).create();
  }
  return { ok:true, message:'Trigger backup quotidien ' + (exists ? 'déjà actif' : 'créé (2h du matin)') };
}

// ============================================================
// RYTHME DE PRODUCTION — sauvegarde / lecture
// ============================================================

function handleSaveRythme(data) {
  const ss  = getSS();
  const sh  = ensureSheet(ss, SHEET_CONFIG, ['Cle', 'Valeur', 'MiseAJour']);
  const key = 'rythme_production';
  const val = JSON.stringify(data.rythme || {});
  const now = new Date();

  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === key) {
      sh.getRange(i + 1, 2, 1, 2).setValues([[val, now]]);
      return { ok: true };
    }
  }
  sh.appendRow([key, val, now]);
  return { ok: true };
}

// (Ancien handleGetJournal simple — remplacé par la version enrichie plus haut,
//  qui fusionne JournalAcces + ModifsCommandes et renvoie { events } avec cat/label.)

function handleGetRythme() {
  const ss = getSS();
  const sh = ss.getSheetByName(SHEET_CONFIG);
  if (!sh) return { ok: true, rythme: null };

  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === 'rythme_production') {
      try   { return { ok: true, rythme: JSON.parse(rows[i][1]) }; }
      catch (e) { return { ok: true, rythme: null }; }
    }
  }
  return { ok: true, rythme: null };
}

// ============================================================
// MATIÈRES PREMIÈRES — stock de l'atelier (distinct des Produits)
// Deux feuilles, deux rôles :
//  • Matieres           = l'état courant d'une matière (une ligne par matière,
//                         réécrite sur place) : stock, seuil, prix, fournisseur.
//  • MouvementsMatieres = le journal (une ligne par mouvement, jamais réécrite).
// Le stock n'est JAMAIS modifié à la main dans la fiche : il ne bouge que par
// un mouvement (handleMouvementMatiere), sous LockService, et chaque mouvement
// garde Stock_Avant / Stock_Apres — sans quoi un inventaire n'est pas auditable.
// Les Produits (feuille Produits) restent le stock marchand revendu en caisse.
// ============================================================
const SHEET_MATIERES = 'Matieres';
// Conditionnement/QteParCond : ce qu'on achète (« rouleau de 50 m ») face à
// l'unité de suivi (« m »). Une entrée saisie en conditionnement est convertie.
const MATIERE_HEADERS = ['ID','Code','Designation','Categorie','Unite','Stock',
  'SeuilAlerte','PrixAchat','Conditionnement','QteParCond','Fournisseur',
  'Emplacement','Notes','Actif','CreePar','Timestamp','DateMAJ'];

const SHEET_MVT_MATIERES = 'MouvementsMatieres';
const MVT_MATIERE_HEADERS = ['ID','Horodatage','Date','Heure','MatiereID','Code',
  'Designation','Type','Quantite','Unite','Stock_Avant','Stock_Apres',
  'PrixUnitaire','Montant','Motif','Fournisseur','Ref_Dossier','Ref_Achat',
  'Operateur','Note'];

// Types de mouvement. AJUSTEMENT porte la quantité COMPTÉE (stock réel après
// inventaire physique), pas un delta : le delta en est déduit.
const MVT_TYPES_ = ['ENTREE','SORTIE','AJUSTEMENT'];

function _matSheet_()    { return ensureSheet(getSS(), SHEET_MATIERES, MATIERE_HEADERS); }
function _matMvtSheet_() { return ensureSheet(getSS(), SHEET_MVT_MATIERES, MVT_MATIERE_HEADERS); }

// Ajoute les colonnes manquantes sur une feuille créée par une version antérieure.
function _ensureMatiereHeaders_(sh) {
  if (sh.getLastColumn() < MATIERE_HEADERS.length) {
    sh.getRange(1, 1, 1, MATIERE_HEADERS.length).setValues([MATIERE_HEADERS])
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }
}

function _matNum_(v) { const n = Number(v); return isNaN(n) ? 0 : n; }

function _matRowToObj_(r) {
  return {
    id:              String(r[0]),
    code:            String(r[1]  || ''),
    designation:     String(r[2]  || ''),
    categorie:       String(r[3]  || ''),
    unite:           String(r[4]  || 'unité'),
    stock:           _matNum_(r[5]),
    seuil:           _matNum_(r[6]),
    prixAchat:       _matNum_(r[7]),
    conditionnement: String(r[8]  || ''),
    qteParCond:      _matNum_(r[9]),
    fournisseur:     String(r[10] || ''),
    emplacement:     String(r[11] || ''),
    notes:           String(r[12] || ''),
    actif:           String(r[13] || 'OUI').toUpperCase() !== 'NON',
    creePar:         String(r[14] || ''),
    timestamp:       String(r[15] || ''),
    dateMAJ:         String(r[16] || '')
  };
}

function handleGetMatieres(data) {
  const sh = _matSheet_();
  _ensureMatiereHeaders_(sh);
  const rows = sh.getDataRange().getValues().slice(1);
  const matieres = rows.filter(function(r) { return r[0]; }).map(_matRowToObj_);
  return { ok:true, matieres:matieres };
}

// Journal des mouvements, du plus récent au plus ancien. `limit` borne la
// réponse (défaut 400) : le journal grossit sans fin, le front n'en affiche
// qu'une tranche. `matiereId` filtre sur une matière (fiche détail).
function handleGetMouvementsMatieres(data) {
  const sh = _matMvtSheet_();
  const rows = sh.getDataRange().getValues().slice(1);
  const filtId = data && data.matiereId ? String(data.matiereId) : '';
  const limit  = Math.max(1, Math.min(2000, _matNum_(data && data.limit) || 400));
  const mouvements = rows.filter(function(r) {
    return r[0] && (!filtId || String(r[4]) === filtId);
  }).map(function(r) {
    return {
      id:          String(r[0]),
      horodatage:  String(r[1]  || ''),
      date:        String(r[2]  || ''),
      heure:       String(r[3]  || ''),
      matiereId:   String(r[4]  || ''),
      code:        String(r[5]  || ''),
      designation: String(r[6]  || ''),
      type:        String(r[7]  || ''),
      quantite:    _matNum_(r[8]),
      unite:       String(r[9]  || ''),
      stockAvant:  _matNum_(r[10]),
      stockApres:  _matNum_(r[11]),
      prixUnitaire:_matNum_(r[12]),
      montant:     _matNum_(r[13]),
      motif:       String(r[14] || ''),
      fournisseur: String(r[15] || ''),
      refDossier:  String(r[16] || ''),
      refAchat:    String(r[17] || ''),
      operateur:   String(r[18] || ''),
      note:        String(r[19] || '')
    };
  });
  mouvements.reverse();
  return { ok:true, mouvements:mouvements.slice(0, limit) };
}

// Crée ou met à jour une fiche matière. Le Stock n'est pris en compte qu'à la
// CRÉATION (stock initial, tracé comme une ENTREE « Stock initial ») : ensuite
// il n'appartient plus qu'aux mouvements, pour que le journal reste la vérité.
function handleSaveMatiere(data) {
  const m = data.matiere;
  if (!m || !m.id) return { ok:false, error:'matiere.id requis' };
  if (!String(m.designation || '').trim()) return { ok:false, error:'Désignation requise' };
  const sh = _matSheet_();
  _ensureMatiereHeaders_(sh);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    const rows = sh.getDataRange().getValues();
    const now  = new Date();
    const tz   = Session.getScriptTimeZone();
    const nowStr = Utilities.formatDate(now, tz, 'dd/MM/yyyy HH:mm');

    // Code unique : deux matières au même code rendraient le journal illisible.
    const code = String(m.code || '').trim();
    if (code) {
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][1] || '').trim().toLowerCase() === code.toLowerCase()
            && String(rows[i][0]) !== String(m.id)) {
          return { ok:false, error:'Le code ' + code + ' est déjà utilisé par ' + (rows[i][2] || 'une autre matière') };
        }
      }
    }

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(m.id)) {
        // Mise à jour : on conserve le stock de la feuille, pas celui du client.
        const row = [
          String(m.id), code, String(m.designation || ''), String(m.categorie || ''),
          String(m.unite || 'unité'), _matNum_(rows[i][5]), _matNum_(m.seuil),
          _matNum_(m.prixAchat), String(m.conditionnement || ''), _matNum_(m.qteParCond),
          String(m.fournisseur || ''), String(m.emplacement || ''), String(m.notes || ''),
          (m.actif === false ? 'NON' : 'OUI'), String(rows[i][14] || ''),
          String(rows[i][15] || ''), nowStr
        ];
        sh.getRange(i + 1, 1, 1, row.length).setValues([row]);
        return { ok:true, updated:true, stock:_matNum_(rows[i][5]) };
      }
    }

    const stockInit = _matNum_(m.stock);
    sh.appendRow([
      String(m.id), code, String(m.designation || ''), String(m.categorie || ''),
      String(m.unite || 'unité'), stockInit, _matNum_(m.seuil), _matNum_(m.prixAchat),
      String(m.conditionnement || ''), _matNum_(m.qteParCond), String(m.fournisseur || ''),
      String(m.emplacement || ''), String(m.notes || ''), (m.actif === false ? 'NON' : 'OUI'),
      String(m.creePar || ''), now.toISOString(), nowStr
    ]);
    if (stockInit > 0) {
      _matLogMvt_({
        matiereId:String(m.id), code:code, designation:String(m.designation || ''),
        type:'ENTREE', quantite:stockInit, unite:String(m.unite || 'unité'),
        stockAvant:0, stockApres:stockInit, prixUnitaire:_matNum_(m.prixAchat),
        motif:'Stock initial', fournisseur:String(m.fournisseur || ''),
        operateur:String(m.creePar || ''), note:'Création de la fiche matière'
      });
    }
    return { ok:true, created:true, stock:stockInit };
  } finally { try { lock.releaseLock(); } catch(e) {} }
}

// Supprime la fiche. Le journal des mouvements est CONSERVÉ : l'historique d'une
// matière retirée du catalogue reste consultable (et la valorisation passée juste).
function handleDeleteMatiere(data) {
  if (!data.id) return { ok:false, error:'id requis' };
  const sh = _matSheet_();
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(data.id)) {
      sh.deleteRow(i + 1);
      _logAction_('deleteMatiere', data.operateur || data.username,
        (rows[i][1] || '') + ' ' + (rows[i][2] || '') + ' - stock ' + rows[i][5]);
      return { ok:true, deleted:true };
    }
  }
  return { ok:true, deleted:false };
}

function _matLogMvt_(mv) {
  const sh  = _matMvtSheet_();
  const now = new Date();
  const tz  = Session.getScriptTimeZone();
  const qte = _matNum_(mv.quantite);
  sh.appendRow([
    'MVT' + now.getTime() + Math.floor(Math.random() * 1000),
    now.toISOString(),
    Utilities.formatDate(now, tz, 'dd/MM/yyyy'),
    Utilities.formatDate(now, tz, 'HH:mm'),
    String(mv.matiereId || ''), String(mv.code || ''), String(mv.designation || ''),
    String(mv.type || ''), qte, String(mv.unite || ''),
    _matNum_(mv.stockAvant), _matNum_(mv.stockApres),
    _matNum_(mv.prixUnitaire), _matNum_(mv.prixUnitaire) * Math.abs(qte),
    String(mv.motif || ''), String(mv.fournisseur || ''),
    String(mv.refDossier || ''), String(mv.refAchat || ''),
    String(mv.operateur || ''), String(mv.note || '')
  ]);
}

// Le cœur du module : applique un mouvement et met le stock à jour de façon
// atomique (LockService), puis trace. ENTREE/SORTIE = delta, AJUSTEMENT =
// quantité comptée. Une sortie qui ferait passer le stock sous zéro est REFUSÉE
// (sauf force:true) : un stock négatif cache toujours une entrée non saisie.
function handleMouvementMatiere(data) {
  const id   = String(data.matiereId || '');
  const type = String(data.type || '').toUpperCase();
  if (!id) return { ok:false, error:'matiereId requis' };
  if (MVT_TYPES_.indexOf(type) < 0) return { ok:false, error:'Type inconnu: ' + type };
  let qte = _matNum_(data.quantite);
  if (type !== 'AJUSTEMENT' && qte <= 0) return { ok:false, error:'Quantité doit être supérieure à 0' };
  if (type === 'AJUSTEMENT' && qte < 0)  return { ok:false, error:'Le stock compté ne peut pas être négatif' };

  const sh = _matSheet_();
  _ensureMatiereHeaders_(sh);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const rows = sh.getDataRange().getValues();
    let line = -1;
    for (let i = 1; i < rows.length; i++) { if (String(rows[i][0]) === id) { line = i; break; } }
    if (line < 0) return { ok:false, error:'Matière introuvable: ' + id };

    const m     = _matRowToObj_(rows[line]);
    const avant = m.stock;
    // Une entrée peut être saisie en conditionnement (3 rouleaux de 50 m -> 150 m).
    if (type === 'ENTREE' && data.enConditionnement && m.qteParCond > 0) qte = qte * m.qteParCond;

    let apres, delta;
    if (type === 'ENTREE')      { delta = qte;  apres = avant + qte; }
    else if (type === 'SORTIE') { delta = -qte; apres = avant - qte; }
    else                        { apres = qte;  delta = apres - avant; }

    if (apres < 0 && !data.force) {
      return { ok:false, insuffisant:true, stock:avant,
               error:'Stock insuffisant : ' + avant + ' ' + m.unite + ' en stock, sortie de ' + qte + ' demandée' };
    }

    const tz = Session.getScriptTimeZone();
    sh.getRange(line + 1, 6).setValue(apres);                                                      // Stock
    sh.getRange(line + 1, 17).setValue(Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm'));  // DateMAJ
    // Le prix d'achat de la fiche suit la dernière entrée valorisée : sinon la
    // valorisation du stock resterait figée au prix du premier achat.
    const pu = _matNum_(data.prixUnitaire);
    if (type === 'ENTREE' && pu > 0) sh.getRange(line + 1, 8).setValue(pu);
    if (type === 'ENTREE' && String(data.fournisseur || '').trim()) {
      sh.getRange(line + 1, 11).setValue(String(data.fournisseur).trim());
    }

    _matLogMvt_({
      matiereId:id, code:m.code, designation:m.designation, type:type,
      quantite:(type === 'AJUSTEMENT' ? delta : qte), unite:m.unite,
      stockAvant:avant, stockApres:apres,
      prixUnitaire:(pu > 0 ? pu : m.prixAchat),
      motif:String(data.motif || ''), fournisseur:String(data.fournisseur || ''),
      refDossier:String(data.refDossier || ''), refAchat:String(data.refAchat || ''),
      operateur:String(data.operateur || data.username || ''), note:String(data.note || '')
    });

    return { ok:true, stock:apres, stockAvant:avant, delta:delta,
             alerte:(apres <= 0 ? 'RUPTURE' : (m.seuil > 0 && apres <= m.seuil ? 'FAIBLE' : '')) };
  } finally { try { lock.releaseLock(); } catch(e) {} }
}

// ============================================================
// SUIVI À DISTANCE — un seul appel, charge utile compacte
// ============================================================
// Pensé pour un assistant interrogé depuis un téléphone (« où en est-on ? »).
// Les getters existants renvoient TOUT : getDossiers = 300 dossiers,
// getTaches = 500 tâches, getLivraisonsJournal = 2 000 mouvements. Illisible
// et coûteux pour une question de pilotage.
//
// Ici on ne renvoie QUE ce qui est encore ouvert :
//   - dossiers dont le statut n'est pas LIVRE (le statut porte l'étape en cours)
//   - tâches dont le statut n'est pas TERMINE
//   - BAT sans décision (DecidedAt vide) — pas de valeur de statut en dur,
//     la colonne Statut est un texte libre
//   - courses EN_LIVRAISON + le journal des N derniers jours
//
// Lecture seule, aucune écriture, aucun cache : l'appel est rare et doit être
// frais. Un rapport servi depuis un cache serait un rapport faux.
//
// Les lignes de test historiques (clé commençant par TEST) sont exclues.
// `perimetre.tronque*` dit si la pagination a coupé : le consommateur doit
// l'annoncer au lieu de conclure sur une lecture partielle.
//
// ── Dossiers DORMANTS ─────────────────────────────────────────────────────
// « Ouvert » ne suffit pas comme critère : au 16/11/2026 le classeur compte
// 855 dossiers non clôturés, dont la plupart sont au statut CREE sans aucune
// tâche, parfois vieux de plusieurs mois. Les renvoyer tous produit un JSON
// illisible ET fausse la lecture : 230 « retards » dont l'immense majorité
// sont des dossiers que personne n'a jamais fermés.
//
// On ne renvoie donc que les dossiers VIVANTS :
//   - échéance renseignée et pas au-delà de `horizon` jours (défaut 14), OU
//   - créés depuis moins de `fenetre` jours (défaut 30)
// Les autres sont COMPTÉS dans compteurs.dossiersDormants, jamais cachés :
// un dossier dormant reste un dossier à fermer, mais ce n'est pas du suivi
// du jour. Même logique pour les tâches (tachesDormantes).
//
// Paramètres : jours (journal, défaut 7, max 90), fenetre (30), horizon (14),
// limitDossiers (900), limitTaches (1200), dormants=1 pour tout voir.
//
// ── Réessai ───────────────────────────────────────────────────────────────
// La boutique écrit dans le classeur toute la journée. Une lecture de cinq
// feuilles tombe régulièrement sur « Invocations simultanées trop nombreuses »
// (constaté deux fois sur trois appels le 16/11/2026). Ce n'est pas une panne,
// c'est de la contention : on réessaie, au lieu de renvoyer une erreur que le
// consommateur prendrait pour un POS en vrac.
function handleGetSuivi(data) {
  var dernier = null;
  for (var essai = 0; essai < 3; essai++) {
    try {
      return _suiviPayload_(data);
    } catch (err) {
      dernier = err;
      if (essai < 2) Utilities.sleep(1200 * (essai + 1));
    }
  }
  return { ok:false, error:'Lecture impossible apres 3 essais : ' + (dernier && dernier.message) };
}

function _suiviPayload_(data) {
  data = data || {};
  var ss  = getSS();
  var tz  = ss.getSpreadsheetTimeZone();
  var now = new Date();
  var jours   = Math.max(1, Math.min(90,  Number(data.jours)   || 7));
  var fenetre = Math.max(1, Math.min(365, Number(data.fenetre) || 30));
  var horizon = Math.max(1, Math.min(365, Number(data.horizon) || 14));
  var toutVoir = String(data.dormants || '') === '1';

  function jourPlus_(n) {
    return Utilities.formatDate(new Date(now.getTime() + n * 86400000), tz, 'yyyy-MM-dd');
  }
  var jourTxt   = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var depuisTxt = jourPlus_(-jours);
  var neufTxt   = jourPlus_(-fenetre);   // créé après cette date = récent
  var horizonTxt = jourPlus_(horizon);   // échéance avant cette date = imminente

  var dossiers = [], taches = [], bats = [], courses = [], journal = [];
  var candidatsLivres = [], aConfirmer = [];
  var retards = 0, parOperateur = {};
  var dossiersLus = 0, tachesLues = 0, dossiersDormants = 0, tachesDormantes = 0;
  var tronqueDossiers = false, tronqueTaches = false;

  // ── Dossiers encore ouverts ───────────────────────────────
  var shD = ss.getSheetByName(SHEET_DOSSIERS);
  if (shD && shD.getLastRow() > 1) {
    var lastD  = shD.getLastRow();
    var limD   = Math.max(50, Math.min(3000, Number(data.limitDossiers) || 900));
    var startD = Math.max(2, lastD - limD + 1);
    var nColsD = Math.max(12, Math.min(shD.getLastColumn(), COL_URGENT));
    var rowsD  = shD.getRange(startD, 1, lastD - startD + 1, nColsD).getValues();
    dossiersLus     = rowsD.length;
    tronqueDossiers = (lastD - 1) > dossiersLus;
    for (var i = 0; i < rowsD.length; i++) {
      var r = rowsD[i];
      if (!r[0]) continue;
      var statut = String(r[5] || '');
      var ech  = _fmtDateCell_(r[8]);
      var cree = _fmtDateCell_(r[7]);
      var em   = _etatsManuelsFromCell_(r[COL_ETATS_MANUELS - 1]);
      // « Livré » côté production : par le statut calculé, ou par un état posé
      // à la main sur l'étape LIVRE. Les deux disent la même chose.
      var livreDeclare = (statut === 'LIVRE') ||
        !!(em && em.LIVRE && String(em.LIVRE.st || '') === 'TERMINE');

      // Candidat au croisement avec le journal : la production dit « livré »,
      // seul LivraisonsJournal le prouve. On ne remonte pas au-delà de la
      // fenêtre, sinon tout l'historique ancien reviendrait à confirmer.
      if (livreDeclare && ((cree && cree >= neufTxt) || (ech && ech >= neufTxt))) {
        candidatsLivres.push({ num: String(r[1] || ''), client: String(r[2] || ''),
          produit: String(r[3] || ''), qte: Number(r[4]) || 0, echeance: ech,
          etape: statut, srcId: _refSource_(r[10]), origine: _origineSource_(r[10]) });
      }
      if (statut === 'LIVRE') continue;

      // Vivant = échéance dans l'horizon (ou déjà dépassée), ou créé récemment.
      var vivant = (ech && ech <= horizonTxt) || (cree && cree >= neufTxt);
      if (!vivant && !toutVoir) { dossiersDormants++; continue; }
      var d = {
        num: String(r[1] || ''), client: String(r[2] || ''),
        produit: String(r[3] || ''), qte: Number(r[4]) || 0,
        etape: statut, prog: Number(r[6]) || 0,
        echeance: ech, priorite: String(r[9] || ''), source: String(r[10] || '')
      };
      if (ech && ech < jourTxt) { d.retard = true; retards++; }
      var inst = _installationFromCell_(r[COL_INSTALLATION - 1]);
      if (inst && inst.on) d.installation = true;
      var urg = _urgentFromCell_(r[COL_URGENT - 1]);
      if (urg && urg.on) d.urgent = true;
      // Étapes validées à la main : elles REMPLACENT le pointage, donc une étape
      // sans tâche pointée n'est pas forcément une étape non faite.
      var emTxt = [];
      for (var code in em) {
        if (em.hasOwnProperty(code)) emTxt.push(code + '=' + String((em[code] && em[code].st) || ''));
      }
      if (emTxt.length) d.etatsManuels = emTxt.join(' ');
      dossiers.push(d);
    }
    dossiers.reverse();
  }

  // ── Tâches non terminées ──────────────────────────────────
  var shT = ss.getSheetByName(SHEET_TACHES);
  if (shT && shT.getLastRow() > 1) {
    var lastT  = shT.getLastRow();
    var limT   = Math.max(50, Math.min(4000, Number(data.limitTaches) || 1200));
    var startT = Math.max(2, lastT - limT + 1);
    var nColsT = Math.max(12, shT.getLastColumn());
    var rowsT  = shT.getRange(startT, 1, lastT - startT + 1, nColsT).getValues();
    tachesLues    = rowsT.length;
    tronqueTaches = (lastT - 1) > tachesLues;
    for (var j = 0; j < rowsT.length; j++) {
      var t = rowsT[j];
      if (!t[0]) continue;
      if (String(t[6] || '') === 'TERMINE') continue;
      var op = String(t[5] || '');
      var o = { num: String(t[2] || ''), etape: String(t[3] || ''),
                operateur: op, statut: String(t[6] || '') };
      var da = t[7] ? new Date(t[7]) : null;
      if (da && !isNaN(da.getTime())) o.assignee = Utilities.formatDate(da, tz, 'yyyy-MM-dd');
      if (t[13]) o.echeance = (t[13] instanceof Date)
        ? Utilities.formatDate(t[13], tz, 'yyyy-MM-dd') : String(t[13]);
      // Même tri que les dossiers : une tâche assignée il y a trois mois et
      // jamais pointée n'est pas le travail du jour.
      var vivante = o.echeance ? true : (o.assignee ? (o.assignee >= neufTxt) : false);
      if (!vivante && !toutVoir) { tachesDormantes++; continue; }
      if (t[15]) o.equipe = String(t[15]);
      taches.push(o);
      if (op) parOperateur[op] = (parOperateur[op] || 0) + 1;
    }
    taches.reverse();
  }

  // ── BAT en attente de décision ────────────────────────────
  var shB = ss.getSheetByName(SHEET_BATS);
  if (shB && shB.getLastRow() > 1) {
    var lastB  = shB.getLastRow();
    var startB = Math.max(2, lastB - 399);
    var widthB = Math.min(BAT_HEADERS_.length, shB.getLastColumn());
    var rowsB  = shB.getRange(startB, 1, lastB - startB + 1, widthB).getValues();
    for (var k = 0; k < rowsB.length; k++) {
      var b = rowsB[k];
      if (!b[0]) continue;
      if (String(b[15] || '').trim()) continue;   // DecidedAt rempli = déjà tranché
      bats.push({ num: String(b[2] || ''), version: Number(b[3]) || 1,
                  statut: String(b[4] || ''), envoyeLe: String(b[13] || ''),
                  kind: (String(b[17] || '').toLowerCase() === 'simulation') ? 'simulation' : 'bat' });
    }
    bats.reverse();
  }

  // ── Courses encore en rue ─────────────────────────────────
  var shL = ss.getSheetByName(SHEET_LIVRAISONS);
  if (shL && shL.getLastRow() > 1) {
    var widthL = Math.min(LIVRAISON_HEADERS_.length, shL.getLastColumn());
    var rowsL  = shL.getRange(2, 1, shL.getLastRow() - 1, widthL).getValues();
    for (var m = 0; m < rowsL.length; m++) {
      var l = rowsL[m];
      if (!l[0] || String(l[0]).indexOf('TEST') === 0) continue;
      if (String(l[5] || '') !== 'EN_LIVRAISON') continue;
      courses.push({ ref: String(l[3] || ''), client: String(l[4] || ''),
                     coursier: String(l[6] || ''), depart: String(l[7] || '') });
    }
  }

  // ── Journal des N derniers jours ──────────────────────────
  var shJ = ss.getSheetByName(SHEET_LIV_JOURNAL);
  if (shJ && shJ.getLastRow() > 1) {
    var lastJ  = shJ.getLastRow();
    var startJ = Math.max(2, lastJ - 999);
    var widthJ = Math.min(LIV_JOURNAL_HEADERS_.length, shJ.getLastColumn());
    var rowsJ  = shJ.getRange(startJ, 1, lastJ - startJ + 1, widthJ).getValues();
    for (var n = 0; n < rowsJ.length; n++) {
      var g = rowsJ[n];
      if (!g[3] || String(g[3]).indexOf('TEST') === 0) continue;
      var dIso = _fmtDateCell_(g[1]);
      if (dIso && dIso < depuisTxt) continue;
      journal.push({ date: dIso, heure: _cellTxt_(g[2], 'HH:mm'),
                     ref: String(g[6] || ''), client: String(g[7] || ''),
                     mouvement: String(g[8] || ''), coursier: String(g[9] || ''),
                     note: String(g[10] || '') });
    }
    journal.reverse();
  }

  // ── Croisement production ↔ journal ───────────────────────
  // Règle 7 du suivi : une étape « LIVRE » ne confirme PAS une livraison.
  // Un dossier déclaré livré dont aucun mouvement LIVREE ne porte l'ID de sa
  // commande part en « à confirmer ». Un dossier sans ID source (créé à la
  // main) n'est pas vérifiable : il part aussi en « à confirmer », jamais en
  // « livré ». On ne conclut pas à la place de l'humain.
  var livreIds = {};
  if (rowsJ) {
    for (var q = 0; q < rowsJ.length; q++) {
      if (String(rowsJ[q][8] || '') === 'LIVREE') livreIds[String(rowsJ[q][5] || '')] = true;
    }
  }
  for (var c = 0; c < candidatsLivres.length; c++) {
    var cd = candidatsLivres[c];
    if (!cd.srcId || !livreIds[cd.srcId]) {
      if (!cd.srcId) cd.verifiable = false;
      aConfirmer.push(cd);
    }
  }
  aConfirmer.reverse();
  // compteurs.livraisonsDeclarees dit combien de dossiers ont été CONTRÔLÉS.
  // Sans lui, « 0 à confirmer » serait ambigu : tout va bien, ou le contrôle
  // n'a rien trouvé à contrôler ? Le rapport doit pouvoir dire « 73 vérifiées,
  // 0 anomalie » plutôt qu'un zéro muet.

  return {
    ok: true,
    genere: Utilities.formatDate(now, tz, "yyyy-MM-dd'T'HH:mm:ss"),
    fuseau: tz,
    perimetre: { jours: jours, fenetre: fenetre, horizon: horizon,
                 dossiersLus: dossiersLus, tachesLues: tachesLues,
                 tronqueDossiers: tronqueDossiers, tronqueTaches: tronqueTaches },
    compteurs: { dossiersOuverts: dossiers.length, dossiersEnRetard: retards,
                 dossiersDormants: dossiersDormants, tachesDormantes: tachesDormantes,
                 livraisonsDeclarees: candidatsLivres.length,
                 livraisonsAConfirmer: aConfirmer.length,
                 tachesOuvertes: taches.length, batsEnAttente: bats.length,
                 coursesEnCours: courses.length, mouvementsJournal: journal.length,
                 parOperateur: parOperateur },
    dossiers: dossiers,
    taches: taches,
    bats: bats,
    livraisons: { enCours: courses, journal: journal, aConfirmer: aConfirmer }
  };
}

// « Commande #Cmwiwm526tmbe » -> « Cmwiwm526tmbe ». C'est cet ID que le journal
// des livraisons porte en colonne ID : c'est la seule clé fiable entre un
// dossier de production et une course. Le NumeroDossier, lui, ne s'y trouve pas.
function _refSource_(src) {
  var s = String(src || '');
  var i = s.indexOf('#');
  return (i >= 0) ? s.substring(i + 1).trim() : '';
}

// D'où vient le dossier : 'commande', 'reservation' ou 'vente'. Seules les deux
// premières donnent lieu à une course (le journal ne connaît que ces `kind`).
// Une vente POS est retirée au comptoir : l'absence de mouvement LIVREE n'y est
// pas une anomalie, et le rapport doit pouvoir le dire au lieu de la compter
// comme une livraison douteuse.
function _origineSource_(src) {
  var s = String(src || '').toLowerCase();
  if (s.indexOf('vente') === 0)       return 'vente';
  if (s.indexOf('réservation') === 0 || s.indexOf('reservation') === 0) return 'reservation';
  if (s.indexOf('commande') === 0)    return 'commande';
  return '';
}

// ============================================================
// SUIVI BAT — vue Sheets qui se met à jour seule + arborescence Drive par client
// ============================================================
// Deux choses distinctes, volontairement séparées :
//
// 1. LA VUE (feuilles « SUIVI BAT » et « SUIVI BAT - DOSSIERS »). Elle n'est PAS
//    recopiée par le serveur : ce sont des FORMULES posées une fois, qui lisent la
//    feuille BATs. Le POS écrit un round → la vue suit dans la seconde, sans
//    déclencheur, sans quota, et même si le serveur ne tourne plus. `setupSuiviBat`
//    ne fait que (re)poser ces formules ; relancer l'action est sans danger.
//
// 2. L'ARBORESCENCE DRIVE. POS_Clients / <CLIENT> / <N° commande> / 4 sous-dossiers.
//    Créée à la volée au premier round d'un dossier, puis mémorisée dans la feuille
//    `DossiersDrive` — la clé est le DossierId, JAMAIS le numéro de commande : dans
//    la feuille BATs un même dossier porte parfois deux numéros selon le poste qui a
//    écrit la ligne (D_CMD_Cmsymi50e768l = « CMD-470 » et « CMD-260818-151243 »).
//    Le client et le numéro sont relus dans la feuille Dossiers, qui fait foi.

const SHEET_SUIVI_BAT      = 'SUIVI BAT';
const SHEET_SUIVI_BAT_DOSS = 'SUIVI BAT - DOSSIERS';
const SHEET_DRIVE_MAP      = 'DossiersDrive';
const DRIVE_MAP_HEADERS_   = ['DossierId','NumeroDossier','Client','FolderId','FolderUrl',
                              'SimulationsId','BatId','RetoursId','FinauxId','CreePar','CreeLe'];
const DRIVE_ROOT_CLIENTS_  = 'POS_Clients';
// Ordre numéroté pour que Drive les affiche dans l'ordre du cycle, pas par alphabet.
const DRIVE_SUBS_ = [
  { key:'simulation', name:'1-Simulations',     col:6 },
  { key:'bat',        name:'2-BAT',             col:7 },
  { key:'retour',     name:'3-Retours',         col:8 },
  { key:'final',      name:'4-Fichiers finaux', col:9 }
];

// ── Drive : helpers ────────────────────────────────────────

// Etape d'un fichier -> cle de sous-dossier. Une valeur inconnue renvoie ''
// (le fichier part alors dans POS_PiecesJointes) : mieux vaut un fichier a plat
// qu'un fichier range dans une branche inventee.
function _uploadKind_(kind) {
  var k = String(kind || '').trim().toLowerCase();
  if (k === 'simulation' || k === 'simu')             return 'simulation';
  if (k === 'bat' || k === 'epreuve')                 return 'bat';
  if (k === 'retour' || k === 'retours')              return 'retour';
  if (k === 'final' || k === 'finaux' || k === 'fichier') return 'final';
  return '';
}

// Drive accepte beaucoup de caractères, mais « / » dans un nom de dossier rend
// l'arborescence illisible et les noms de clients en contiennent (39 cas sur 973 :
// « GEFP/ AIna Andriamahefa », « Tahiry AD/SGEM »…).
function _safeFolderName_(s) {
  var t = String(s == null ? '' : s)
    .replace(/[\\\/:*?"<>|\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > 90) t = t.substring(0, 90).trim();
  return t || 'SANS NOM';
}

// getFoldersByName renvoie aussi les dossiers mis à la corbeille : un dossier
// supprimé ferait réutiliser une poubelle au lieu d'en recréer un.
function _folderChild_(parent, name) {
  var it = parent.getFoldersByName(name);
  while (it.hasNext()) {
    var f = it.next();
    try { if (f.isTrashed()) continue; } catch (_) {}
    return f;
  }
  return parent.createFolder(name);
}

function _driveClientsRoot_() {
  var it = DriveApp.getFoldersByName(DRIVE_ROOT_CLIENTS_);
  while (it.hasNext()) {
    var f = it.next();
    try { if (f.isTrashed()) continue; } catch (_) {}
    return f;
  }
  return DriveApp.createFolder(DRIVE_ROOT_CLIENTS_);
}

// Client + numéro d'un dossier, lus dans la feuille Dossiers (source de vérité).
// Un seul balayage par exécution : la feuille fait 2 900 lignes et le rangement
// en masse appelle cette fonction des centaines de fois.
var _dossiersInfoCache_ = null;
function _dossierInfo_(dossierId) {
  var key = String(dossierId || '').trim();
  if (!key) return null;
  if (!_dossiersInfoCache_) {
    _dossiersInfoCache_ = {};
    try {
      var sh = getSS().getSheetByName(SHEET_DOSSIERS);
      if (sh) {
        var last = sh.getLastRow();
        if (last > 1) {
          var rows = sh.getRange(2, 1, last - 1, 3).getValues();   // A=ID, B=NumeroDossier, C=Client
          for (var i = 0; i < rows.length; i++) {
            var id = String(rows[i][0] || '').trim();
            if (id) _dossiersInfoCache_[id] = { numeroDossier: String(rows[i][1] || '').trim(),
                                               client: String(rows[i][2] || '').trim() };
          }
        }
      }
    } catch (_) {}
  }
  return _dossiersInfoCache_[key] || null;
}

// Ligne de la feuille DossiersDrive pour ce dossier (cache de l'arborescence).
function _driveMapFind_(sh, dossierId) {
  var last = sh.getLastRow();
  if (last <= 1) return null;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  var rows = [];
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === String(dossierId).trim()) rows.push(i + 2);
  }
  if (!rows.length) return null;
  // Plusieurs lignes pour un même dossier : séquelle d'une double saisie d'avant le
  // verrou. On retient TOUJOURS la première, pour que les fichiers d'un dossier ne
  // se dispersent pas entre deux arborescences, et on le signale au journal.
  return { row: rows[0], doublons: rows.length,
           values: sh.getRange(rows[0], 1, 1, DRIVE_MAP_HEADERS_.length).getValues()[0] };
}

// Une ligne de la carte -> la forme que tous les appelants attendent.
function _arboFromRow_(id, v) {
  var subs = {};
  DRIVE_SUBS_.forEach(function (s) { subs[s.key] = String(v[s.col - 1] || ''); });
  _driveArboCache_[id] = { ok:true, created:false, folderId:String(v[3]),
                           folderUrl:String(v[4] || ''), client:String(v[2] || ''),
                           numeroDossier:String(v[1] || ''), subs:subs };
  return _driveArboCache_[id];
}

// Arborescence d'un dossier : la crée si besoin, la renvoie toujours sous la même
// forme. `force:true` la reconstruit (dossier Drive supprimé à la main).
// Ne lance jamais : l'appelant doit pouvoir se rabattre sur le dossier à plat.
//
// Cache par exécution : le rangement en masse appelle cette fonction une fois par
// LIGNE de BAT, soit plusieurs fois pour un dossier qui a quatre rounds. Sans cache,
// c'étaient ~800 lectures de la feuille DossiersDrive pour une passe, assez pour
// épuiser les 6 minutes d'Apps Script avant d'avoir déplacé grand-chose.
var _driveArboCache_ = {};
function _dossierDriveFolders_(dossierId, hintNumero, hintClient, user, force) {
  var id = String(dossierId || '').trim();
  if (!id) return { ok:false, error:'dossierId manquant' };
  if (!force && _driveArboCache_[id]) return _driveArboCache_[id];

  var ss = getSS();
  var sh = ensureSheet(ss, SHEET_DRIVE_MAP, DRIVE_MAP_HEADERS_);
  var found = _driveMapFind_(sh, id);
  if (found && found.doublons > 1) {
    _logAction_('BAT_DRIVE_MAP_DOUBLON', user || 'système',
                id + ' : ' + found.doublons + ' lignes dans ' + SHEET_DRIVE_MAP
                + ' — la première fait foi, les autres arborescences resteront vides');
  }

  // Chemin rapide, sans verrou : l'arborescence existe déjà, on ne crée rien. C'est
  // le cas de l'immense majorité des appels, et il ne doit rien attendre.
  if (found && !force && found.values[3]) return _arboFromRow_(id, found.values);

  // Verrou pris SÉPARÉMENT, et seulement pour créer. Deux BAT enregistrés dans la
  // même seconde pour un même dossier créaient chacun leur arborescence : le dossier
  // se retrouvait avec deux jeux de sous-dossiers et la carte avec deux lignes.
  // Ce verrou n'entoure QUE la création : l'enregistrement d'un BAT ne doit jamais
  // dépendre de Drive, donc un verrou indisponible n'est pas une panne mais un échec
  // doux. Les trois appelants savent se rabattre — dossier à plat pour un envoi,
  // simple saut pour addBat, erreur listée pour le rangement — et la prochaine
  // occasion créera ce qui manque.
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); }
  catch (e) { return { ok:false, error:'arborescence en cours de création par une autre saisie' }; }

  try {
    // Relecture APRÈS le verrou : pendant l'attente, l'autre exécution a pu créer le
    // dossier. Sans cette relecture, le verrou ne servirait à rien — on recréerait
    // par-dessus ce qui vient d'être fait.
    if (!force) {
      var again = _driveMapFind_(sh, id);
      if (again && again.values[3]) return _arboFromRow_(id, again.values);
      found = again || found;
    }

    var info   = _dossierInfo_(id) || {};
    var client = _safeFolderName_(info.client || hintClient || 'SANS CLIENT');
    var numero = _safeFolderName_(info.numeroDossier || hintNumero || id);

    var root       = _driveClientsRoot_();
    var fClient    = _folderChild_(root, client);
    var fDossier   = _folderChild_(fClient, numero);
    var subs = {};
    DRIVE_SUBS_.forEach(function (s) { subs[s.key] = _folderChild_(fDossier, s.name).getId(); });

    var folderId  = fDossier.getId();
    var folderUrl = 'https://drive.google.com/drive/folders/' + folderId;
    var row = [id, numero, client, folderId, folderUrl,
               subs.simulation, subs.bat, subs.retour, subs.final,
               String(user || 'système'), new Date()];

    if (found) sh.getRange(found.row, 1, 1, row.length).setValues([row]);
    else       sh.appendRow(row);

    _logAction_('BAT_DRIVE_ARBO', user || 'système', client + ' / ' + numero + ' (' + id + ')');
    _driveArboCache_[id] = { ok:true, created:true, folderId:folderId, folderUrl:folderUrl,
                             client:client, numeroDossier:numero, subs:subs };
    return _driveArboCache_[id];
  } catch (e) {
    return { ok:false, error:e.message };
  } finally {
    try { lock.releaseLock(); } catch (e) { /* déjà relâché ou expiré */ }
  }
}

// Action POST : le POS demande (et crée au besoin) le dossier Drive d'un dossier
// de production. En POST seulement — elle écrit sur Drive et dans la feuille.
function handleGetDossierDriveFolder(data) {
  var r = _dossierDriveFolders_(data.dossierId, data.numeroDossier, data.client, data.user, data.force === true);
  if (!r.ok) return { ok:false, error:r.error || 'arborescence indisponible' };
  return { ok:true, folderId:r.folderId, folderUrl:r.folderUrl, client:r.client,
           numeroDossier:r.numeroDossier, subs:r.subs, created:r.created };
}

// ── Rangement des fichiers déjà sur Drive ──────────────────
// Les ~800 fichiers de BAT existants sont à plat dans POS_PiecesJointes. Les
// DÉPLACER (et non les copier) garde leur ID, donc tous les liens déjà écrits
// dans la feuille BATs et affichés par le POS restent valides.
//
// Mode PLAN par défaut (`appliquer` absent ou faux) : ne touche RIEN, décrit ce
// qui serait déplacé. Le plan ne vérifie pas les parents actuels de chaque
// fichier (ce serait un appel Drive par fichier, soit le coût du rangement
// lui-même) : il peut donc annoncer des déplacements déjà faits. Le mode réel,
// lui, saute un fichier déjà au bon endroit.
//
// Reprend là où il s'est arrêté (curseur en ScriptProperties) : Apps Script
// coupe à 6 minutes et il y a plusieurs centaines de fichiers à déplacer.
function _driveIdFromUrl_(url) {
  var s = String(url || '');
  var m = s.match(/\/d\/([-\w]{20,})/) || s.match(/[?&]id=([-\w]{20,})/);
  return m ? m[1] : '';
}

// Dossiers encore EN JEU, recalculés depuis la feuille — pas une liste figée, pour
// que l'action reste juste quand les BAT avancent. Même règle que la colonne
// « Dernier round ? » de la vue et que `_batBallState()` d'app.js :
//   round courant = le plus récent (CreatedAt, puis version, puis DecidedAt) ;
//   dossier terminé = ce round est un BAT (pas une simulation) et il est « valide ».
// Une SIMULATION validée ne termine rien : elle rend la main à la PAO pour le BAT.
function _batDossiersEnCours_(rows) {
  var best = {};
  for (var i = 0; i < rows.length; i++) {
    var r   = rows[i];
    var did = String(r[1] || '').trim();
    if (!did) continue;
    var cle = { cr: String(r[11] || ''), ver: Number(r[3]) || 0, de: String(r[15] || '') };
    var b   = best[did];
    if (!b || cle.cr > b.cle.cr
          || (cle.cr === b.cle.cr && cle.ver > b.cle.ver)
          || (cle.cr === b.cle.cr && cle.ver === b.cle.ver && cle.de > b.cle.de)) {
      best[did] = { cle: cle,
                    statut: String(r[4] || ''),
                    kind: (String(r[17] || '').toLowerCase() === 'simulation') ? 'simulation' : 'bat' };
    }
  }
  var enCours = {}, n = 0;
  for (var id in best) {
    var b = best[id];
    var termine = (b.statut === 'valide' && b.kind !== 'simulation');
    if (!termine) { enCours[id] = true; n++; }
  }
  return { set: enCours, nombre: n };
}

function handleRangerFichiersBat(data) {
  var appliquer = (data.appliquer === true || data.appliquer === 'true');
  var limite    = Math.max(1, Math.min(400, Number(data.limite) || 120));
  var user      = String(data.user || 'système');
  var enCoursSeul = (data.seulementEnCours === true || data.seulementEnCours === 'true');
  var props     = PropertiesService.getScriptProperties();
  // Curseur SÉPARÉ par périmètre : une passe « en cours » et une passe complète ne
  // parcourent pas les mêmes lignes, un curseur commun ferait sauter des fichiers.
  var CURSOR    = 'BAT_RANGEMENT_CURSEUR' + (enCoursSeul ? '_ENCOURS' : '');

  if (data.reset === true || data.reset === 'true') props.deleteProperty(CURSOR);

  var sh = getSS().getSheetByName(SHEET_BATS);
  if (!sh) return { ok:false, error:'Feuille BATs introuvable' };
  var last = sh.getLastRow();
  // Une feuille vide ne prouve rien (lecture ratée, feuille renommée) : s'abstenir.
  if (last <= 1) return { ok:false, error:'Feuille BATs vide — rien à ranger, ou lecture incomplète : vérifier avant d\'insister' };

  var width = Math.min(BAT_HEADERS_.length, sh.getLastColumn());
  var rows  = sh.getRange(2, 1, last - 1, width).getValues();

  // Un seul dossier demandé : on ignore le curseur, c'est un rattrapage ciblé.
  var only  = String(data.dossierId || '').trim();
  var start = only ? 0 : Math.max(0, Number(props.getProperty(CURSOR)) || 0);

  // Budget de TEMPS, la seule limite qui protège vraiment. Apps Script coupe à 6
  // minutes : une passe tuée ne sauvegarde pas son curseur, donc tout le parcours
  // est refait au prochain appel, et le client ne reçoit aucune réponse (pas de
  // redirection, rien à lire). Le coût réel n'est pas le fichier mais la création
  // d'une arborescence (~10 s : dossier client, dossier commande, 4 sous-dossiers),
  // donc compter les fichiers ne dit rien du temps écoulé. On s'arrête net à 4 min
  // 30 et on rend la main proprement, curseur enregistré.
  var t0 = Date.now();
  var BUDGET_MS = 270000;

  // Calculé AVANT la boucle : une seule passe sur les lignes, pas une par dossier.
  var jeu = enCoursSeul ? _batDossiersEnCours_(rows) : null;

  var out = { ok:true, mode: appliquer ? 'APPLIQUE' : 'PLAN',
              perimetre: enCoursSeul ? 'dossiers en cours seulement' : 'tous les dossiers',
              dossiersEnCours: jeu ? jeu.nombre : null, lignesTotal: rows.length,
              depuisLigne: start + 2, deplaces:0, dejaEnPlace:0, erreurs:[], exemples:[],
              dossiersTouches:0, fichiersVus:0, termine:false };
  var vusDossiers = {};
  var i = start;

  for (; i < rows.length; i++) {
    // La limite protège du quota Drive (un appel par fichier déplacé). Le PLAN ne
    // touche pas à Drive : il parcourt tout, sinon il annoncerait un travail plus
    // petit qu'il n'est et donnerait une fausse idée de l'ampleur.
    if (appliquer && out.fichiersVus >= limite) break;
    if (appliquer && (Date.now() - t0) > BUDGET_MS) { out.arretePourTemps = true; break; }
    var r   = rows[i];
    var did = String(r[1] || '').trim();
    if (!did) continue;
    if (only && did !== only) continue;
    if (enCoursSeul && !jeu.set[did]) continue;

    var kind = (String(r[17] || '').toLowerCase() === 'simulation') ? 'simulation' : 'bat';

    // Tous les fichiers du round : colonne Files (JSON) + les champs mono-fichier.
    var urls = [];
    if (r[16]) { try { var pf = JSON.parse(r[16]); if (Array.isArray(pf)) pf.forEach(function (f) { if (f && f.viewUrl) urls.push(f.viewUrl); }); } catch (_) {} }
    if (r[7]) urls.push(String(r[7]));

    var ids = {};
    urls.forEach(function (u) { var fid = _driveIdFromUrl_(u); if (fid) ids[fid] = true; });
    var fileIds = Object.keys(ids);
    if (!fileIds.length) continue;

    if (!vusDossiers[did]) { vusDossiers[did] = true; out.dossiersTouches++; }

    var arbo = null;
    if (appliquer) {
      arbo = _dossierDriveFolders_(did, String(r[2] || ''), '', user, false);
      if (!arbo.ok) { out.erreurs.push(did + ' : ' + arbo.error); continue; }
    }

    for (var k = 0; k < fileIds.length; k++) {
      if (appliquer && out.fichiersVus >= limite) break;
      out.fichiersVus++;
      if (!appliquer) {
        if (out.exemples.length < 20) {
          var info = _dossierInfo_(did) || {};
          out.exemples.push((info.client || '?') + ' / ' + (info.numeroDossier || did) + ' / '
                            + (kind === 'simulation' ? '1-Simulations' : '2-BAT') + ' ← ' + fileIds[k]);
        }
        continue;
      }
      try {
        var target = DriveApp.getFolderById(arbo.subs[kind]);
        var file   = DriveApp.getFileById(fileIds[k]);
        var deja   = false;
        var par    = file.getParents();
        while (par.hasNext()) { if (par.next().getId() === arbo.subs[kind]) { deja = true; break; } }
        if (deja) { out.dejaEnPlace++; continue; }
        file.moveTo(target);
        out.deplaces++;
      } catch (e) {
        if (out.erreurs.length < 30) out.erreurs.push(fileIds[k] + ' : ' + e.message);
      }
    }
  }

  if (!appliquer) {
    out.avertissement = 'PLAN : rien n\'a été touché. Le plan ne vérifie pas où se trouve '
      + 'déjà chaque fichier (ce serait un appel Drive par fichier, soit le coût du '
      + 'rangement lui-même) : il peut donc annoncer des déplacements déjà faits. '
      + 'L\'application, elle, saute un fichier déjà au bon endroit.';
    out.limiteParPasse = limite;
  }
  out.jusquaLigne = i + 1;
  out.termine     = (i >= rows.length);
  out.secondes    = Math.round((Date.now() - t0) / 1000);
  // ⚠️ Le curseur ne bouge QUE sur une application réelle. Le faire avancer en mode
  // PLAN ferait démarrer l'application d'après au milieu de la feuille : des fichiers
  // ne seraient jamais rangés, sans que rien ne le signale.
  if (!only && appliquer) {
    if (out.termine) props.deleteProperty(CURSOR);
    else props.setProperty(CURSOR, String(i));
  }
  if (appliquer) {
    _logAction_('BAT_DRIVE_RANGEMENT', user,
      out.deplaces + ' déplacés, ' + out.dejaEnPlace + ' déjà en place, lignes ' + out.depuisLigne + '→' + out.jusquaLigne
      + (out.termine ? ' (terminé)' : ' (à relancer)'));
  }
  return out;
}

// ── Rattrapage : rendre à une épreuve le fichier qu'elle a perdu ──────────
// Du 15 au 17 décembre 2026, `handleUploadFile` répondait ok:false alors que le
// fichier était bel et bien monté : le POS, qui lit un ok:false comme un refus
// définitif, effaçait sa copie locale. Résultat : des épreuves dont le visuel
// dort sur Drive, dans le bon sous-dossier, mais dont la feuille n'a aucun lien.
// La fiche annonce « pas de fichier joint » à la PAO comme au commercial.
//
// Cette action RECALCULE le rattachement au lieu d'exécuter une liste figée :
// elle repart de la feuille et de Drive, donc elle est juste par construction,
// elle est idempotente (un round qui a déjà un fichier n'est pas touché) et elle
// resservira si le cas se reproduit.
//
// Appariement : le POS nomme ses envois `<TAG>-<dossierId>-<horodatage>-<n>.<ext>`,
// où l'horodatage est posé juste après la création du round. Un fichier revient
// donc au round du MÊME dossier et du MÊME type dont la création précède, au plus
// près, cet horodatage — pas au plus récent, pas au premier venu.
//
// Mode PLAN par défaut : `appliquer:true` est exigé pour écrire quoi que ce soit.
// Le plan ne touche NI la feuille NI Drive, et ne crée aucune arborescence : un
// dossier sans arborescence est signalé, pas fabriqué.
function handleRattacherFichiersBat(data) {
  var appliquer = (data.appliquer === true || data.appliquer === 'true');
  var corbeille = (data.supprimerDoublons === true || data.supprimerDoublons === 'true');
  var only      = String(data.dossierId || '').trim();
  var limite    = Math.max(1, Math.min(200, Number(data.limite) || 80));
  var user      = String(data.user || 'système');
  var t0 = Date.now(), BUDGET_MS = 270000;

  var ss = getSS();
  var sh = ss.getSheetByName(SHEET_BATS);
  if (!sh) return { ok:false, error:'Feuille BATs introuvable' };
  var last = sh.getLastRow();
  // Une feuille vide ne prouve rien (lecture ratée, feuille renommée) : s'abstenir.
  if (last <= 1) return { ok:false, error:'Feuille BATs vide — rien à rattacher, ou lecture incomplète : vérifier avant d\'insister' };
  var width = Math.min(BAT_HEADERS_.length, sh.getLastColumn());
  if (width < 18) return { ok:false, error:'Feuille BATs au format ancien (' + width + ' colonnes) : pas de colonne Files/Kind, rien à faire ici' };
  var rows = sh.getRange(2, 1, last - 1, width).getValues();

  var out = { ok:true, mode: appliquer ? 'APPLIQUE' : 'PLAN', lignesTotal: rows.length,
              epreuvesSansFichier:0, rattachees:0, fichiersLies:0, doublonsVus:0,
              doublonsCorbeille:0, sansCandidat:[], sansArborescence:[], ambigus:[], erreurs:[],
              exemples:[], termine:true };

  // 1. Tous les rounds, et parmi eux ceux qui n'ont AUCUN fichier.
  var tous = [], orphelins = [];
  for (var i = 0; i < rows.length; i++) {
    var r   = rows[i];
    var did = String(r[1] || '').trim();
    if (!did) continue;
    var kind = (String(r[17] || '').toLowerCase() === 'simulation') ? 'simulation' : 'bat';
    var nbFiles = 0;
    if (r[16]) { try { var pf = JSON.parse(r[16]); if (Array.isArray(pf)) nbFiles = pf.filter(function (f) { return f && (f.viewUrl || f.url); }).length; } catch (_) {} }
    var round = { ligne: i + 2, id: String(r[0] || ''), dossierId: did, kind: kind,
                  numero: String(r[2] || ''), version: Number(r[3]) || 0,
                  creeMs: new Date(String(r[11] || '')).getTime() || 0,
                  creePar: String(r[10] || ''), aFichier: (nbFiles > 0 || !!String(r[7] || '').trim()),
                  monoVide: !String(r[7] || '').trim() };
    tous.push(round);
    if (round.aFichier) continue;
    if (only && did !== only) continue;
    orphelins.push(round);
  }
  out.epreuvesSansFichier = orphelins.length;
  if (!orphelins.length) { out.message = 'Aucune épreuve sans fichier : rien à rattacher.'; return out; }

  // 2. Un passage par couple (dossier, type d'épreuve) : les rounds d'un même
  //    couple partagent le sous-dossier Drive, on ne le lit qu'une fois.
  var groupes = {}, ordre = [];
  orphelins.forEach(function (o) {
    var k = o.dossierId + '|' + o.kind;
    if (!groupes[k]) { groupes[k] = []; ordre.push(k); }
    groupes[k].push(o);
  });

  for (var g = 0; g < ordre.length; g++) {
    if (out.rattachees >= limite) { out.termine = false; out.arretePourLimite = true; break; }
    if ((Date.now() - t0) > BUDGET_MS) { out.termine = false; out.arretePourTemps = true; break; }

    var cle   = ordre[g].split('|');
    var did   = cle[0], kind = cle[1];
    var liste = groupes[ordre[g]];

    // Arborescence LUE, jamais créée : le plan ne doit rien fabriquer, et un
    // dossier sans arborescence n'a de toute façon aucun fichier à rendre.
    var mapSh = ensureSheet(ss, SHEET_DRIVE_MAP, DRIVE_MAP_HEADERS_);
    var found = _driveMapFind_(mapSh, did);
    var subId = '';
    if (found && found.values[3]) {
      var arbo = _arboFromRow_(did, found.values);
      subId = String(arbo.subs[kind] || '');
    }
    if (!subId) { out.sansArborescence.push((liste[0].numero || did) + ' / ' + kind); continue; }

    // 3. Les fichiers du sous-dossier qui portent la signature du POS.
    var sig = new RegExp('^(SIMU|BAT)-' + did.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-(\\d{10,})-(\\d+)\\.', 'i');
    var parTs = {}, tsOrdre = [];
    try {
      var it = DriveApp.getFolderById(subId).getFiles();
      while (it.hasNext()) {
        var f = it.next();
        var nom = f.getName();
        var m = sig.exec(nom);
        if (!m) continue;
        var ts = Number(m[2]);
        if (!parTs[ts]) { parTs[ts] = {}; tsOrdre.push(ts); }
        // Même NOM = même envoi rejoué : des exemplaires identiques. On garde le
        // premier monté et on signale les autres plutôt que de lier trois fois
        // le même visuel.
        if (!parTs[ts][nom]) parTs[ts][nom] = [];
        parTs[ts][nom].push({ id: f.getId(), nom: nom, type: f.getMimeType(), taille: f.getSize(),
                              creeMs: f.getDateCreated().getTime() });
      }
    } catch (e) { out.erreurs.push((liste[0].numero || did) + ' : ' + e.message); continue; }

    if (!tsOrdre.length) { liste.forEach(function (o) { out.sansCandidat.push((o.numero || did) + ' ' + (o.kind === 'simulation' ? 'Simulation' : 'BAT') + ' v' + o.version); }); continue; }

    // 4. Chaque envoi (un horodatage) revient au round de ce dossier et de ce type
    //    dont la création précède, au plus près, l'horodatage du nom.
    var memeType = tous.filter(function (t) { return t.dossierId === did && t.kind === kind; });
    var pourRound = {};
    tsOrdre.sort(function (a, b) { return a - b; }).forEach(function (ts) {
      // AUCUNE tolérance : l'horodatage du nom est posé APRÈS la création du round,
      // par la même horloge, donc il lui est forcément postérieur. Une tolérance
      // d'une minute — essayée, mesurée sur les 836 rounds réels — faisait revenir
      // au round SUIVANT le fichier d'une épreuve refaite dans la foulée (v1 puis v2
      // à 17 s d'intervalle) : 116 appariements faux au lieu de 55, et ce sont les
      // pires, ceux qui mettent le mauvais visuel sur la bonne fiche.
      var choisi = null;
      memeType.forEach(function (t) {
        if (!t.creeMs || t.creeMs > ts) return;                    // créé après l'envoi : ce n'est pas lui
        if (!choisi || t.creeMs > choisi.creeMs) choisi = t;       // le plus proche AVANT
      });
      // Envoi antérieur à tout round connu (horloge de poste décalée) : on le rend
      // au round le plus proche dans le temps, faute de mieux, et on le dit.
      if (!choisi) {
        memeType.forEach(function (t) {
          if (!t.creeMs) return;
          if (!choisi || Math.abs(t.creeMs - ts) < Math.abs(choisi.creeMs - ts)) choisi = t;
        });
        if (choisi) out.erreurs.push((choisi.numero || did) + ' : envoi ' + new Date(ts).toISOString()
                                     + ' antérieur à la création du round — rattaché au plus proche');
      }
      if (!choisi || choisi.aFichier) return;                      // round déjà servi : on n'y touche pas
      // GARDE-FOU — deux épreuves du même dossier et du même type créées à moins de
      // deux minutes l'une de l'autre ne se départagent pas par le nom du fichier.
      // Mesuré sur les 836 rounds réels : c'est rare (2 ou 3 cas), mais s'y tromper
      // mettrait le visuel de la v1 sur la fiche de la v2. On s'abstient et on le
      // signale, plutôt que d'écrire un lien faux que personne ne viendra vérifier.
      var proche = memeType.filter(function (t) {
        return t.ligne !== choisi.ligne && t.creeMs && Math.abs(t.creeMs - choisi.creeMs) <= 120000;
      });
      if (proche.length && data.forcerAmbigus !== true && data.forcerAmbigus !== 'true') {
        out.ambigus.push((choisi.numero || did) + ' ' + (kind === 'simulation' ? 'Simulation' : 'BAT')
                         + ' v' + choisi.version + ' — une autre épreuve du même type créée à moins de 2 min');
        return;
      }
      if (!pourRound[choisi.ligne]) pourRound[choisi.ligne] = { round: choisi, fichiers: [], doublons: [] };
      var paquet = parTs[ts];
      Object.keys(paquet).sort().forEach(function (nom) {
        var copies = paquet[nom].sort(function (a, b) { return a.creeMs - b.creeMs; });
        pourRound[choisi.ligne].fichiers.push(copies[0]);
        for (var c = 1; c < copies.length; c++) {
          // Doublon = même nom ET même poids : sinon ce n'est pas une copie.
          if (copies[c].taille === copies[0].taille) pourRound[choisi.ligne].doublons.push(copies[c]);
        }
      });
    });

    // 5. Écriture (ou description).
    Object.keys(pourRound).forEach(function (ligne) {
      var paq = pourRound[ligne];
      if (!paq.fichiers.length) return;
      var meta = paq.fichiers.map(function (f) {
        return { name: f.nom, type: f.type,
                 viewUrl: 'https://drive.google.com/file/d/' + f.id + '/view',
                 dlUrl:   'https://drive.google.com/uc?id=' + f.id + '&export=download' };
      });
      out.rattachees++;
      out.fichiersLies += meta.length;
      out.doublonsVus  += paq.doublons.length;
      if (out.exemples.length < 40) {
        out.exemples.push((paq.round.numero || did) + ' · ' + (kind === 'simulation' ? 'Simulation' : 'BAT')
                          + ' v' + paq.round.version + ' · ' + paq.round.creePar + ' → '
                          + meta.map(function (m) { return m.name; }).join(', ')
                          + (paq.doublons.length ? ' (+' + paq.doublons.length + ' exemplaire(s) en double)' : ''));
      }
      if (!appliquer) return;
      try {
        sh.getRange(Number(ligne), 17, 1, 1).setValue(JSON.stringify(meta));
        // mono-compat : les anciens postes et les formules de la vue lisent FileName/FileUrl.
        if (paq.round.monoVide) {
          sh.getRange(Number(ligne), 7, 1, 4).setValues([[meta[0].name, meta[0].viewUrl, meta[0].dlUrl, meta[0].type]]);
        }
        paq.round.aFichier = true;   // un second envoi du même dossier ne réécrira pas dessus
        if (corbeille) {
          paq.doublons.forEach(function (d) {
            try { DriveApp.getFileById(d.id).setTrashed(true); out.doublonsCorbeille++; }
            catch (e) { out.erreurs.push(d.nom + ' : corbeille refusée — ' + e.message); }
          });
        }
      } catch (e) { out.erreurs.push('ligne ' + ligne + ' : ' + e.message); }
    });
  }

  if (!appliquer) {
    out.avertissement = 'PLAN : ni la feuille ni Drive n\'ont été touchés. Relancer avec '
      + 'appliquer:true pour écrire les liens, et supprimerDoublons:true pour mettre '
      + 'les exemplaires en double à la corbeille (récupérables 30 jours).';
  } else {
    _logAction_('BAT_RATTACHE_FICHIERS', user,
      out.rattachees + ' épreuve(s) rattachée(s), ' + out.fichiersLies + ' fichier(s), '
      + out.doublonsCorbeille + ' doublon(s) à la corbeille'
      + (out.termine ? ' (terminé)' : ' (à relancer)'));
  }
  out.secondes = Math.round((Date.now() - t0) / 1000);
  return out;
}

// ── La vue : deux feuilles de formules ─────────────────────

// ⚠️ SÉPARATEUR D'ARGUMENTS — la leçon du 2026-12-15.
// `setFormula` enregistre la chaîne TELLE QUELLE ; c'est le CLASSEUR qui la relit
// selon sa langue. Le classeur POS est en `fr_FR` : une formule écrite avec des
// virgules y renvoie `#ERROR!` sur TOUTES les cellules, même
// `=ARRAYFORMULA(IF(BATs!A2:A="","",BATs!D2:D))`. Croire la règle « GAS écrit
// toujours en en-US » a coûté une pose de feuilles entièrement en erreur.
// On SONDE donc le classeur au lieu de parier, et on adapte.
//
// Les formules ci-dessous s'écrivent en virgules (notation canonique, lisible) et
// sont converties à la volée. Deux règles pour qui ajoute une colonne :
//   1. `_fSepApply_` ne touche pas aux virgules situées DANS une chaîne — rien à
//      échapper à la main.
//   2. **Pas de littéral de tableau `{a,b}`** : son séparateur de COLONNES vaut
//      `,` en en-US mais `\` en fr_FR, et `;` y désigne les LIGNES — la conversion
//      le casserait silencieusement. Utiliser une plage contiguë (VLOOKUP sur
//      A:C plutôt que {A:A,C:C}) ou CHOOSECOLS / HSTACK.
// 1 -> A, 19 -> S. Les formules de liens pointent sur la dernière colonne du bloc ;
// l'écrire en dur se serait tu le jour où une colonne s'ajoute.
function _colLettre_(n) {
  var l = '';
  while (n > 0) { var r = (n - 1) % 26; l = String.fromCharCode(65 + r) + l; n = Math.floor((n - 1) / 26); }
  return l;
}

function _fSepProbe_(sh) {
  try {
    // `=SUM(1,2)` discrimine sans dépendre d'un texte d'erreur : en-US → 3 ;
    // ailleurs « 1,2 » est lu comme le nombre 1,2 et la somme vaut 1,2.
    var cell = sh.getRange(1, 26);               // Z1, hors du tableau (20 colonnes)
    cell.setFormula('=SUM(1,2)');
    SpreadsheetApp.flush();
    var v = cell.getValue();
    cell.clearContent();
    return (v === 3) ? ',' : ';';
  } catch (e) { return ';'; }                    // dans le doute, la langue du classeur
}

function _fSepApply_(formula, sep) {
  if (sep === ',') return formula;
  var out = '', inStr = false;
  for (var i = 0; i < formula.length; i++) {
    var ch = formula.charAt(i);
    if (ch === '"') inStr = !inStr;
    out += (ch === ',' && !inStr) ? sep : ch;
  }
  return out;
}

// « 2026-08-17T12:57:50.712Z » → date/heure locale (UTC+3, Madagascar ne change
// pas d'heure). Construite par DATE(année;mois;jour) et non par DATEVALUE : une
// chaîne relue selon la langue du classeur pourrait donner un autre mois.
function _fBatIso_(col) {
  return 'MAP(' + SHEET_BATS + '!' + col + '2:' + col + ',LAMBDA(x,IF(x="","",'
       + 'IFERROR(DATE(LEFT(x,4),MID(x,6,2),MID(x,9,2))+IFERROR(TIMEVALUE(MID(x,12,8)),0)+3/24,""))))';
}
function _fBatCol_(col) {
  return 'ARRAYFORMULA(IF(' + SHEET_BATS + '!A2:A="","",' + SHEET_BATS + '!' + col + '2:' + col + '))';
}

function handleSetupSuiviBat(data) {
  var user = String((data && data.user) || 'système');
  var ss   = getSS();

  // La feuille de correspondance Drive doit exister : la colonne « Dossier Drive »
  // de la vue la lit, et une référence à une feuille absente casse TOUTE la formule.
  ensureSheet(ss, SHEET_DRIVE_MAP, DRIVE_MAP_HEADERS_);
  if (!ss.getSheetByName(SHEET_BATS)) return { ok:false, error:'Feuille BATs introuvable' };

  var B = SHEET_BATS;

  // ── Feuille 1 : une ligne par round ──────────────────────
  var cols = [
    // Mois lu directement dans la chaîne ISO (aaaa-mm-jj…) : pas de conversion en
    // date, donc rien qui dépende de la langue. CHOOSE plutôt que TEXT(…;"mmmm") :
    // les codes de format de TEXT sont traduits selon la langue du classeur
    // (« aaaa » en français), un piège de la même famille que les séparateurs.
    ['Mois',                 'MAP(' + B + '!L2:L,LAMBDA(x,IF(x="","",IFERROR('
                              + 'CHOOSE(VALUE(MID(x,6,2)),"janvier","février","mars","avril","mai","juin",'
                              + '"juillet","août","septembre","octobre","novembre","décembre")&" "&LEFT(x,4),""))))', '@', 130],
    ['Créé le',              _fBatIso_('L'),                     'dd/mm/yyyy hh:mm', 130],
    // Dossiers : A=ID, B=NumeroDossier, C=Client — trois colonnes CONTIGUËS, donc
    // VLOOKUP sur A:C et aucun littéral de tableau (cf. la note sur les séparateurs).
    // Le numéro de la feuille Dossiers prime sur celui porté par la ligne BAT : les
    // deux divergent (D_CMD_Cmsn2xn9a3gz6 = « CMD-260810-131926 » côté dossier,
    // « CMD-260810-131900 » côté BAT).
    ['N° commande',          'ARRAYFORMULA(IF(' + B + '!A2:A="","",IFERROR(VLOOKUP(' + B + '!B2:B,Dossiers!$A$2:$C,2,FALSE),' + B + '!C2:C)))', '@', 150],
    ['Client',               'ARRAYFORMULA(IF(' + B + '!A2:A="","",IFERROR(VLOOKUP(' + B + '!B2:B,Dossiers!$A$2:$C,3,FALSE),"— dossier introuvable —")))', '@', 200],
    ['Type',                 'ARRAYFORMULA(IF(' + B + '!A2:A="","",IF(LOWER(' + B + '!R2:R)="simulation","Simulation","BAT")))', '@', 90],
    ['Version',              _fBatCol_('D'),                     '0', 70],
    ['Statut',               'ARRAYFORMULA(IF(' + B + '!A2:A="","",IFS(' + B + '!E2:E="a_envoyer","À envoyer au client",'
                              + B + '!E2:E="envoye_client","Envoyé au client",' + B + '!E2:E="valide","Validé",'
                              + B + '!E2:E="retour","Retours demandés",TRUE,' + B + '!E2:E)))', '@', 150],
    // « À qui la balle » reproduit _batBallState() d'app.js : une simulation VALIDÉE
    // ne clôt rien, elle rend la main à la PAO pour préparer le BAT.
    ['Qui a la balle',       'ARRAYFORMULA(IF(' + B + '!A2:A="","",IFS(' + B + '!E2:E="a_envoyer","Commercial",'
                              + B + '!E2:E="envoye_client","Client",' + B + '!E2:E="retour","PAO (retours à traiter)",'
                              + '(' + B + '!E2:E="valide")*(LOWER(' + B + '!R2:R)="simulation")=1,"PAO (BAT à préparer)",'
                              + B + '!E2:E="valide","— terminé",TRUE,"")))', '@', 170],
    // Jours d'attente comptés depuis l'événement qui a passé la balle, pas depuis
    // la création du round : un BAT envoyé il y a 2 jours sur un round vieux d'un
    // mois attend 2 jours, pas 30.
    ['Jours d\'attente',     'MAP(' + B + '!E2:E,' + B + '!R2:R,' + B + '!L2:L,' + B + '!N2:N,' + B + '!P2:P,'
                              + 'LAMBDA(st,kd,cr,se,de,IF(st="","",LET(iso,IFS(st="a_envoyer",cr,st="envoye_client",se,'
                              + 'st="retour",de,st="valide",IF(LOWER(kd)="simulation",de,""),TRUE,""),'
                              + 'IF(iso="","",IFERROR(INT(TODAY()-DATE(LEFT(iso,4),MID(iso,6,2),MID(iso,9,2))),""))))))', '0', 110],
    ['Retours du client',    _fBatCol_('F'),                     '@', 320],
    ['Préparé par (PAO)',    _fBatCol_('K'),                     '@', 120],
    ['Envoyé le',            _fBatIso_('N'),                     'dd/mm/yyyy hh:mm', 130],
    ['Envoyé par',           _fBatCol_('M'),                     '@', 110],
    ['Décidé le',            _fBatIso_('P'),                     'dd/mm/yyyy hh:mm', 130],
    ['Décidé par',           _fBatCol_('O'),                     '@', 110],
    ['Papier revenu le',     _fBatIso_('S'),                     'dd/mm/yyyy hh:mm', 130],
    ['Modifs sur le papier', _fBatCol_('V'),                     '@', 260],
    // Marqueur du round le plus récent du dossier : c'est lui qui alimente la
    // seconde feuille. Trois départages successifs, dans cet ordre — aucun n'est
    // décoratif, le troisième a été ajouté après mesure sur les données réelles :
    //   1. aucun round du même dossier créé APRÈS celui-ci (CreatedAt, col L) ;
    //   2. à CreatedAt égal, aucun de version supérieure (col D) ;
    //   3. à version égale, aucun décidé plus tard (DecidedAt, col P).
    // Le 3 règle le cas d'une ligne EN DOUBLE pour un même ID de BAT : la feuille
    // en porte au moins une (BATmx2vsm53d7fa, dossier D_CMD_Cmwyon5p51s6j, relevé
    // le 2026-12-15), car handleAddBat ne réécrivait que la PREMIÈRE ligne trouvée
    // et laissait l'autre figée sur « à envoyer » alors que le BAT était validé.
    // Sans ce départage, le dossier sortait DEUX fois, avec deux états contraires.
    // `P="" ` est testé à part : le critère ">"&"" ne compte rien dans Sheets, le
    // fantôme passait donc le test.
    ['Dernier round ?',      'ARRAYFORMULA(IF(' + B + '!A2:A="","",IF('
                              + '(COUNTIFS(' + B + '!$B$2:$B,' + B + '!B2:B,' + B + '!$L$2:$L,">"&' + B + '!L2:L)=0)'
                              + '*(COUNTIFS(' + B + '!$B$2:$B,' + B + '!B2:B,' + B + '!$L$2:$L,' + B + '!L2:L,' + B + '!$D$2:$D,">"&' + B + '!D2:D)=0)'
                              + '*IF(' + B + '!P2:P="",'
                              +   'COUNTIFS(' + B + '!$B$2:$B,' + B + '!B2:B,' + B + '!$L$2:$L,' + B + '!L2:L,' + B + '!$D$2:$D,' + B + '!D2:D,' + B + '!$P$2:$P,"<>")=0,'
                              +   'COUNTIFS(' + B + '!$B$2:$B,' + B + '!B2:B,' + B + '!$L$2:$L,' + B + '!L2:L,' + B + '!$D$2:$D,' + B + '!D2:D,' + B + '!$P$2:$P,">"&' + B + '!P2:P)=0)'
                              + '=1,"OUI","")))', '@', 110],
    ['ID BAT',               _fBatCol_('A'),                     '@', 150],

    // ⚠️ CES DEUX COLONNES RESTENT HORS DU BLOC TRIÉ, et c'est mesuré, pas supposé :
    //   ARRAYFORMULA(…HYPERLINK…)          → lien conservé
    //   SORT(ARRAYFORMULA(…HYPERLINK…))    → lien conservé
    //   HSTACK(ARRAYFORMULA(…HYPERLINK…))  → LIEN PERDU, il ne reste que « Ouvrir »
    // C'est HSTACK qui jette le lien, ni le tri ni le filtre. Passées dans le bloc,
    // les deux colonnes devenaient du texte mort. Elles sont donc calculées à part,
    // par un VLOOKUP sur la colonne « ID BAT » du bloc une fois TRIÉ : le HYPERLINK
    // est alors évalué cellule par cellule, le lien vit dans la cellule, et la
    // feuille 2 le transporte (FILTER et CHOOSECOLS sur des cellules le gardent).
    // `apres:true` = posée après le bloc, pas assemblée dedans.
    ['Fichier',              '', '@', 90,  true],
    ['Dossier Drive',        '', '@', 110, true]
  ];

  var sh1 = ss.getSheetByName(SHEET_SUIVI_BAT) || ss.insertSheet(SHEET_SUIVI_BAT);
  sh1.clear();
  try { sh1.setFrozenRows(0); } catch (_) {}
  // Quel séparateur ce classeur comprend-il ? Sondé une fois, sur la feuille même.
  var sep = _fSepProbe_(sh1);
  sh1.getRange(1, 1, 1, cols.length).setValues([cols.map(function (c) { return c[0]; })]);

  // UN SEUL bloc, et non plus une formule par colonne : on ne peut pas trier des
  // colonnes indépendantes, chacune restant alignée sur sa ligne de « BATs ».
  // HSTACK les assemble sans littéral de tableau (un `{a,b}` ne survivrait pas au
  // changement de séparateur). FILTER retire les lignes vides AVANT le tri, sinon
  // leur cellule vide — du TEXTE — passerait en tête en ordre décroissant.
  // La clé de tri est la chaîne ISO BRUTE de « BATs », pas la date affichée :
  // « 2026-12-15T… » se trie alphabétiquement dans l'ordre chronologique, et une
  // chaîne vide finit en queue plutôt qu'en tête. Trier sur la date convertie
  // aurait remonté en premier toute ligne dont l'horodatage est illisible.
  var dansBloc = cols.filter(function (c) { return !c[4]; });
  var hstack = 'HSTACK(' + dansBloc.map(function (c) { return c[1]; }).join(',') + ')';
  sh1.getRange(2, 1).setFormula(_fSepApply_(
    '=IFERROR(SORT(FILTER(' + hstack + ',' + B + '!A2:A<>""),'
    + 'FILTER(' + B + '!L2:L,' + B + '!A2:A<>""),FALSE),"Aucun BAT")', sep));

  // Les colonnes de liens, posées APRÈS le bloc et indexées sur sa dernière colonne
  // (« ID BAT »). La lettre est calculée, jamais écrite en dur : ajouter une colonne
  // au bloc déplacerait la clé sans prévenir.
  var colId = _colLettre_(dansBloc.length);              // ID BAT, fin du bloc
  var liens = [
    // BATs : A=id … H=url du fichier → VLOOKUP sur A:H, 8ᵉ colonne.
    'ARRAYFORMULA(IF($' + colId + '$2:$' + colId + '="","",IFERROR('
      + 'IF(VLOOKUP($' + colId + '$2:$' + colId + ',' + B + '!$A$2:$H,8,FALSE)="","",'
      + 'HYPERLINK(VLOOKUP($' + colId + '$2:$' + colId + ',' + B + '!$A$2:$H,8,FALSE),"Ouvrir")),"")))',
    // ID BAT → DossierId (BATs!B) → FolderUrl (DossiersDrive!E).
    'ARRAYFORMULA(IF($' + colId + '$2:$' + colId + '="","",IFERROR(HYPERLINK(VLOOKUP('
      + 'VLOOKUP($' + colId + '$2:$' + colId + ',' + B + '!$A$2:$B,2,FALSE),'
      + SHEET_DRIVE_MAP + '!$A$2:$E,5,FALSE),"Ouvrir"),"")))'
  ];
  for (var L = 0; L < liens.length; L++) {
    sh1.getRange(2, dansBloc.length + 1 + L).setFormula(_fSepApply_('=' + liens[L], sep));
  }

  for (var c = 0; c < cols.length; c++) {
    sh1.getRange(2, c + 1, sh1.getMaxRows() - 1, 1).setNumberFormat(cols[c][2]);
    sh1.setColumnWidth(c + 1, cols[c][3]);
  }
  sh1.getRange(1, 1, 1, cols.length)
     .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold').setVerticalAlignment('middle');
  sh1.setRowHeight(1, 34);
  sh1.setFrozenRows(1);
  sh1.setFrozenColumns(4);                                      // Mois, Créé le, N°, Client
  sh1.getRange(2, 10, sh1.getMaxRows() - 1, 1).setWrap(true);   // Retours du client
  sh1.getRange(2, 17, sh1.getMaxRows() - 1, 1).setWrap(true);   // Modifs sur le papier

  // ── Feuille 2 : une ligne par DOSSIER, état courant ──────
  // Un seul FILTER sur la feuille 1 : les colonnes gardent leur type (QUERY, lui,
  // devine un type par colonne et vide les nombres d'une colonne jugée texte).
  var sh2 = ss.getSheetByName(SHEET_SUIVI_BAT_DOSS) || ss.insertSheet(SHEET_SUIVI_BAT_DOSS);
  sh2.clear();
  try { sh2.setFrozenRows(0); } catch (_) {}
  var head2 = ['Mois','N° commande','Client','Type','Version','Statut','Qui a la balle','Jours d\'attente',
               'Retours du client','Préparé par (PAO)','Décidé le','Décidé par','Fichier','Dossier Drive'];
  sh2.getRange(1, 1, 1, head2.length).setValues([head2]);
  var S = "'" + SHEET_SUIVI_BAT + "'";
  // AUCUN tri ici : FILTER conserve l'ordre de sa source, et « SUIVI BAT » est déjà
  // trié par mois décroissant. Retrier aurait rouvert le piège du tri sur une
  // colonne mixte — en ordre décroissant, une cellule vide est du TEXTE et passe
  // avant les nombres, ce qui remontait jadis les dossiers terminés en tête.
  // UNIQUE : filet pour deux lignes RIGOUREUSEMENT identiques (même round écrit
  // deux fois), que les départages de la colonne « Dernier round ? » ne tranchent pas.
  // CHOOSECOLS plutôt qu'un littéral de tableau, qui ne survivrait pas au changement
  // de séparateur. Colonnes reprises de « SUIVI BAT » : A (1) = Mois, puis C..K
  // (3-11), N,O (14,15), et les deux liens T,U (20,21) — ces derniers sont posés
  // hors du bloc trié pour rester cliquables. Le marqueur « Dernier round ? » est
  // en R (18), dernière colonne utile du bloc avant « ID BAT » (S).
  sh2.getRange(2, 1).setFormula(_fSepApply_(
    '=IFERROR(UNIQUE(FILTER(CHOOSECOLS(' + S + '!A2:U,1,3,4,5,6,7,8,9,10,11,14,15,20,21),'
    + S + '!R2:R="OUI")),"Aucun BAT")', sep
  ));
  sh2.getRange(1, 1, 1, head2.length)
     .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold').setVerticalAlignment('middle');
  sh2.setRowHeight(1, 34);
  sh2.setFrozenRows(1);
  [130,150,200,90,70,150,170,110,320,120,130,110,90,110].forEach(function (w, idx) { sh2.setColumnWidth(idx + 1, w); });
  sh2.getRange(2, 5,  sh2.getMaxRows() - 1, 1).setNumberFormat('0');                   // Version
  sh2.getRange(2, 8,  sh2.getMaxRows() - 1, 1).setNumberFormat('0');                   // Jours d'attente
  sh2.getRange(2, 11, sh2.getMaxRows() - 1, 1).setNumberFormat('dd/mm/yyyy hh:mm');    // Décidé le
  sh2.getRange(2, 9,  sh2.getMaxRows() - 1, 1).setWrap(true);                          // Retours du client
  sh2.setFrozenColumns(2);                                                             // Mois, N° commande

  // Compteurs « à qui la balle », posés à côté du tableau (14 colonnes) pour ne
  // pas être écrasés par son expansion.
  sh2.getRange(1, 16, 1, 2).setValues([['En attente de', 'Dossiers']])
     .setBackground('#e8834a').setFontColor('#ffffff').setFontWeight('bold');
  var kpi = [
    ['Commercial — à envoyer',  'Commercial'],
    ['Client — sans réponse',   'Client'],
    ['PAO — retours à traiter', 'PAO (retours à traiter)'],
    ['PAO — BAT à préparer',    'PAO (BAT à préparer)'],
    ['Terminés (validés)',      '— terminé']
  ];
  for (var q = 0; q < kpi.length; q++) {
    sh2.getRange(2 + q, 16).setValue(kpi[q][0]);
    // G et non plus F : « Qui a la balle » a reculé d'une colonne avec l'ajout du mois.
    sh2.getRange(2 + q, 17).setFormula(_fSepApply_('=COUNTIF(G2:G,"' + kpi[q][1] + '")', sep));
  }
  sh2.setColumnWidth(16, 190); sh2.setColumnWidth(17, 80);

  _logAction_('SUIVI_BAT_SETUP', user, 'feuilles « ' + SHEET_SUIVI_BAT + ' » et « ' + SHEET_SUIVI_BAT_DOSS
    + ' » (re)posées — séparateur « ' + sep + ' », langue du classeur ' + (ss.getSpreadsheetLocale() || '?'));
  return { ok:true, separateur: sep, langue: (ss.getSpreadsheetLocale() || ''),
           feuilles: [SHEET_SUIVI_BAT, SHEET_SUIVI_BAT_DOSS, SHEET_DRIVE_MAP],
           url: ss.getUrl() + '#gid=' + sh2.getSheetId(),
           message: 'Vue BAT posée : elle suit la feuille BATs par formules, sans déclencheur.' };
}

// ============================================================
// ENSEIGNES & INSTALLATIONS — le chantier, après l'atelier
// ============================================================
// Une enseigne ne se termine pas à la sortie de l'atelier : il faut encore aller
// la poser chez le client, avec une équipe, un véhicule et une adresse. C'est ce
// bout-là que le POS ne savait pas tenir — il s'arrêtait à « Livré ».
//
// Deux feuilles, deux rôles :
//  • Enseignes     = le CHANTIER (une ligne, réécrite sur place) : le client, le
//                    site, le type d'enseigne, ses dimensions, sa fixation, et
//                    où il en est. Elle porte la COMMANDE dont elle est issue —
//                    client, articles et montants restent chez la commande, on
//                    ne les recopie pas (un chantier libre, sans commande, est
//                    accepté : un SAV sur une enseigne posée il y a deux ans n'a
//                    pas de commande dans le POS).
//  • Installations = les INTERVENTIONS (une ligne par visite, plusieurs par
//                    chantier) : métrage, pose, SAV, dépose. C'est ce que le
//                    calendrier affiche, et c'est là que vivent la date,
//                    l'équipe et le lieu.
//
// Pourquoi deux feuilles et pas un JSON dans la ligne du chantier : le
// calendrier interroge par JOURNÉE, pas par chantier. Un JSON obligerait à
// relire tous les chantiers pour remplir une case du mois.
//
// ⚠️ Ce module n'avance AUCUN dossier de production et ne touche à AUCUNE
// commande : poser une enseigne ne pointe pas une étape et n'encaisse rien.
// Le reste à payer reste l'affaire de la commande (cf. la règle « Livré ne vaut
// pas encaissé »).
// ============================================================
const SHEET_ENSEIGNES = 'Enseignes';
const ENSEIGNE_HEADERS = ['ID','Timestamp','CommandeID','Client','Contact','Site',
  'Adresse','Reperes','Type','Dimensions','Fixation','Electricite','Statut',
  'Notes','CreePar','DateMAJ','MajPar'];

const SHEET_INSTALLATIONS = 'Installations';
const INSTALLATION_HEADERS = ['ID','EnseigneID','Type','Date','Heure','DureeH',
  'Equipe','ChefPose','Vehicule','Lieu','Statut','Notes','CompteRendu','Photos',
  'CreePar','CreeLe','MajPar','MajLe'];

// Cycle de vie d'un chantier. Il est posé À LA MAIN : le POS ne peut pas le
// déduire: « prête à poser » dépend d'un contrôle visuel que personne ne pointe.
const ENSEIGNE_STATUTS_ = ['A_METRER','EN_PRODUCTION','PRETE','POSEE','SAV','ANNULEE'];
// Nature d'une intervention. DEPOSE = on vient retirer (fin de bail, refonte).
const INSTALLATION_TYPES_ = ['METRAGE','POSE','SAV','DEPOSE'];
// REPORTEE n'est pas ANNULEE : la visite n'a pas eu lieu mais le chantier
// attend toujours — c'est ce qui le fait revenir dans « à planifier ».
const INSTALLATION_STATUTS_ = ['PLANIFIEE','EN_COURS','FAITE','REPORTEE','ANNULEE'];

function _ensSheet_()  { return ensureSheet(getSS(), SHEET_ENSEIGNES, ENSEIGNE_HEADERS); }
function _instSheet_() { return ensureSheet(getSS(), SHEET_INSTALLATIONS, INSTALLATION_HEADERS); }

// Ajoute les colonnes manquantes sur une feuille créée par une version antérieure
// (même garde-fou que les Matières : une feuille existante n'est jamais recréée).
function _ensureEnseigneHeaders_(sh, headers) {
  if (sh.getLastColumn() < headers.length) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setBackground('#1a4a3a').setFontColor('#ffffff').setFontWeight('bold');
  }
}

function _ensNum_(v) { const n = Number(v); return isNaN(n) ? 0 : n; }
function _ensTxt_(v) { return String(v === null || v === undefined ? '' : v).trim(); }

// Une valeur de liste fermée, ou le repli. Refuser plutôt que deviner : un statut
// inventé par un client trop vieux ne doit pas s'écrire dans la feuille.
function _ensEnum_(v, liste, repli) {
  const s = _ensTxt_(v).toUpperCase();
  return liste.indexOf(s) >= 0 ? s : repli;
}

// L'équipe est une liste de noms d'utilisateurs, stockée en JSON. Bornée à 12 :
// au-delà ce n'est plus une équipe de pose, et la cellule doit rester lisible.
function _ensEquipe_(v) {
  let arr = v;
  if (typeof v === 'string') { try { arr = JSON.parse(v); } catch(e) { arr = []; } }
  if (!Array.isArray(arr)) arr = [];
  const vus = {}, out = [];
  for (let i = 0; i < arr.length && out.length < 12; i++) {
    const u = _ensTxt_(arr[i]);
    if (u && !vus[u]) { vus[u] = true; out.push(u); }
  }
  return out;
}

function _ensJsonArr_(v) {
  let arr = v;
  if (typeof v === 'string') { try { arr = JSON.parse(v); } catch(e) { arr = []; } }
  return Array.isArray(arr) ? arr : [];
}

// Date d'intervention : `yyyy-MM-dd`, écrite en TEXTE (cf. la colonne Echeance
// des tâches). Sheets reconvertirait « 2026-12-29 » en Date, et le fuseau du
// script la rendrait décalée d'un jour à la relecture.
function _ensDate_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? ''
      : Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const s = String(v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(s + 'T00:00:00');
  return isNaN(d.getTime()) ? '' : s;
}

// Heure de rendez-vous : `HH:mm`. Une cellule mise au format heure par Sheets
// revient en Date — on la reformate plutôt que de la jeter.
function _ensHeure_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? ''
      : Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm');
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{1,2})[:h](\d{2})$/);
  if (!m) return '';
  const h = Number(m[1]), mn = Number(m[2]);
  if (h > 23 || mn > 59) return '';
  return (h < 10 ? '0' + h : String(h)) + ':' + m[2];
}

function _ensRowToObj_(r) {
  return {
    id:          String(r[0]),
    timestamp:   String(r[1]  || ''),
    commandeId:  String(r[2]  || ''),
    client:      String(r[3]  || ''),
    contact:     String(r[4]  || ''),
    site:        String(r[5]  || ''),
    adresse:     String(r[6]  || ''),
    reperes:     String(r[7]  || ''),
    type:        String(r[8]  || ''),
    dimensions:  String(r[9]  || ''),
    fixation:    String(r[10] || ''),
    electricite: String(r[11] || ''),
    statut:      String(r[12] || 'A_METRER'),
    notes:       String(r[13] || ''),
    creePar:     String(r[14] || ''),
    dateMAJ:     String(r[15] || ''),
    majPar:      String(r[16] || '')
  };
}

function _instRowToObj_(r) {
  return {
    id:          String(r[0]),
    enseigneId:  String(r[1]  || ''),
    type:        String(r[2]  || 'POSE'),
    date:        _ensDate_(r[3]),
    heure:       _ensHeure_(r[4]),
    dureeH:      _ensNum_(r[5]),
    equipe:      _ensEquipe_(r[6]),
    chefPose:    String(r[7]  || ''),
    vehicule:    String(r[8]  || ''),
    lieu:        String(r[9]  || ''),
    statut:      String(r[10] || 'PLANIFIEE'),
    notes:       String(r[11] || ''),
    compteRendu: String(r[12] || ''),
    photos:      _ensJsonArr_(r[13]),
    creePar:     String(r[14] || ''),
    creeLe:      String(r[15] || ''),
    majPar:      String(r[16] || ''),
    majLe:       String(r[17] || '')
  };
}

// UNE lecture pour les deux feuilles : la page Installations a besoin des deux
// en même temps (une case du calendrier nomme le client, qui vit sur le
// chantier). Deux actions séparées auraient doublé les allers-retours pour un
// écran qui ne sait rien afficher avec la moitié des données.
function handleGetEnseignes(data) {
  const shE = _ensSheet_();  _ensureEnseigneHeaders_(shE, ENSEIGNE_HEADERS);
  const shI = _instSheet_(); _ensureEnseigneHeaders_(shI, INSTALLATION_HEADERS);
  const rowsE = shE.getDataRange().getValues().slice(1);
  const rowsI = shI.getDataRange().getValues().slice(1);
  return {
    ok: true,
    enseignes:     rowsE.filter(function(r) { return r[0]; }).map(_ensRowToObj_),
    installations: rowsI.filter(function(r) { return r[0]; }).map(_instRowToObj_)
  };
}

// Crée ou met à jour un chantier. Upsert par ID, donc rejouable sans doublon
// (l'action est classée en écriture vérifiée côté app.js).
function handleSaveEnseigne(data) {
  const e = data && data.enseigne;
  if (!e || !e.id) return { ok:false, error:'enseigne.id requis' };
  if (!_ensTxt_(e.client)) return { ok:false, error:'Client requis' };
  if (!_ensTxt_(e.site) && !_ensTxt_(e.adresse)) {
    return { ok:false, error:'Site ou adresse requis — une pose sans lieu ne se planifie pas' };
  }
  const sh = _ensSheet_();
  _ensureEnseigneHeaders_(sh, ENSEIGNE_HEADERS);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    const rows   = sh.getDataRange().getValues();
    const now    = new Date();
    const nowStr = Utilities.formatDate(now, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
    const qui    = _ensTxt_(e.majPar) || _ensTxt_(e.creePar);
    const champs = [
      _ensTxt_(e.commandeId), _ensTxt_(e.client), _ensTxt_(e.contact),
      _ensTxt_(e.site), _ensTxt_(e.adresse), _ensTxt_(e.reperes),
      _ensTxt_(e.type), _ensTxt_(e.dimensions), _ensTxt_(e.fixation),
      _ensTxt_(e.electricite), _ensEnum_(e.statut, ENSEIGNE_STATUTS_, 'A_METRER'),
      _ensTxt_(e.notes)
    ];

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(e.id)) {
        // Timestamp et CreePar sont ceux de la feuille : une mise à jour ne
        // réécrit pas l'histoire de la création.
        const row = [String(e.id), String(rows[i][1] || '')].concat(champs)
          .concat([String(rows[i][14] || ''), nowStr, qui]);
        sh.getRange(i + 1, 1, 1, row.length).setValues([row]);
        _logAction_('ENSEIGNE_MAJ', qui, e.id + ' · ' + _ensTxt_(e.client) + ' · ' + champs[10]);
        return { ok:true, updated:true };
      }
    }

    const row = [String(e.id), now.toISOString()].concat(champs)
      .concat([_ensTxt_(e.creePar), nowStr, qui]);
    sh.appendRow(row);
    _logAction_('ENSEIGNE_CREATION', qui, e.id + ' · ' + _ensTxt_(e.client)
      + ' · ' + (_ensTxt_(e.site) || _ensTxt_(e.adresse)));
    return { ok:true, created:true };
  } finally { try { lock.releaseLock(); } catch(err) {} }
}

// Crée ou met à jour une intervention. La DATE est obligatoire : une
// installation sans date n'est pas une installation, c'est un chantier en
// attente — et celui-là se lit déjà sur la ligne du chantier.
function handleSaveInstallation(data) {
  const it = data && data.installation;
  if (!it || !it.id) return { ok:false, error:'installation.id requis' };
  if (!_ensTxt_(it.enseigneId)) return { ok:false, error:'enseigneId requis' };
  const brutDate = _ensTxt_(it.date);
  const date = _ensDate_(brutDate);
  if (!date) return { ok:false, error:'Date invalide (attendu yyyy-MM-dd) : ' + brutDate };
  const brutHeure = _ensTxt_(it.heure);
  const heure = _ensHeure_(brutHeure);
  if (brutHeure && !heure) return { ok:false, error:'Heure invalide (attendu HH:mm) : ' + brutHeure };

  const shE = _ensSheet_();
  const rowsE = shE.getDataRange().getValues();
  let chantier = null;
  for (let i = 1; i < rowsE.length; i++) {
    if (String(rowsE[i][0]) === String(it.enseigneId)) { chantier = _ensRowToObj_(rowsE[i]); break; }
  }
  if (!chantier) return { ok:false, error:'Chantier introuvable : ' + it.enseigneId };

  const sh = _instSheet_();
  _ensureEnseigneHeaders_(sh, INSTALLATION_HEADERS);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(8000);
    const rows   = sh.getDataRange().getValues();
    const now    = new Date();
    const nowStr = Utilities.formatDate(now, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
    const qui    = _ensTxt_(it.majPar) || _ensTxt_(it.creePar);
    const equipe = _ensEquipe_(it.equipe);
    // Le chef de pose doit être DANS l'équipe : sinon personne n'est sur place
    // pour répondre, et la case du calendrier mentirait.
    let chef = _ensTxt_(it.chefPose);
    if (chef && equipe.indexOf(chef) < 0) equipe.unshift(chef);
    if (!chef && equipe.length) chef = equipe[0];

    const champs = [
      String(it.enseigneId), _ensEnum_(it.type, INSTALLATION_TYPES_, 'POSE'),
      date, heure, _ensNum_(it.dureeH), JSON.stringify(equipe.slice(0, 12)), chef,
      _ensTxt_(it.vehicule), _ensTxt_(it.lieu),
      _ensEnum_(it.statut, INSTALLATION_STATUTS_, 'PLANIFIEE'),
      _ensTxt_(it.notes), _ensTxt_(it.compteRendu),
      JSON.stringify(_ensJsonArr_(it.photos))
    ];

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(it.id)) {
        const row = [String(it.id)].concat(champs)
          .concat([String(rows[i][14] || ''), String(rows[i][15] || ''), qui, nowStr]);
        sh.getRange(i + 1, 1, 1, row.length).setValues([row]);
        // La date reste du TEXTE : sans ce format, Sheets la reprend en Date et
        // la relecture la décale d'un jour (même piège que l'échéance de tâche).
        sh.getRange(i + 1, 4).setNumberFormat('@').setValue(date);
        _logAction_('INSTALLATION_MAJ', qui, it.id + ' · ' + chantier.client
          + ' · ' + champs[1] + ' le ' + date);
        return { ok:true, updated:true };
      }
    }

    const row = [String(it.id)].concat(champs)
      .concat([_ensTxt_(it.creePar), now.toISOString(), qui, nowStr]);
    sh.appendRow(row);
    sh.getRange(sh.getLastRow(), 4).setNumberFormat('@').setValue(date);
    _logAction_('INSTALLATION_CREATION', qui, it.id + ' · ' + chantier.client
      + ' · ' + champs[1] + ' le ' + date + ' · équipe ' + (equipe.join(', ') || '—'));
    return { ok:true, created:true };
  } finally { try { lock.releaseLock(); } catch(err) {} }
}

// Changer le statut d'une intervention sans rouvrir toute la fiche : c'est le
// geste du retour de chantier (« c'est fait », « on n'a pas pu »). N'écrit que
// Statut, CompteRendu et la signature — ni la date, ni l'équipe ne bougent, pour
// qu'un retour tardif ne réécrive pas ce qui avait été planifié.
function handleSetInstallationStatut(data) {
  const id = data && data.id;
  if (!id) return { ok:false, error:'id requis' };
  const statut = _ensEnum_(data.statut, INSTALLATION_STATUTS_, '');
  if (!statut) return { ok:false, error:'Statut inconnu : ' + _ensTxt_(data.statut) };
  const sh = _instSheet_();
  _ensureEnseigneHeaders_(sh, INSTALLATION_HEADERS);
  const rows = sh.getDataRange().getValues();
  const nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
  const qui = _ensTxt_(data.majPar);
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sh.getRange(i + 1, 11).setValue(statut);
      if (data.compteRendu !== undefined && data.compteRendu !== null) {
        sh.getRange(i + 1, 13).setValue(_ensTxt_(data.compteRendu));
      }
      sh.getRange(i + 1, 17, 1, 2).setValues([[qui, nowStr]]);
      _logAction_('INSTALLATION_STATUT', qui, id + ' → ' + statut);
      return { ok:true, statut:statut };
    }
  }
  return { ok:false, error:'Installation introuvable : ' + id };
}

// Supprime une intervention. Le CHANTIER n'est jamais supprimé par ce module :
// il se clôt par son statut (POSEE) ou s'abandonne (ANNULEE) — effacer la ligne
// ferait disparaître l'historique des poses d'un client.
function handleDeleteInstallation(data) {
  const id = data && data.id;
  if (!id) return { ok:false, error:'id requis' };
  const sh = _instSheet_();
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sh.deleteRow(i + 1);
      _logAction_('INSTALLATION_SUPPRESSION', _ensTxt_(data.majPar),
        id + ' · ' + String(rows[i][2] || '') + ' du ' + _ensDate_(rows[i][3]));
      return { ok:true, deleted:true };
    }
  }
  return { ok:false, error:'Installation introuvable : ' + id };
}
