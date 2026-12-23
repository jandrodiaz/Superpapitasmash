# Super Papita Smash

Juego de peleas 3D estilo Smash Bros con los personajes de la **Patrulla
Cítrica** y **Super Papita**, hecho en **Godot 4**. Tres luchadores
jugables: **Superbanana**, **Fabio la Faba** y **Super Papita** (como el
dibujo original: sombrero de copa negro, capa roja y emblema triangular,
sin aspiradora), modelados solo con
primitivas 3D de Godot, sin assets externos. El rival lo controla la
máquina y sale al azar entre los que no elijas.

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
  - Super Papita golpea a **cabezazo de patata** y su especial es la
    **rodada patata**: rueda hacia el rival y lo arrolla.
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

El combate tiene **hitstop** al conectar (atacante y defensor se congelan
unos frames, más con golpes fuertes y % alto), **cámara de impacto** con
micro-shake y ligero zoom, **cámara lenta breve en el KO**, luchadores que
se ven **magullados** según sube su % (tinte rojizo, estrellas sobre la
cabeza y sudor a % muy alto), animación con anticipación, recuperación,
recoil e inclinación por aceleración, **input buffer** de ~0,15 s para que
no se pierdan pulsaciones, rim light por personaje y trails en la rodada
de Super Papita y en el boomerang. Todo con renderer Compatibility y
efectos baratos para mantener 60 FPS en web móvil.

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

## Mecánicas estilo Smash (adaptadas a la arena 3D)

- **Escudo:** mantén ESCUDO (táctil), L/Mayús (teclado) o gatillos (mando).
  Bloquea sin subir %, pero se desgasta, encoge y si se rompe aturde.
  **Escudo + dirección** del joystick = esquiva/rodada (también en el aire,
  una vez hasta tocar suelo).
- **Smash cargado:** mantén GOLPE/J en el suelo (brilla y tiembla) y suelta
  para pegar mucho más fuerte según la carga. Toque corto = golpe normal.
  En el aire, GOLPE es un ataque aéreo diferenciado.
- **Recuperación:** ESPECIAL/K en el aire con el joystick hacia arriba (o sin
  saltos) es el Up-B: tercer salto con impulso, una vez hasta tocar suelo o
  agarrar el borde de la arena, que te cuelga un instante y te sube solo.
- **Agarre:** escudo+golpe (o U / Y en mando) cerca del rival; atraviesa el
  escudo. Lanza con golpe/especial en la dirección del joystick; el agarrado
  forcejea pulsando botones y a % bajo se suelta antes.
- **Plataformas:** joystick abajo + salto baja atravesando la plataforma
  elevada en la que estés.
- **Objetos:** de vez en cuando cae una **bola Smash** flotante (rómpela a
  golpes o con proyectiles) y una **manzana** que baja tu % en 18. Quien
  rompe la bola obtiene el **Final Smash** con ESPECIAL: lluvia de patatas
  con sombrero (Super Papita), racimo explosivo teledirigido (Superbanana)
  o fabada volcánica (Fabio). El HUD avisa con «FINAL!» y aura dorada.
- La IA usa escudo, esquiva, agarre contra escudo, smash cargado ocasional,
  recuperación, objetos y su Final Smash, sin ser perfecta.
