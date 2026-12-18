/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'store-primary': 'rgb(var(--pk-primary-rgb, 4 120 87) / <alpha-value>)',
        'store-primary-fg': 'var(--pk-primary-foreground, #FFFFFF)',
        'store-surface': 'var(--pk-surface, #ECFDF5)',
        'store-accent': 'var(--pk-accent, #065F46)',
        'store-border': 'var(--pk-border, #A7F3D0)',
        'store-text': 'var(--pk-text, #0F172A)',
        'store-text-muted': 'var(--pk-text-muted, #475569)',
      },
    },
  },
  plugins: [],
};
