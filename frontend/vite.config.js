import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: '/TJMJ/',
  server: {
    fs: { allow: ['.', '../server/replay.js'] },
    allowedHosts: ['.loca.lt', '.ngrok-free.dev']
  }
})