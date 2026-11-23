import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  createParamDecorator,
} from '@nestjs/common';
import { SERVICE_JETONS, type ServiceJetons } from '../modules/identite/domaine/ports';

/** Requête enrichie par la garde d'authentification. */
export interface RequeteAuthentifiee {
  headers: Record<string, string | string[] | undefined>;
  utilisateurId?: string;
  role?: 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR';
  telephone?: string;
}

/**
 * Garde d'authentification : « Authorization: Bearer <jeton court> ».
 * Le jeton est vérifié par le port SERVICE_JETONS ; l'identité est posée sur la requête.
 */
@Injectable()
export class GardeJeton implements CanActivate {
  constructor(@Inject(SERVICE_JETONS) private readonly jetons: ServiceJetons) {}

  canActivate(contexte: ExecutionContext): boolean {
    const requete = contexte.switchToHttp().getRequest<RequeteAuthentifiee>();
    const autorisation = requete.headers['authorization'];
    if (typeof autorisation !== 'string' || !autorisation.startsWith('Bearer ')) {
      throw new HttpException(
        { code: 'NON_AUTHENTIFIE', message: 'Jeton manquant.' },
        HttpStatus.UNAUTHORIZED,
      );
    }
    const identite = this.jetons.verifierJeton(autorisation.slice('Bearer '.length));
    if (!identite) {
      throw new HttpException(
        { code: 'NON_AUTHENTIFIE', message: 'Jeton invalide ou expiré.' },
        HttpStatus.UNAUTHORIZED,
      );
    }
    requete.utilisateurId = identite.id;
    requete.role = identite.role;
    requete.telephone = identite.telephone;
    return true;
  }
}

/** Paramètre décoré : identité de l'utilisateur authentifié. */
export const UtilisateurCourant = createParamDecorator(
  (_donnees: unknown, contexte: ExecutionContext) => {
    const requete = contexte.switchToHttp().getRequest<RequeteAuthentifiee>();
    return {
      id: requete.utilisateurId as string,
      role: requete.role as NonNullable<RequeteAuthentifiee['role']>,
      telephone: requete.telephone as string,
    };
  },
);

/** Garde de rôles : n'autorise que les rôles listés. */
@Injectable()
export class GardeRoles implements CanActivate {
  constructor(
    private readonly jetons: ServiceJetons,
    private readonly rolesAutorises: Array<RequeteAuthentifiee['role']>,
  ) {}

  canActivate(contexte: ExecutionContext): boolean {
    const requete = contexte.switchToHttp().getRequest<RequeteAuthentifiee>();
    const autorisation = requete.headers['authorization'];
    if (typeof autorisation !== 'string' || !autorisation.startsWith('Bearer ')) {
      throw new HttpException(
        { code: 'NON_AUTHENTIFIE', message: 'Jeton manquant.' },
        HttpStatus.UNAUTHORIZED,
      );
    }
    const identite = this.jetons.verifierJeton(autorisation.slice('Bearer '.length));
    if (!identite) {
      throw new HttpException(
        { code: 'NON_AUTHENTIFIE', message: 'Jeton invalide ou expiré.' },
        HttpStatus.UNAUTHORIZED,
      );
    }
    requete.utilisateurId = identite.id;
    requete.role = identite.role;
    requete.telephone = identite.telephone;
    if (!this.rolesAutorises.includes(identite.role)) {
      throw new HttpException(
        { code: 'ACCES_REFUSE', message: "Vous n'êtes pas autorisé à effectuer cette opération." },
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
