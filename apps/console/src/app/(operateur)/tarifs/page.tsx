'use client';

/*
 * Grille tarifaire versionnée (UC-19) : création d'une nouvelle version
 * (POST /exploitation/tarifs) pour un quartier et un type de service,
 * suppléments compris. Règle n° 11 : une grille appliquée n'est jamais
 * modifiée — chaque saisie crée une NOUVELLE version, les demandes en cours
 * restent régies par la grille en vigueur à leur création.
 * L'API expose la création ; l'historique complet des versions est consultable
 * dans les journaux d'audit (page administration « Journaux »).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreationTarifSchema } from '@ecocollecte/contrats';
import type { DemandeDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterFcfa, formaterNombre } from '@/lib/format';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';

interface SupplementSaisi {
  libelle: string;
  prix: number;
}

interface VersionGrille {
  version: number;
  active: boolean;
  quartier: string;
  typeService: string;
  prix: number;
  supplements: { libelle: string; prix: number }[];
  creeLe: string;
}

const TYPES_SERVICE = ['PONCTUELLE', 'ABONNEMENT'] as const;

export default function PageTarifs() {
  const [quartiers, setQuartiers] = useState<{ id: string; nom: string }[]>([]);
  const [demandes, setDemandes] = useState<DemandeDTO[]>([]);
  const [charge, setCharge] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [versions, setVersions] = useState<VersionGrille[]>([]);

  const [quartierId, setQuartierId] = useState('');
  const [typeService, setTypeService] = useState<string>('PONCTUELLE');
  const [prix, setPrix] = useState<string>('500');
  const [supplements, setSupplements] = useState<SupplementSaisi[]>([]);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      const liste = await apiConsole.listerDemandes();
      setDemandes(liste);
      const vus = new Map<string, string>();
      for (const demande of liste) {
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
          : 'Impossible de charger les données nécessaires aux tarifs.',
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  const libelleQuartier = useMemo(
    () => quartiers.find((quartier) => quartier.id === quartierId)?.nom ?? quartierId,
    [quartiers, quartierId],
  );

  async function creer(evenement: React.FormEvent): Promise<void> {
    evenement.preventDefault();
    setActionErreur(null);
    setMessage(null);
    const corps = {
      quartierId,
      typeService,
      prix: Number.parseInt(prix, 10),
      supplements: supplements
        .filter((supplement) => supplement.libelle.trim().length >= 2)
        .map((supplement) => ({ libelle: supplement.libelle.trim(), prix: Number(supplement.prix) })),
    };
    const valide = CreationTarifSchema.safeParse(corps);
    if (!valide.success) {
      setActionErreur(
        'Vérifiez la saisie : quartier obligatoire, prix entier positif, libellés de suppléments de 2 caractères minimum.',
      );
      return;
    }
    setEnvoi(true);
    try {
      const resultat = await apiConsole.creerTarif(valide.data);
      setVersions((anciennes) => [
        {
          version: resultat.version,
          active: resultat.active,
          quartier: libelleQuartier,
          typeService,
          prix: corps.prix,
          supplements: corps.supplements ?? [],
          creeLe: new Date().toISOString(),
        },
        ...anciennes,
      ]);
      setMessage(
        `Nouvelle version n° ${resultat.version} enregistrée et ${
          resultat.active ? 'activée' : 'non activée'
        } pour ${libelleQuartier}. Les demandes en cours gardent leur grille d'origine.`,
      );
      setSupplements([]);
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole ? cause.message : 'La création de la version a échoué. Réessayez.',
      );
    } finally {
      setEnvoi(false);
    }
  }

  /* Demandes en cours classées par grille figée (règle n° 11). */
  const repartitionGrilles = useMemo(() => {
    const compte = new Map<number, number>();
    for (const demande of demandes) {
      compte.set(demande.grilleVersion, (compte.get(demande.grilleVersion) ?? 0) + 1);
    }
    return Array.from(compte.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([version, nombre]) => ({ version, nombre }));
  }, [demandes]);

  return (
    <div className="flex flex-col gap-6">
      <section className="carte p-4">
        <h2 className="titre-section">Créer une version de grille</h2>
        <p className="mt-1 text-xs text-slate-500">
          Les prix sont exprimés en FCFA (entiers). Chaque enregistrement crée une nouvelle version
          : jamais de modification d&apos;une grille déjà appliquée.
        </p>
        <form className="mt-4 grid gap-4 md:grid-cols-2" onSubmit={creer}>
          <div>
            <label htmlFor="quartier-tarif" className="etiquette">
              Quartier
            </label>
            <select
              id="quartier-tarif"
              className="champ"
              value={quartierId}
              onChange={(e) => setQuartierId(e.target.value)}
            >
              {quartiers.length > 0 ? (
                quartiers.map((quartier) => (
                  <option key={quartier.id} value={quartier.id}>
                    {quartier.nom}
                  </option>
                ))
              ) : (
                <option value="">Aucun quartier connu (créez d&apos;abord des demandes)</option>
              )}
            </select>
          </div>
          <div>
            <label htmlFor="type-service" className="etiquette">
              Type de service
            </label>
            <select
              id="type-service"
              className="champ"
              value={typeService}
              onChange={(e) => setTypeService(e.target.value)}
            >
              {TYPES_SERVICE.map((type) => (
                <option key={type} value={type}>
                  {type === 'PONCTUELLE' ? 'Collecte ponctuelle' : 'Abonnement'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="prix" className="etiquette">
              Prix (FCFA)
            </label>
            <input
              id="prix"
              type="number"
              min={0}
              step={50}
              className="champ"
              value={prix}
              onChange={(e) => setPrix(e.target.value)}
              required
            />
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn-primaire" disabled={envoi || quartiers.length === 0}>
              {envoi ? 'Enregistrement…' : 'Enregistrer la nouvelle version'}
            </button>
          </div>
          <div className="md:col-span-2">
            <span className="etiquette">Suppléments (facultatifs)</span>
            {supplements.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {supplements.map((supplement, index) => (
                  <li key={index} className="grid grid-cols-[1fr_130px_auto] gap-2">
                    <input
                      className="champ"
                      placeholder="Libellé (ex. bac de 120 L)"
                      value={supplement.libelle}
                      onChange={(e) =>
                        setSupplements((anciens) =>
                          anciens.map((s, i) => (i === index ? { ...s, libelle: e.target.value } : s)),
                        )
                      }
                      aria-label={`Libellé du supplément ${index + 1}`}
                    />
                    <input
                      className="champ"
                      type="number"
                      min={0}
                      step={50}
                      value={supplement.prix}
                      onChange={(e) =>
                        setSupplements((anciens) =>
                          anciens.map((s, i) => (i === index ? { ...s, prix: Number(e.target.value) } : s)),
                        )
                      }
                      aria-label={`Prix du supplément ${index + 1}`}
                    />
                    <button
                      type="button"
                      className="btn-neutre"
                      onClick={() =>
                        setSupplements((anciens) => anciens.filter((_, i) => i !== index))
                      }
                    >
                      Retirer
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <button
              type="button"
              className="btn-neutre mt-2"
              onClick={() => setSupplements((anciens) => [...anciens, { libelle: '', prix: 0 }])}
            >
              Ajouter un supplément
            </button>
          </div>
        </form>
        {message ? (
          <p className="mt-3 rounded-md border border-secondaire-200 bg-secondaire-50 p-3 text-sm text-secondaire-800">
            {message}
          </p>
        ) : null}
        {actionErreur ? (
          <p role="alert" className="mt-3 rounded-md border border-accent-300 bg-accent-50 p-3 text-sm text-accent-800">
            {actionErreur}
          </p>
        ) : null}
      </section>

      <section>
        <h2 className="titre-section mb-2">Versions créées pendant cette session</h2>
        {versions.length > 0 ? (
          <div className="carte overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2 text-left">Version</th>
                  <th className="px-3 py-2 text-left">Quartier</th>
                  <th className="px-3 py-2 text-left">Service</th>
                  <th className="px-3 py-2 text-right">Prix</th>
                  <th className="px-3 py-2 text-left">Suppléments</th>
                  <th className="px-3 py-2 text-left">État</th>
                </tr>
              </thead>
              <tbody>
                {versions.map((version) => (
                  <tr key={version.version} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2">n° {version.version}</td>
                    <td className="px-3 py-2">{version.quartier}</td>
                    <td className="px-3 py-2">
                      {version.typeService === 'PONCTUELLE' ? 'Collecte ponctuelle' : 'Abonnement'}
                    </td>
                    <td className="px-3 py-2 text-right">{formaterFcfa(version.prix)}</td>
                    <td className="px-3 py-2">
                      {version.supplements.length === 0
                        ? '—'
                        : version.supplements
                            .map((s) => `${s.libelle} (${formaterFcfa(s.prix)})`)
                            .join(', ')}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`badge ${
                          version.active
                            ? 'bg-secondaire-100 text-secondaire-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {version.active ? 'Active' : 'Archivée'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EtatVide message="Aucune version créée depuis cette console : l'historique complet des versions figure dans les journaux d'audit (administration)." />
        )}
      </section>

      <section>
        <h2 className="titre-section mb-2">Demandes en cours par grille figée</h2>
        {charge && demandes.length === 0 ? <Chargement libelle="Chargement des demandes…" /> : null}
        {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}
        {!charge && !erreur ? (
          repartitionGrilles.length > 0 ? (
            <ul className="liste-simple text-sm">
              {repartitionGrilles.map((ligne) => (
                <li key={ligne.version} className="flex items-center justify-between px-3 py-2">
                  <span>Grille version n° {ligne.version}</span>
                  <span className="text-slate-500">
                    {formaterNombre(ligne.nombre)} demande(s) en cours régie(s) par cette version
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EtatVide message="Aucune demande en cours : la répartition par grille apparaîtra avec les premières demandes." />
          )
        ) : null}
      </section>
    </div>
  );
}
