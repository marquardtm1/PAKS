import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

// Tests teilen sich Alias/Plugins mit dem App-Build (vite.config.ts).
// Umgebung: node — die getestete Logik (Speicherschicht, ZIP, stripForSharing)
// ist DOM-frei; Browser-APIs werden in den jeweiligen Tests gezielt ersetzt.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ['src/**/*.test.ts'],
      environment: 'node',
    },
  }),
)
