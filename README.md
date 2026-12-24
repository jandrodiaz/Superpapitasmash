# Super Papita Smash

Juego de peleas 2.5D estilo Smash en 3D construido con **React + TypeScript + Three.js + Vite** (compatible con ordenador, móvil/iPad horizontal y PWA instalable).

## Ejecutar en local

```bash
npm install
npm run dev
```

Abre `http://localhost:3000`.

## Compilar para producción

```bash
npm run build
```

Genera la web estática en `dist/` con rutas relativas (`base: './'`), lista para **GitHub Pages**.

## Desplegar en GitHub Pages

El repositorio incluye el flujo automático `.github/workflows/deploy.yml` que compila Vite y publica exclusivamente la carpeta `dist/` (sustituyendo cualquier exportación antigua de Godot).

1. Sube los cambios a la rama principal (`main` o `master`).
2. En GitHub, ve a **Settings → Pages**.
3. En **Build and deployment → Source**, selecciona **GitHub Actions**.
4. Si existía algún workflow antiguo de Godot en `.github/workflows/`, bórralo.
5. Ejecuta el workflow **Deploy to GitHub Pages** (o haz un push) y recarga con caché limpia.
