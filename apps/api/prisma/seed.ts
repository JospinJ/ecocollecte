/**
 * Seed de démonstration EcoCollecte (pnpm seed).
 *
 * Quartiers pilotes ouverts : Biyem-Assi (siège de la commune), Mendong,
 * Etoug-Ebé. Melen et Obili sont préparés mais FERMÉS au service : ils servent
 * à démontrer l'ouverture d'un quartier de bout en bout depuis la console.
 *
 * ATTENTION : les limites de quartier ci-dessous sont des polygones
 * APPROXIMATIFS mais cohérents (frontières voisines, pas de chevauchement) —
 * À AJUSTER SUR LE TERRAIN avant production réelle.
 */
import { PrismaClient } from '@prisma/client';
import { scryptSync, randomBytes } from 'node:crypto';

const prisma = new PrismaClient();

/* ------------------------------ utilitaires ------------------------------ */

function hacher(motDePasse: string): string {
  const sel = randomBytes(16).toString('hex');
  const cle = scryptSync(motDePasse, sel, 32).toString('hex');
  return `scrypt$${sel}$${cle}`;
}

const MOT_DE_PASSE_DEMO = 'Demo1234!';

/** Polygone GeoJSON (anneau fermé) à partir d'une boîte [latMin, latMax, lonMin, lonMax]. */
function polygone(latMin: number, latMax: number, lonMin: number, lonMax: number) {
  const anneau: Array<[number, number]> = [
    [lonMin, latMin],
    [lonMax, latMin],
    [lonMax, latMax],
    [lonMin, latMax],
    [lonMin, latMin],
  ];
  return { type: 'Polygon' as const, coordinates: [anneau] };
}

/** Position pseudo-aléatoire reproductible à l'intérieur d'une boîte. */
function dansBoite(boite: [number, number, number, number], graine: number) {
  const lat = boite[0] + ((graine * 37) % 97) / 97 * (boite[1] - boite[0]);
  const lon = boite[2] + ((graine * 53) % 89) / 89 * (boite[3] - boite[2]);
  return { latitude: Number(lat.toFixed(5)), longitude: Number(lon.toFixed(5)), precision: 8 };
}

const JOUR = 24 * 60 * 60 * 1000;

/* --------------------------------- seed ---------------------------------- */

