import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base를 상대 경로로 두어 GitHub Pages의 하위 주소(/저장소이름/)에서도 그대로 동작합니다.
export default defineConfig({
  base: './',
  plugins: [react()],
})
