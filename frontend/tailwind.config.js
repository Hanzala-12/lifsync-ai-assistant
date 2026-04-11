/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          ink: "#1d2a35",
          clay: "#c07a4f",
          mist: "#eef1ec",
          moss: "#6f7c5d",
        },
      },
      boxShadow: {
        soft: "0 10px 30px rgba(29, 42, 53, 0.12)",
      },
    },
  },
  plugins: [],
};
