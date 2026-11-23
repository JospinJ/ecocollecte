'use client';

/*
 * Indicateurs par quartier (UC-20, GET /exploitation/indicateurs?quartier=) :
 * demandes, collectes réalisées, taux d'honorisation, abonnés, recettes,
 * volume de déchets — graphiques Recharts et export CSV côté client.
 * La période (30 derniers jours) est fixée par l'API.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DemandeDTO, IndicateursQuartierDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterDate, formaterFcfa, formaterNombre, formaterPourcentage } from '@/lib/format';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';
import { CarteIndicateur, BarreProgression } from '@/composants/CarteIndicateur';
import { ExportCsv } from '@/composants/ExportCsv';

const SECONDAIRE = '#2E7D32';
const PRIMAIRE = '#1F4E79';

export default function PageIndicateurs() {
  const [quartiers, setQuartiers] = useState<{ id: string; nom: string }[]>([]);
  const [quartierId, setQuartierId] = useState('');
  const [indicateurs, setIndicateurs] = useState<IndicateursQuartierDTO | null>(null);
  const [chargeQuartiers, setChargeQuartiers] = useState(true);
  const [chargeIndicateurs, setChargeIndicateurs] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  /* Les quartiers proposés proviennent des demandes connues de l'exploitation. */
  const chargerQuartiers = useCallback(async () => {
    setChargeQuartiers(true);
    setErreur(null);
    try {
      const demandes: DemandeDTO[] = await apiConsole.listerDemandes();
      const vus = new Map<string, string>();
      for (const demande of demandes) {
        if (!vus.has(demande.quartierId)) {
          vus.set(demande.quartierId, demande.quartierNom || demande.quartierId);
        }
      }
      const options = Array.from(vus.entries()).map(([id, nom]) => ({ id, nom }));
      setQuartiers(options);
      setQuartierId((courant) => courant || options[0]?.id || '');
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'Impossible de charger la liste des quartiers.',
      );
    } finally {
      setChargeQuartiers(false);
    }
  }, []);

  useEffect(() => {
    void chargerQuartiers();
  }, [chargerQuartiers]);

  const chargerIndicateurs = useCallback(async (id: string) => {
    if (!id) {
      return;
    }
    setChargeIndicateurs(true);
    setErreur(null);
    try {
      setIndicateurs(await apiConsole.indicateurs(id));
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'Impossible de charger les indicateurs de ce quartier.',
      );
      setIndicateurs(null);
    } finally {
      setChargeIndicateurs(false);
    }
  }, []);

  useEffect(() => {
    void chargerIndicateurs(quartierId);
  }, [quartierId, chargerIndicateurs]);

  const donneesComparaison = useMemo(
    () =>
      indicateurs
        ? [
            { libelle: 'Demandes', valeur: indicateurs.demandes },
            { libelle: 'Collectes réalisées', valeur: indicateurs.collectesRealisees },
            { libelle: 'Abonnés actifs', valeur: indicateurs.abonnes },
          ]
        : [],
    [indicateurs],
  );

  const lignesCsv = useMemo(
    () =>
      indicateurs
        ? [
            {
              quartier: indicateurs.quartierNom || indicateurs.quartierId,
              debut: indicateurs.periode.debut,
              fin: indicateurs.periode.fin,
              demandes: indicateurs.demandes,
              collectes: indicateurs.collectesRealisees,
              tauxHonorisation: indicateurs.tauxHonorisation,
              abonnes: indicateurs.abonnes,
              recettes: indicateurs.recettes,
              volumeDechets: indicateurs.volumeDechets,
            },
          ]
        : [],
    [indicateurs],
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="carte flex flex-wrap items-end justify-between gap-4 p-4">
        <div>
          <label htmlFor="quartier-indicateurs" className="etiquette">
            Quartier
          </label>
          <select
            id="quartier-indicateurs"
            className="champ w-64"
            value={quartierId}
            onChange={(evenement) => setQuartierId(evenement.target.value)}
          >
            {quartiers.length > 0 ? (
              quartiers.map((quartier) => (
                <option key={quartier.id} value={quartier.id}>
                  {quartier.nom}
                </option>
              ))
            ) : (
              <option value="">Aucun quartier connu</option>
            )}
          </select>
          <p className="aide">Période calculée par l&apos;API : 30 derniers jours.</p>
        </div>
        <ExportCsv
          nomFichier={`indicateurs-${quartierId || 'quartier'}.csv`}
          colonnes={[
            { cle: 'quartier', libelle: 'Quartier' },
            { cle: 'debut', libelle: 'Début de période' },
            { cle: 'fin', libelle: 'Fin de période' },
            { cle: 'demandes', libelle: 'Demandes' },
            { cle: 'collectes', libelle: 'Collectes réalisées' },
            { cle: 'tauxHonorisation', libelle: 'Taux d’honorisation (%)' },
            { cle: 'abonnes', libelle: 'Abonnés actifs' },
            { cle: 'recettes', libelle: 'Recettes (FCFA)' },
            { cle: 'volumeDechets', libelle: 'Volume de déchets' },
          ]}
          lignes={lignesCsv}
        />
      </section>

      {chargeQuartiers ? <Chargement libelle="Chargement des quartiers…" /> : null}
      {erreur ? <MessageErreur message={erreur} onReessayer={() => void chargerIndicateurs(quartierId)} /> : null}

      {!chargeQuartiers && !erreur ? (
        chargeIndicateurs ? (
          <Chargement libelle="Calcul des indicateurs du quartier…" />
        ) : indicateurs ? (
          <>
            <section aria-label="Indicateurs du quartier" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <CarteIndicateur
                libelle="Quartier"
                valeur={indicateurs.quartierNom || indicateurs.quartierId}
                aide={`${formaterDate(indicateurs.periode.debut)} – ${formaterDate(indicateurs.periode.fin)}`}
              />
              <CarteIndicateur
                libelle="Demandes"
                valeur={formaterNombre(indicateurs.demandes)}
                tonalite="primaire"
              />
              <CarteIndicateur
                libelle="Collectes réalisées"
                valeur={formaterNombre(indicateurs.collectesRealisees)}
                tonalite="secondaire"
              />
              <CarteIndicateur
                libelle="Abonnés actifs"
                valeur={formaterNombre(indicateurs.abonnes)}
                tonalite="primaire"
              />
              <CarteIndicateur
                libelle="Recettes"
                valeur={formaterFcfa(indicateurs.recettes)}
                tonalite="accent"
              />
              <CarteIndicateur
                libelle="Volume de déchets"
                valeur={formaterNombre(indicateurs.volumeDechets)}
                aide="Unité enregistrée à la saisie terrain"
                tonalite="neutre"
              />
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <BarreProgression
                libelle="Taux d'honorisation des demandes"
                valeur={indicateurs.tauxHonorisation}
              />
              <div className="carte p-4">
                <h2 className="titre-section">Comparaison des volumes</h2>
                <div className="mt-2 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={donneesComparaison}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="libelle" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip formatter={(valeur: number) => formaterNombre(valeur)} />
                      <Bar dataKey="valeur" name="Nombre" fill={indicateurs.tauxHonorisation >= 80 ? SECONDAIRE : PRIMAIRE} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Taux d&apos;honorisation : {formaterPourcentage(indicateurs.tauxHonorisation)} des
                  demandes honorées par une collecte enregistrée.
                </p>
              </div>
            </section>
          </>
        ) : (
          <EtatVide message="Aucun indicateur disponible : choisissez un quartier contenant de l'activité." />
        )
      ) : null}
    </div>
  );
}
