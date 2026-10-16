/** @type {import('tailwindcss').Config} */
// Solo usamos Preflight (`@tailwind base`); el sistema visual vive en src/styles/*.css.
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [],
};
