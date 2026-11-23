import { Position } from '@ecocollecte/noyau';
import type { MissionDTO } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * Tri des missions du collecteur — créneau d'abord, proximité ensuite
 * (section 11 du cahier des charges). Fonction PURE, testable.
 * ------------------------------------------------------------------------- */

/** Tri : créneau de début, puis distance (mission sans distance en fin). */
export function trierMissionsParCreneauPuisProximite(
  missions: Array<MissionDTO | { demandeId: string; creneau: { debut: string; fin: string }; distanceMetres?: number }>,
): MissionDTO[] {
  return [...(missions as MissionDTO[])].sort((a, b) => {
    const parCreneau = a.creneau.debut.localeCompare(b.creneau.debut);
    if (parCreneau !== 0) {
      return parCreneau;
    }
    return (
      (a.distanceMetres ?? Number.MAX_SAFE_INTEGER) -
      (b.distanceMetres ?? Number.MAX_SAFE_INTEGER)
    );
  });
}

/** Recalcule les distances au domicile à partir de la position courante. */
export function recalculerDistances(
  missions: MissionDTO[],
  positionCourante: { latitude: number; longitude: number },
): MissionDTO[] {
  const origine = Position.creer(positionCourante.latitude, positionCourante.longitude, 10, {
    confirmePrecisionFaible: true,
  });
  return missions.map((mission) => ({
    ...mission,
    distanceMetres: origine.distanceVers(
      Position.creer(
        mission.domicile.position.latitude,
        mission.domicile.position.longitude,
        10,
        { confirmePrecisionFaible: true },
      ),
    ),
  }));
}
