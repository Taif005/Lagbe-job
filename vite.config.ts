
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('lucide-react')) {
              return 'icons'
            }

            if (
              id.includes('@supabase') ||
              id.includes('@supabase-js') ||
              id.includes('@supabase/postgrest') ||
              id.includes('@supabase/auth') ||
              id.includes('@supabase/realtime') ||
              id.includes('@supabase/storage')
            ) {
              return 'supabase'
            }

            if (
              id.includes('react') ||
              id.includes('scheduler')
            ) {
              return 'react-vendor'
            }
          }
        },
      },
    },
  },
})
