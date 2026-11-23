import type { Config } from 'tailwindcss';

/*
 * Palette de la console EcoCollecte (section 16.1 du cahier des charges) :
 *  - primaire : bleu #1F4E79 (couleur dominante, en-tête sombre) ;
 *  - secondaire : vert #2E7D32 (succès, confirmations) ;
 *  - accent : ambre #F59E0B (attente, avertissements).
 * Les nuances intermédiaires sont des dégradés sobres de ces trois teintes.
 */
const configuration: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primaire: {
          50: '#F1F6FA',
          100: '#D9E6F0',
          200: '#B6CDE1',
          300: '#8DAECF',
          400: '#5F8BB8',
          500: '#3D6DA0',
          600: '#2A5A8C',
          700: '#1F4E79',
          800: '#173D5E',
          900: '#102C44',
          950: '#0A1E2F',
        },
        secondaire: {
          50: '#F1F8F2',
          100: '#DDEBDF',
          200: '#B9D9BE',
          300: '#8FC199',
          400: '#5FA468',
          500: '#3D8B47',
          600: '#2E7D32',
          700: '#276B2B',
          800: '#1F5623',
          900: '#173F1A',
          950: '#0C2810',
        },
        accent: {
          50: '#FFFBEB',
          100: '#FEF3C7',
          200: '#FDE68A',
          300: '#FCD34D',
          400: '#FBBF24',
          500: '#F59E0B',
          600: '#D97706',
          700: '#B45309',
          800: '#92400E',
          900: '#78350F',
        },
      },
      boxShadow: {
        carte: '0 1px 2px 0 rgba(15, 23, 42, 0.06), 0 1px 3px 0 rgba(15, 23, 42, 0.08)',
      },
    },
  },
  plugins: [],
};

export default configuration;
