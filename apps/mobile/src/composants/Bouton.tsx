import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

/* ---------------------------------------------------------------------------
 * Bouton unique de l'application — couleurs du projet (bleu #1F4E79,
 * vert #2E7D32). Variante « danger » pour les actions irréversibles,
 * « texte » pour les liens discrets.
 * ------------------------------------------------------------------------- */

export type VarianteBouton = 'primaire' | 'secondaire' | 'succes' | 'danger' | 'texte';

interface PropsBouton {
  titre: string;
  onPress?: () => void;
  variante?: VarianteBouton;
  desactive?: boolean;
  /** Affiche une animation d'attente et bloque l'appui. */
  enCours?: boolean;
  compact?: boolean;
}

const COULEURS: Record<VarianteBouton, { fond: string; texte: string; bordure: string }> = {
  primaire: { fond: '#1F4E79', texte: '#FFFFFF', bordure: '#1F4E79' },
  secondaire: { fond: '#FFFFFF', texte: '#1F4E79', bordure: '#1F4E79' },
  succes: { fond: '#2E7D32', texte: '#FFFFFF', bordure: '#2E7D32' },
  danger: { fond: '#B3261E', texte: '#FFFFFF', bordure: '#B3261E' },
  texte: { fond: 'transparent', texte: '#1F4E79', bordure: 'transparent' },
};

export function Bouton({
  titre,
  onPress,
  variante = 'primaire',
  desactive = false,
  enCours = false,
  compact = false,
}: PropsBouton) {
  const bloque = desactive || enCours;
  const couleurs = COULEURS[variante];

  const styleConteneur: StyleProp<ViewStyle> = [
    styles.base,
    compact ? styles.compact : null,
    { backgroundColor: couleurs.fond, borderColor: couleurs.bordure },
    variante === 'secondaire' ? styles.bordure : null,
    bloque ? styles.bloque : null,
  ];

  return (
    <Pressable
      onPress={bloque ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={titre}
      accessibilityState={{ disabled: bloque, busy: enCours }}
      style={({ pressed }) => [styleConteneur, pressed && !bloque ? styles.appuye : null]}
    >
      {enCours ? (
        <ActivityIndicator color={couleurs.texte} />
      ) : (
        <Text style={[styles.libelle, { color: couleurs.texte }, compact ? styles.libelleCompacte : null]}>
          {titre}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 18,
    marginVertical: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  bordure: { borderWidth: 1 },
  compact: { minHeight: 40, paddingHorizontal: 12, marginVertical: 2 },
  appuye: { opacity: 0.85 },
  bloque: { opacity: 0.5 },
  libelle: { fontSize: 17, fontWeight: '600', textAlign: 'center' } as TextStyle,
  libelleCompacte: { fontSize: 14, fontWeight: '500' } as TextStyle,
});
