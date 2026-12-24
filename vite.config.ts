import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative Pfade, damit die Oberfläche auch hinter einem Reverse Proxy mit Unterpfad läuft
export default defineConfig({ root: "web", base: "./", plugins: [react()], build: { outDir: "../dist", emptyOutDir: true, assetsInlineLimit: 0 } });
