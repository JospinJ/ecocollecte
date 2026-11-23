'use client';

/*
 * Tableau de bord de l'opérateur : chiffres du jour (demandes, collectes,
 * recettes), disponibilité des collecteurs et graphiques Recharts
 * (répartition des statuts, recettes des 14 derniers jours, types de service).
 * Les volumes proviennent de GET /exploitation/demandes et
 * GET /exploitation/collecteurs ; l'agrégation est faite côté client.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CollecteurExploitationDTO, DemandeDTO, IndicateursQuartierDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterDate, formaterFcfa, formaterNombre, libelleStatut } from '@/lib/format';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';
import { CarteIndicateur } from '@/composants/CarteIndicateur';

const PRIMAIRE = '#1F4E79';
const SECONDAIRE = '#2E7D32';
const ACCENT = '#F59E0B';
const ARDOISE = '#64748B';

const STATUTS_ACTIFS: string[] = ['EN_ATTENTE', 'AFFECTEE', 'EN_COURS', 'REALISEE', 'CONFIRMEE', 'ANNULEE', 'NON_HONOREE'];
const STATUTS_ENCAISSES = new Set(['REALISEE', 'CONFIRMEE']);

/** Clé locale AAAA-MM-JJ d'une date ISO. */
function jour(valeur: string): string {
  return valeur.slice(0, 10);
}

