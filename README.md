# Super Papita Smash 🍌🫘

Juego de peleas 3D estilo Smash Bros con los personajes de la **Patrulla
Cítrica**, hecho en **Godot 4**. Primera versión jugable: **Superbanana**
contra **Fabio la Faba**, modelados solo con primitivas 3D de Godot, sin
assets externos.

## Cómo se juega

Elige tu luchador en la pantalla de título; el otro lo controla la máquina.
No hay barra de vida: cada golpe sube el **porcentaje** del rival, y cuanto
más porcentaje tenga, más lejos saldrá despedido. Gana quien eche al otro
del escenario hasta dejarle sin sus **3 vidas**.

- **Moverse:** A/D o flechas ← →
- **Saltar:** W, ↑ o Espacio (pulsa otra vez en el aire para el doble salto)
- **Golpe:** J (o Z)
- **Especial:** K (o X)
  - Superbanana lanza su **cáscara boomerang**, que va y vuelve.
  - Fabio la Faba lanza una **fabona en arco** que pega fuerte.
- **Táctil:** botones en pantalla (◀ ▶ SALTO GOLPE ESPECIAL), pensado para
  iPad y móvil.
- También funciona con mando (stick izquierdo, A saltar, X golpe, B especial).

## Abrirlo en Godot 4

1. Instala [Godot 4.3](https://godotengine.org/download) (o cualquier 4.x).
2. En el gestor de proyectos, pulsa **Importar** y elige el `project.godot`
   de esta carpeta.
3. Pulsa **F5** (o el botón ▶) para jugar.

Todo el juego se construye por código: `scripts/main.gd` (escenario,
cámara, HUD, menús e IA), `scripts/fighter.gd` (luchadores y sus modelos
con primitivas) y `scripts/projectile.gd` (ataques especiales).

## Exportar a web

El proyecto usa el renderer **Compatibility** y ventana 1280×720 con
stretch, pensado para web. Ya incluye un preset de exportación **Web** en
`export_presets.cfg` (sin hilos, para que funcione en GitHub Pages sin
cabeceras especiales): en Godot, **Proyecto → Exportar → Web**, instala las
plantillas de exportación si te lo pide y exporta a `build/web/index.html`.
