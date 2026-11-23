import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Telephone } from '@ecocollecte/noyau';
import type {
  IdentiteJetons,
  PaireJetons,
  ServiceHachage,
  ServiceJetons,
  ServiceOtp,
} from '../domaine/ports';

/* ---------------------------------------------------------------------------
 * Services d'infrastructure de l'identité, sans dépendance à la base :
 * hachage scrypt, OTP simulé (section 5.1 du cahier des charges), jetons HMAC.
 * ------------------------------------------------------------------------- */

/** Hachage scrypt natif Node (aucune bibliothèque externe exigée). */
export class HachageScrypt implements ServiceHachage {
  async hacher(motDePasse: string): Promise<string> {
    const sel = randomBytes(16).toString('hex');
    const cle = scryptSync(motDePasse, sel, 32).toString('hex');
    return `scrypt$${sel}$${cle}`;
  }

  async verifier(motDePasse: string, empreinte: string): Promise<boolean> {
    const morceaux = empreinte.split('$');
    if (morceaux.length !== 3 || morceaux[0] !== 'scrypt') {
      return false;
    }
    const attendu = scryptSync(motDePasse, morceaux[1], 32);
    const obtenu = Buffer.from(morceaux[2], 'hex');
    return attendu.length === obtenu.length && timingSafeEqual(attendu, obtenu);
  }
}

/**
 * OTP simulé (aucune passerelle SMS disponible — section 5.1) :
 * le code à usage unique est écrit dans les journaux, renvoyé dans la réponse
 * lorsque MODE_DEMO=true, et visible dans la console d'administration.
 */
export class ServiceOtpSimule implements ServiceOtp {
  private codes = new Map<string, { code: string; emisLe: Date; consomme: boolean }>();
  private readonly dureeValiditeMs = 5 * 60_000;

  constructor(private readonly modeDemo: boolean) {}

  async genererEtEnvoyer(telephone: Telephone): Promise<void> {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    this.codes.set(telephone.valeur, { code, emisLe: new Date(), consomme: false });
    // Écrit dans les journaux, comme l'exige le cahier des charges.
    console.info(`[otp] code envoyé à ${telephone.masquer()} : ${code}`);
  }

  async verifier(telephone: Telephone, code: string): Promise<boolean> {
    const entree = this.codes.get(telephone.valeur);
    if (!entree || entree.consomme) {
      return false;
    }
    const expire = Date.now() - entree.emisLe.getTime() > this.dureeValiditeMs;
    if (expire || entree.code !== code) {
      return false;
    }
    entree.consomme = true;
    return true;
  }

  codeEnClairSiDemo(telephone: Telephone): string | null {
    if (!this.modeDemo) {
      return null;
    }
    return this.codes.get(telephone.valeur)?.code ?? null;
  }

  listerRecents() {
    return [...this.codes.entries()]
      .slice(-20)
      .map(([telephone, entree]) => ({
        telephone,
        code: entree.code,
        emisLe: entree.emisLe,
        consomme: entree.consomme,
      }));
  }
}

interface ChargeJeton extends IdentiteJetons {
  type: 'jeton' | 'rafraichissement';
  expireLe: number;
}

/** Jetons HMAC signés maison : jeton court (2 h) + rafraîchissement (30 jours). */
export class ServiceJetonsHmac implements ServiceJetons {
  private readonly dureeJetonMs = 2 * 60 * 60 * 1000;
  private readonly dureeRafraichissementMs = 30 * 24 * 60 * 60 * 1000;

  constructor(private readonly secret: string) {}

  emettre(identite: IdentiteJetons): PaireJetons {
    const maintenant = Date.now();
    return {
      jeton: this.signer({ ...identite, type: 'jeton', expireLe: maintenant + this.dureeJetonMs }),
      rafraichissement: this.signer({
        ...identite,
        type: 'rafraichissement',
        expireLe: maintenant + this.dureeRafraichissementMs,
      }),
      identite,
    };
  }

  verifierJeton(jeton: string): IdentiteJetons | null {
    return this.lire(jeton, 'jeton');
  }

  renouveler(rafraichissement: string): PaireJetons | null {
    const identite = this.lire(rafraichissement, 'rafraichissement');
    if (!identite) {
      return null;
    }
    return this.emettre(identite);
  }

  private signer(charge: ChargeJeton): string {
    const corps = Buffer.from(JSON.stringify(charge)).toString('base64url');
    const empreinte = createHmac('sha256', this.secret).update(corps).digest('base64url');
    return `${corps}.${empreinte}`;
  }

  private lire(valeur: string, typeAttendu: 'jeton' | 'rafraichissement'): IdentiteJetons | null {
    const [corps, empreinte] = valeur.split('.');
    if (!corps || !empreinte) {
      return null;
    }
    const attendu = createHmac('sha256', this.secret).update(corps).digest('base64url');
    const a = Buffer.from(empreinte);
    const b = Buffer.from(attendu);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return null;
    }
    try {
      const charge = JSON.parse(Buffer.from(corps, 'base64url').toString()) as ChargeJeton;
      if (charge.type !== typeAttendu || charge.expireLe < Date.now()) {
        return null;
      }
      const { id, role, telephone, nom } = charge;
      return { id, role, telephone, nom };
    } catch {
      return null;
    }
  }
}