export default function PageTableauDeBord() {
  const [demandes, setDemandes] = useState<DemandeDTO[]>([]);
  const [collecteurs, setCollecteurs] = useState<CollecteurExploitationDTO[]>([]);
  const [indicateurs, setIndicateurs] = useState<IndicateursQuartierDTO | null>(null);
  const [charge, setCharge] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      const [listeDemandes, listeCollecteurs] = await Promise.all([
        apiConsole.listerDemandes(),
        apiConsole.listerCollecteurs(),
      ]);
      setDemandes(listeDemandes);
      setCollecteurs(listeCollecteurs);
      /* Indicateurs du premier quartier rencontré (30 derniers jours, côté API). */
      const quartier = listeDemandes[0]?.quartierId;
      if (quartier) {
        try {
          setIndicateurs(await apiConsole.indicateurs(quartier));
        } catch {
          setIndicateurs(null);
        }
      }
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'Impossible de charger le tableau de bord pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  const chiffres = useMemo(() => {
    const dateJour = new Date().toISOString().slice(0, 10);
    const duJour = demandes.filter((demande) => jour(demande.creeLe) === dateJour);
    const encaissees = demandes.filter((demande) => STATUTS_ENCAISSES.has(demande.statut));
    return {
      demandesJour: duJour.length,
      enAttente: demandes.filter((demande) => demande.statut === 'EN_ATTENTE').length,
      collectesRealisees: encaissees.length,
      collectesRealiseesJour: duJour.filter((demande) => STATUTS_ENCAISSES.has(demande.statut)).length,
      recettesJour: duJour
        .filter((demande) => STATUTS_ENCAISSES.has(demande.statut))
        .reduce((total, demande) => total + demande.montant, 0),
      collecteursDisponibles: collecteurs.filter((collecteur) => collecteur.disponible).length,
      missionsDuJour: collecteurs.reduce((total, collecteur) => total + collecteur.missionsDuJour, 0),
    };
  }, [demandes, collecteurs]);

  const repartitionStatuts = useMemo(
    () =>
      STATUTS_ACTIFS.map((statut) => ({
        statut: libelleStatut(statut),
        nombre: demandes.filter((demande) => demande.statut === statut).length,
      })).filter((element) => element.nombre > 0),
    [demandes],
  );

  const recettesQuatorzeJours = useMemo(() => {
    const aujourdhui = new Date();
    const jours: { date: string; recettes: number }[] = [];
    for (let index = 13; index >= 0; index -= 1) {
      const date = new Date(aujourdhui.getTime() - index * 24 * 60 * 60 * 1000);
      const cle = date.toISOString().slice(0, 10);
      const recettes = demandes
        .filter((demande) => STATUTS_ENCAISSES.has(demande.statut) && jour(demande.creeLe) === cle)
        .reduce((total, demande) => total + demande.montant, 0);
      jours.push({ date: cle.slice(8) + '/' + cle.slice(5, 7), recettes });
    }
    return jours;
  }, [demandes]);

  const repartitionTypes = useMemo(
    () =>
      ['PONCTUELLE', 'ABONNEMENT', 'PASSAGE_PLANIFIE'].map((type) => ({
        nom: libelleStatut(type),
        valeur: demandes.filter((demande) => demande.type === type).length,
      })).filter((element) => element.valeur > 0),
    [demandes],
  );

  if (charge && demandes.length === 0 && collecteurs.length === 0) {
    return <Chargement libelle="Chargement du tableau de bord…" />;
  }

  if (erreur) {
    return <MessageErreur message={erreur} onReessayer={() => void charger()} />;
  }

  if (demandes.length === 0 && collecteurs.length === 0) {
    return (
      <EtatVide message="Aucune donnée d'exploitation disponible pour l'instant : créez des demandes côté mobile puis revenez." />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Chiffres du jour" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CarteIndicateur
          libelle="Demandes du jour"
          valeur={formaterNombre(chiffres.demandesJour)}
          aide={`${formaterNombre(chiffres.enAttente)} en attente d'affectation`}
        />
        <CarteIndicateur
          libelle="Collectes réalisées"
          valeur={formaterNombre(chiffres.collectesRealisees)}
          aide={`${formaterNombre(chiffres.collectesRealiseesJour)} aujourd'hui`}
          tonalite="secondaire"
        />
        <CarteIndicateur
          libelle="Recettes du jour"
          valeur={formaterFcfa(chiffres.recettesJour)}
          aide="Demandes encaissées créées aujourd'hui"
          tonalite="accent"
        />
        <CarteIndicateur
          libelle="Collecteurs disponibles"
          valeur={`${chiffres.collecteursDisponibles} / ${collecteurs.length}`}
          aide={`${formaterNombre(chiffres.missionsDuJour)} missions du jour planifiées`}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="carte p-4">
          <h2 className="titre-section">Répartition des demandes par statut</h2>
          <div className="mt-2 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={repartitionStatuts}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="statut" tick={{ fontSize: 11, fill: ARDOISE }} interval={0} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: ARDOISE }} />
                <Tooltip formatter={(valeur: number) => formaterNombre(valeur)} />
                <Bar dataKey="nombre" name="Demandes" fill={PRIMAIRE} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="carte p-4">
          <h2 className="titre-section">Recettes des 14 derniers jours</h2>
          <div className="mt-2 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={recettesQuatorzeJours}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: ARDOISE }} />
                <YAxis tick={{ fontSize: 11, fill: ARDOISE }} />
                <Tooltip formatter={(valeur: number) => formaterFcfa(valeur)} />
                <Line
                  type="monotone"
                  dataKey="recettes"
                  name="Recettes (FCFA)"
                  stroke={SECONDAIRE}
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="carte p-4">
          <h2 className="titre-section">Types de service demandés</h2>
          {repartitionTypes.length > 0 ? (
            <div className="mt-2 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={repartitionTypes} dataKey="valeur" nameKey="nom" innerRadius={45} outerRadius={85}>
                    {repartitionTypes.map((_, index) => (
                      <Cell key={index} fill={[PRIMAIRE, SECONDAIRE, ACCENT][index % 3]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(valeur: number) => formaterNombre(valeur)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">Aucune demande à répartir.</p>
          )}
        </div>
        <div className="carte p-4">
          <h2 className="titre-section">Indicateurs du quartier pilote</h2>
          {indicateurs ? (
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Quartier</dt>
                <dd className="font-medium">{indicateurs.quartierNom || indicateurs.quartierId}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Période</dt>
                <dd className="font-medium">
                  {formaterDate(indicateurs.periode.debut)} – {formaterDate(indicateurs.periode.fin)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Demandes</dt>
                <dd className="font-medium">{formaterNombre(indicateurs.demandes)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Collectes réalisées</dt>
                <dd className="font-medium">{formaterNombre(indicateurs.collectesRealisees)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Abonnés actifs</dt>
                <dd className="font-medium">{formaterNombre(indicateurs.abonnes)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Recettes</dt>
                <dd className="font-medium">{formaterFcfa(indicateurs.recettes)}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-4 text-sm text-slate-500">
              Aucun quartier rattaché aux demandes courantes : les indicateurs apparaîtront dès la
              première demande affectée à un quartier.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
