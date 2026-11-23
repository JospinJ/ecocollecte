import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import type { ReactNode } from 'react';

/* ---------------------------------------------------------------------------
 * Champ de formulaire avec libellé, aide et message d'erreur en français.
 * « Champ » habille n'importe quel contrôle ; « ChampTexte » fournit la
 * saisie clavier (texte, nombre, code OTP...) pilotée par React Hook Form.
 * ------------------------------------------------------------------------- */

interface PropsChamp {
  libelle: string;
  erreur?: string;
  aide?: string;
  children: ReactNode;
}

export function Champ({ libelle, erreur, aide, children }: PropsChamp) {
  return (
    <View style={styles.conteneur}>
      <Text style={styles.libelle}>{libelle}</Text>
      {children}
      {aide && !erreur ? <Text style={styles.aide}>{aide}</Text> : null}
      {erreur ? <Text style={styles.erreur} accessibilityRole="alert">{erreur}</Text> : null}
    </View>
  );
}

interface PropsChampTexte extends TextInputProps {
  libelle: string;
  erreur?: string;
  aide?: string;
  /** Style de clavier : texte libre, nombre, code de confirmation. */
  sorte?: 'texte' | 'nombre' | 'code';
}

export function ChampTexte({
  libelle,
  erreur,
  aide,
  sorte = 'texte',
  style,
  ...proprietes
}: PropsChampTexte) {
  return (
    <Champ libelle={libelle} erreur={erreur} aide={aide}>
      <TextInput
        style={[styles.saisie, style]}
        keyboardType={
          sorte === 'nombre' ? 'number-pad' : sorte === 'code' ? 'number-pad' : 'default'
        }
        maxLength={sorte === 'code' ? 6 : undefined}
        autoCapitalize="none"
        autoCorrect={sorte === 'texte' ? undefined : false}
        placeholderTextColor="#8A8A8A"
        {...proprietes}
      />
    </Champ>
  );
}

const styles = StyleSheet.create({
  conteneur: { marginVertical: 8 },
  libelle: { fontSize: 15, fontWeight: '600', color: '#263238', marginBottom: 6 },
  aide: { fontSize: 13, color: '#607D8B', marginTop: 4 },
  erreur: { fontSize: 13, color: '#B3261E', marginTop: 4 },
  saisie: {
    borderWidth: 1,
    borderColor: '#B0BEC5',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    minHeight: 50,
    fontSize: 16,
    color: '#263238',
  },
});
