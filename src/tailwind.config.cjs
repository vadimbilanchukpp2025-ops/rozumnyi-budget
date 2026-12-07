// Tailwind CSS 3.4: темна тема вмикається класом .dark на <html> (перемикач у js/site.js, вибір у localStorage)
module.exports = {
  darkMode: 'class',
  content: ['./*.html', './js/**/*.js'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
      },
      colors: {
        brand: { 50: '#eef2ff', 100: '#e0e7ff', 600: '#4f46e5', 700: '#4338ca', 800: '#3730a3', 900: '#312e81' },
      },
      boxShadow: { card: '0 12px 32px rgba(15, 23, 42, .08)' },
    },
  },
};
