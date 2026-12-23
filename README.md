# Super Papita Smash

Juego de peleas 3D estilo Smash Bros con los personajes de la **Patrulla
Cítrica**, hecho en **Godot 4**. Primera versión jugable: **Superbanana**
contra **Fabio la Faba**, modelados solo con primitivas 3D de Godot, sin
assets externos.

## Cómo se juega

Elige tu luchador en la pantalla de título; el otro lo controla la máquina.
No hay barra de vida: cada golpe sube el **porcentaje** del rival, y cuanto
más porcentaje tenga, más lejos saldrá despedido. Gana quien eche al otro
del escenario hasta dejarle sin sus **3 vidas**.

- **Moverse en 3D por la arena circular:** joystick virtual 360 (táctil),
  WASD o flechas, relativo a la cámara
- **Saltar:** Espacio (pulsa otra vez en el aire para el doble salto)
- **Golpe:** J (o Z)
- **Especial:** K (o X)
  - Superbanana lanza su **cáscara boomerang**, que va y vuelve.
  - Fabio la Faba lanza una **fabona en arco** que pega fuerte.
- **Táctil:** joystick único de 360 grados abajo a la izquierda, como el de
  Superpapita Mansion, y botones grandes SALTO, GOLPE y ESPECIAL a la
  derecha, con iconos dibujados y tamaño proporcional a la pantalla:
  multitáctil real, un pulgar mueve y el otro salta o golpea. Solo aparecen
  en pantallas táctiles.
- **Cámara:** arrastra con el ratón o con un dedo en una zona libre de la
  pantalla para girar la vista alrededor del escenario; rueda del ratón o
  pellizco para acercar/alejar, y tecla **C** o botón **Vista** para volver a
  la vista por defecto. Los botones táctiles tienen prioridad sobre el
  arrastre.
- También funciona con mando (stick izquierdo, A saltar, X golpe, B especial).

## Abrirlo en Godot 4

1. Instala [Godot 4.3](https://godotengine.org/download) (o cualquier 4.x).
2. En el gestor de proyectos, pulsa **Importar** y elige el `project.godot`
   de esta carpeta.
3. Pulsa **F5** (o el botón ▶) para jugar.

Todo el juego se construye por código: `scripts/main.gd` (escenario,
cámara, HUD, menús e IA), `scripts/fighter.gd` (luchadores y sus modelos
con primitivas), `scripts/projectile.gd` (ataques especiales) y
`scripts/touch_button.gd` (botones táctiles multitáctil) y
`scripts/joystick.gd` (joystick virtual 360).

## Exportar a web

El proyecto usa el renderer **Compatibility** y ventana 1280×720 con
stretch, pensado para web. Ya incluye un preset de exportación **Web** en
`export_presets.cfg` (sin hilos, para que funcione en GitHub Pages sin
cabeceras especiales): en Godot, **Proyecto → Exportar → Web**, instala las
plantillas de exportación si te lo pide y exporta a `build/web/index.html`.
