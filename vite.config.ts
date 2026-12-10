import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    // Tests pin dates in Europe/Warsaw, like the Swift tests.
    env: { TZ: 'Europe/Warsaw' },
  },
})
