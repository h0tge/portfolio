# Portfolio

Portfolio personal construido con **Astro** (estático), **Three.js** para la escena 3D de la portada y **GSAP** para las transiciones, con casos de estudio largos de proyectos publicados y versión ligera / accesible sin WebGL.

## Capturas

![Portada 3D en escritorio](docs/capturas/portada-escritorio.webp)

| Caso de estudio | Versión ligera (sin WebGL) |
| --- | --- |
| ![Caso de estudio](docs/capturas/caso-estudio.webp) | ![Versión ligera](docs/capturas/version-ligera.webp) |

| Portada en móvil | Caso de estudio en móvil |
| --- | --- |
| <img src="docs/capturas/portada-movil.webp" width="260" alt="Portada en móvil"> | <img src="docs/capturas/caso-movil.webp" width="260" alt="Caso de estudio en móvil"> |

## Desarrollo

Requiere Node.js `>= 22.23.4`.

```sh
npm install
npm run dev
```

| Comando | Acción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en `localhost:4321` |
| `npm run build` | Genera el sitio estático en `dist/` |
| `npm run preview` | Previsualiza el build de producción en local |

## Estructura

- `src/pages/` — portada, casos de estudio (`/proyectos/*`) y página 404.
- `src/scene/` — escena 3D de Three.js, cámara, iluminación horneada y escritorio interactivo.
- `src/components/` — componentes compartidos y casos de estudio.
- `public/` — modelos 3D (`.glb`), mapas horneados, texturas, fuentes OFL e imágenes.

## Créditos y licencias

- Modelos 3D y texturas (CC BY 4.0 y CC0): ver [`docs/creditos-modelos.md`](docs/creditos-modelos.md).
- Tipografías **Archivo** y **Azeret Mono** bajo licencia SIL Open Font License 1.1 (`public/fonts/`).