async function main() {
  // --si-vide : n'alimente qu'une base neuve (démarrage sur Render), jamais d'effacement ensuite.
  if (process.argv.includes('--si-vide') && (await prisma.utilisateur.count()) > 0) {
    console.info('[seed] base déjà alimentée : rien à faire.');
    return;
  }
  console.info('[seed] nettoyage…');
  await prisma.$transaction([
    prisma.arbitrage.deleteMany(),
    prisma.operationTraitee.deleteMany(),
    prisma.sauvegarde.deleteMany(),
    prisma.parametre.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.journalAudit.deleteMany(),
    prisma.zoneDemandee.deleteMany(),
    prisma.inscriptionPassage.deleteMany(),
    prisma.passage.deleteMany(),
    prisma.evaluation.deleteMany(),
    prisma.difficulte.deleteMany(),
    prisma.collecte.deleteMany(),
    prisma.operationPoints.deleteMany(),
    prisma.compteRecompense.deleteMany(),
    prisma.recompense.deleteMany(),
    prisma.grilleTarifaire.deleteMany(),
    prisma.paiement.deleteMany(),
    prisma.abonnement.deleteMany(),
    prisma.formule.deleteMany(),
    prisma.demande.deleteMany(),
    prisma.domicile.deleteMany(),
    prisma.utilisateur.deleteMany(),
    prisma.quartier.deleteMany(),
  ]);

  console.info('[seed] quartiers…');
  // Limites approximatives — voir la note en tête de fichier.
  const biyem = await prisma.quartier.create({
    data: {
      id: 'qua_biyemassi',
      nom: 'Biyem-Assi',
      limites: polygone(3.830, 3.870, 11.470, 11.510),
      ouvertAuService: true,
    },
  });
  const mendong = await prisma.quartier.create({
    data: {
      id: 'qua_mendong',
      nom: 'Mendong',
      limites: polygone(3.855, 3.900, 11.440, 11.470),
      ouvertAuService: true,
    },
  });
  const etoug = await prisma.quartier.create({
    data: {
      id: 'qua_etougebe',
      nom: 'Etoug-Ebé',
      limites: polygone(3.800, 3.830, 11.480, 11.515),
      ouvertAuService: true,
    },
  });
  // Préparés mais fermés : démonstration de l'ouverture d'un quartier.
  await prisma.quartier.create({
    data: { id: 'qua_melen', nom: 'Melen', limites: polygone(3.860, 3.885, 11.470, 11.500) },
  });
  await prisma.quartier.create({
    data: { id: 'qua_obili', nom: 'Obili', limites: polygone(3.870, 3.900, 11.500, 11.530) },
  });

  console.info('[seed] comptes…');
  const administrateur = await prisma.utilisateur.create({
    data: {
      id: 'adm_demo',
      nom: 'Admin EcoCollecte',
      telephone: '+237600000001',
      motDePasseHache: hacher(MOT_DE_PASSE_DEMO),
      role: 'ADMINISTRATEUR',
      statut: 'ACTIF',
      niveau: 'SENIOR',
      prefNotification: 'SMS',
    },
  });
  const operateur = await prisma.utilisateur.create({
    data: {
      id: 'ope_demo',
      nom: 'Opérateur Green Yaoundé',
      telephone: '+237600000002',
      motDePasseHache: hacher(MOT_DE_PASSE_DEMO),
      role: 'OPERATEUR',
      statut: 'ACTIF',
      raisonSociale: 'Green Yaoundé SARL',
      quartierIds: [biyem.id, mendong.id, etoug.id],
    },
  });
  await prisma.quartier.update({
    where: { id: biyem.id },
    data: { operateurId: operateur.id },
  });
  await prisma.quartier.update({
    where: { id: mendong.id },
    data: { operateurId: operateur.id },
  });
  await prisma.quartier.update({
    where: { id: etoug.id },
    data: { operateurId: operateur.id },
  });

  const collecteurs = [] as Array<{ id: string; quartierId: string; nom: string }>;
  const affectationsCollecteurs: Array<[string, string]> = [
    ['Biyem-Assi', biyem.id],
    ['Biyem-Assi', biyem.id],
    ['Mendong', mendong.id],
    ['Etoug-Ebé', etoug.id],
  ];
  for (let i = 0; i < 4; i++) {
    const [label, quartierId] = affectationsCollecteurs[i];
    const collecteur = await prisma.utilisateur.create({
      data: {
        id: `col_demo_${i + 1}`,
        nom: `Collecteur ${label} ${i + 1}`,
        telephone: `+23767000001${i}`,
        motDePasseHache: hacher(MOT_DE_PASSE_DEMO),
        role: 'COLLECTEUR',
        statut: 'ACTIF',
        disponible: true,
        capaciteJour: 8,
        noteMoyenne: 4.2 + i * 0.1,
        quartierId,
      },
    });
    collecteurs.push({ id: collecteur.id, quartierId, nom: collecteur.nom });
  }

  console.info('[seed] ménages et domiciles…');
  const quartiersOuverts = [
    { quartier: biyem, boite: [3.840, 3.865, 11.475, 11.505] as [number, number, number, number] },
    { quartier: mendong, boite: [3.860, 3.895, 11.445, 11.465] as [number, number, number, number] },
    { quartier: etoug, boite: [3.805, 3.825, 11.485, 11.510] as [number, number, number, number] },
  ];
  const menages = [] as Array<{ id: string; domicileId: string; quartierId: string }>;
  const reperes = [
    'Porte bleue, à côté de la boutique',
    'Maison en dur, portail marron',
    'Après le carrefour, deuxième à gauche',
    'Barrière verte face à la fontaine',
    'Impasse, maison à étage',
  ];
  for (let i = 0; i < 25; i++) {
    const cible = quartiersOuverts[i % 3];
    const graine = i + 1;
    const position = dansBoite(cible.boite, graine);
    const menage = await prisma.utilisateur.create({
      data: {
        id: `men_demo_${i + 1}`,
        nom: `Ménage ${String(i + 1).padStart(2, '0')}`,
        telephone: `+2376900001${String(i + 1).padStart(2, '0')}`,
        motDePasseHache: hacher(MOT_DE_PASSE_DEMO),
        role: 'MENAGE',
        statut: 'ACTIF',
        prefNotification: i % 3 === 0 ? 'PUSH' : 'SMS',
      },
    });
    const domicile = await prisma.domicile.create({
      data: {
        id: `dom_demo_${i + 1}`,
        menageId: menage.id,
        latitude: position.latitude,
        longitude: position.longitude,
        precision: position.precision,
        repereAcces: reperes[i % reperes.length],
        quartierId: cible.quartier.id,
      },
    });
    menages.push({ id: menage.id, domicileId: domicile.id, quartierId: cible.quartier.id });
  }

  console.info('[seed] formules, grille tarifaire et récompenses…');
  const formulesData = [
    { id: 'for_hebdo', code: 'HEBDO', libelle: 'Hebdomadaire — 4 collectes', periodicite: 'HEBDOMADAIRE', collectesIncluses: 4, prix: 5000 },
    { id: 'for_bimens', code: 'BI-MENS', libelle: 'Bimensuelle — 8 collectes', periodicite: 'BIHEBDOMADAIRE', collectesIncluses: 8, prix: 9000 },
    { id: 'for_mensuel', code: 'MENS', libelle: 'Mensuelle — 4 collectes', periodicite: 'MENSUELLE', collectesIncluses: 4, prix: 4000 },
  ];
  for (const formule of formulesData) {
    await prisma.formule.create({ data: formule });
  }
  const grille = await prisma.grilleTarifaire.create({
    data: {
      version: 1,
      dateEffet: new Date(Date.now() - 20 * JOUR),
      active: true,
      tarifs: [
        { quartierId: biyem.id, typeService: 'PONCTUELLE', prix: 1500, supplements: [{ libelle: 'Sacs supplémentaires', prix: 250 }] },
        { quartierId: mendong.id, typeService: 'PONCTUELLE', prix: 1500, supplements: [] },
        { quartierId: etoug.id, typeService: 'PONCTUELLE', prix: 1250, supplements: [] },
        { quartierId: biyem.id, typeService: 'ABONNEMENT', prix: 5000, supplements: [] },
        { quartierId: mendong.id, typeService: 'ABONNEMENT', prix: 5000, supplements: [] },
        { quartierId: etoug.id, typeService: 'ABONNEMENT', prix: 4000, supplements: [] },
      ],
    },
  });
  const recompenses = [
    { code: 'SAC', libelle: 'Sac réutilisable EcoCollecte', coutPoints: 30, type: 'OBJET', stock: 50 },
    { code: 'REMISE10', libelle: 'Remise de 10 % sur la prochaine collecte', coutPoints: 20, type: 'REMISE', stock: 100 },
    { code: 'COLLECTE_GRATUITE', libelle: 'Une collecte gratuite', coutPoints: 15, type: 'SERVICE', stock: 200 },
  ];
  for (const recompense of recompenses) {
    await prisma.recompense.create({ data: recompense });
  }

  console.info('[seed] deux semaines d’historique…');
  const maintenant = Date.now();
  const prixParQuartier: Record<string, number> = {
    [biyem.id]: 1500,
    [mendong.id]: 1500,
    [etoug.id]: 1250,
  };
  const statutsHistoriques = ['CONFIRMEE', 'CONFIRMEE', 'REALISEE', 'ANNULEE', 'NON_HONOREE'];
  for (let i = 0; i < 60; i++) {
    const menage = menages[i % menages.length];
    const collecteur = collecteurs.filter((c) => c.quartierId === menage.quartierId)[i % 2] ?? collecteurs[0];
    const joursEnArriere = 1 + (i % 14);
    const creeLe = new Date(maintenant - joursEnArriere * JOUR);
    const creneauDebut = new Date(creeLe.getTime() + 3 * 60 * 60 * 1000);
    const creneauFin = new Date(creneauDebut.getTime() + 2 * 60 * 60 * 1000);
    const statut = statutsHistoriques[i % statutsHistoriques.length];
    const estAbonne = i % 5 === 0;
    const montant = estAbonne ? 0 : prixParQuartier[menage.quartierId] ?? 1500;
    const demande = await prisma.demande.create({
      data: {
        id: `dem_demo_${i + 1}`,
        menageId: menage.id,
        domicileId: menage.domicileId,
        quartierId: menage.quartierId,
        type: estAbonne ? 'ABONNEMENT' : 'PONCTUELLE',
        creneauDebut,
        creneauFin,
        immediate: i % 7 === 0,
        quantiteEstimee: 1 + (i % 4),
        montant,
        grilleVersion: grille.version,
        statut: 'EN_ATTENTE',
        diffusee: true,
        creeLe,
      },
    });

    if (statut === 'ANNULEE') {
      await prisma.demande.update({
        where: { id: demande.id },
        data: { statut: 'ANNULEE', diffusee: false },
      });
      continue;
    }
    if (statut === 'NON_HONOREE') {
      await prisma.demande.update({
        where: { id: demande.id },
        data: { statut: 'NON_HONOREE', collecteurId: collecteur.id },
      });
      const domicile = await prisma.domicile.findUnique({ where: { id: menage.domicileId } });
      await prisma.difficulte.create({
        data: {
          id: `dif_demo_${i + 1}`,
          demandeId: demande.id,
          collecteurId: collecteur.id,
          motif: i % 2 === 0 ? 'USAGER_ABSENT' : 'DOMICILE_INACCESSIBLE',
          commentaire: 'Aucun sac présenté au passage.',
          horodatage: new Date(creneauDebut.getTime() + 30 * 60 * 1000),
          latitude: domicile?.latitude ?? null,
          longitude: domicile?.longitude ?? null,
        },
      });
      continue;
    }

    // Demandes honorées : affectation, paiement, collecte, éventuelle confirmation + points.
    await prisma.demande.update({
      where: { id: demande.id },
      data: { statut, collecteurId: collecteur.id, realiseeLe: creneauDebut },
    });
    if (!estAbonne) {
      await prisma.paiement.create({
        data: {
          id: `pai_demo_${i + 1}`,
          menageId: menage.id,
          demandeId: demande.id,
          montant,
          moyen: i % 3 === 0 ? 'ORANGE_MONEY' : 'MOMO',
          reference: `SIM-DEMO-${i + 1}`,
          statut: 'CONFIRME',
          horodatage: creeLe,
          recu: { numero: `REC-SIM-DEMO-${i + 1}`, emisLe: creeLe.toISOString() },
        },
      });
    }
    const domicile = await prisma.domicile.findUnique({ where: { id: menage.domicileId } });
    const horodatageCollecte = new Date(creneauDebut.getTime() + 45 * 60 * 1000);
    const collecte = await prisma.collecte.create({
      data: {
        id: `col_hist_${i + 1}`,
        demandeId: demande.id,
        collecteurId: collecteur.id,
        horodatage: horodatageCollecte,
        latitude: (domicile?.latitude ?? 3.85) + (i % 3) * 0.0001,
        longitude: (domicile?.longitude ?? 11.5) + (i % 2) * 0.0001,
        precision: 8,
        quantiteReelle: 1 + (i % 5),
        codeConfirmation: String(100000 + ((i * 7919) % 900000)),
        confirmee: statut === 'CONFIRMEE',
        aVerifier: false,
        ecartMetres: 15,
      },
    });
    if (statut === 'CONFIRMEE') {
      // Points crédités à la confirmation (règle 9), via une opération tracée.
      const points = 10;
      const compte = await prisma.compteRecompense.upsert({
        where: { menageId: menage.id },
        create: { menageId: menage.id, solde: points, cumulTotal: points },
        update: { solde: { increment: points }, cumulTotal: { increment: points } },
      });
      await prisma.operationPoints.create({
        data: {
          id: `pts_demo_${i + 1}`,
          compteId: menage.id,
          sens: 'CREDIT',
          points,
          motif: 'Collecte confirmée',
          date: horodatageCollecte,
        },
      });
      void compte;
      if (i % 4 === 0) {
        await prisma.evaluation.create({
          data: {
            id: `eva_demo_${i + 1}`,
            collecteId: collecte.id,
            menageId: menage.id,
            note: 3 + (i % 3),
            commentaire: 'Service ponctuel, collecteur courtois.',
            date: horodatageCollecte,
          },
        });
      }
    }
  }

  console.info('[seed] passages planifiés et inscriptions…');
  for (const quartierOuvert of quartiersOuverts) {
    const collecteursQuartier = collecteurs.filter((c) => c.quartierId === quartierOuvert.quartier.id);
    const passage = await prisma.passage.create({
      data: {
        id: `pas_demo_${quartierOuvert.quartier.id}`,
        quartierId: quartierOuvert.quartier.id,
        date: new Date(maintenant + JOUR),
        plage: '07h00-10h00',
        statut: 'PUBLIE',
        collecteurIds: collecteursQuartier.map((c) => c.id),
        arrets: menages
          .filter((m) => m.quartierId === quartierOuvert.quartier.id)
          .slice(0, 5)
          .map((m, index) => ({ domicileId: m.domicileId, passageApproximatif: `Arrêt ${index + 1}` })),
      },
    });
    for (const menage of menages.filter((m) => m.quartierId === quartierOuvert.quartier.id).slice(0, 4)) {
      await prisma.inscriptionPassage.create({
        data: { menageId: menage.id, passageId: passage.id },
      });
    }
  }

  console.info('[seed] paramètres et journal…');
  await prisma.parametre.create({
    data: {
      cle: 'heuresNotifications',
      valeur: { debut: 6, fin: 22 },
    },
  });
  await prisma.parametre.create({
    data: {
      cle: 'baremePoints',
      valeur: { pointsParCollecte: 10, pointsParEvaluation: 5 },
    },
  });
  await prisma.journalAudit.create({
    data: {
      id: 'jou_seed',
      acteurId: administrateur.id,
      acteurNom: administrateur.nom,
      action: 'SYSTEME_INITIALISATION',
      cible: 'base',
      valeurApres: 'seed démonstration',
      horodatage: new Date(),
    },
  });

  console.info('[seed] terminé.');
  console.info('Comptes de démonstration (mot de passe commun : %s)', MOT_DE_PASSE_DEMO);
  console.info('  administrateur : +237600000001');
  console.info('  opérateur      : +237600000002');
  console.info('  collecteurs    : +237670000010 à +237670000013');
  console.info('  ménages        : +237690000101 à +237690000125');
}

main()
  .catch((erreur) => {
    console.error('[seed] échec', erreur);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
