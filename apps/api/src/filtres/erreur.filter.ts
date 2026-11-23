import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { ErreurMetier } from '@ecocollecte/noyau';

/** Codes métier servis avec un statut 404. */
const CODES_INTROUVABLES = new Set(['INTROUVABLE', 'MISSION_NON_DISPONIBLE']);

/** Codes métier servis avec un statut 403. */
const CODES_REFUSES = new Set(['ACCES_REFUSE', 'COMPTE_INACTIF', 'IDENTIFIANTS_INVALIDES']);

/**
 * Traduit toute erreur en contrat d'API : { code, message, details }.
 * Les erreurs métier du noyau ne fuient jamais de détail technique.
 */
@Catch()
export class FiltreErreurs implements ExceptionFilter {
  catch(exception: unknown, hote: ArgumentsHost): void {
    const reponse = hote.switchToHttp().getResponse<Response>();

    if (exception instanceof ErreurMetier) {
      const statut = CODES_INTROUVABLES.has(exception.code)
        ? HttpStatus.NOT_FOUND
        : CODES_REFUSES.has(exception.code)
          ? HttpStatus.FORBIDDEN
          : HttpStatus.UNPROCESSABLE_ENTITY;
      reponse.status(statut).json({
        code: exception.code,
        message: exception.message,
        details: exception.details ?? {},
      });
      return;
    }

    if (exception instanceof HttpException) {
      const corps = exception.getResponse();
      reponse.status(exception.getStatus()).json({
        code: exception.getStatus() === 401 ? 'NON_AUTHENTIFIE' : 'REQUETE_INVALIDE',
        message:
          typeof corps === 'string'
            ? corps
            : (corps as { message?: string }).message ?? 'Requête invalide.',
        details: {},
      });
      return;
    }

    console.error('[api] erreur non prévue', exception);
    reponse.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: 'ERREUR_INTERNE',
      message: "Une erreur interne est survenue. L'incident a été journalisé.",
      details: {},
    });
  }
}
