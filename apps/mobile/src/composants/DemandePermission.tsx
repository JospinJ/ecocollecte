import { Modal, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Bouton } from './Bouton';

/* ---------------------------------------------------------------------------
 * Demande de permission « au moment où elle sert » (section 16.4) :
 * l'écran affiche d'abord une explication en français, l'appui sur
 * « Continuer » déclenche ALORS la demande système (GPS, caméra,
 * notifications, localisation en arrière-plan pendant une tournée).
 * ------------------------------------------------------------------------- */

interface PropsDemandePermission {
  visible: boolean;
  /** Clé i18n de l'explication (permissions.localisation.explication…). */
  explication: string;
  onContinuer: () => void;
  onAnnuler: () => void;
}

export function DemandePermission({ visible, explication, onContinuer, onAnnuler }: PropsDemandePermission) {
  const { t } = useTranslation();
  if (!visible) {
    return null;
  }
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onAnnuler}>
      <View style={styles.fond}>
        <View style={styles.fenetre}>
          <Text style={styles.titre}>{t('permissions.titre')}</Text>
          <Text style={styles.explication}>{explication}</Text>
          <Bouton titre={t('permissions.continuer')} onPress={onContinuer} />
          <Bouton titre={t('commun.annuler')} variante="texte" onPress={onAnnuler} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fond: {
    flex: 1,
    backgroundColor: 'rgba(38, 50, 56, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  fenetre: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    width: '100%',
    maxWidth: 420,
  },
  titre: { fontSize: 18, fontWeight: '700', color: '#1F4E79', marginBottom: 10 },
  explication: { fontSize: 15, color: '#37474F', marginBottom: 14, lineHeight: 22 },
});
