# Super Papita Smash

Juego de peleas 2.5D estilo Smash Bros con los personajes de la **Patrulla
Cítrica** y **Super Papita**, hecho en **Godot 4**. Cinco luchadores
jugables: **Superbanana**, **Fabio la Faba**, **Mexican Bros** (taco y
nacho en dúo, como el dibujo), **Sidra Man** (botella de sidra seria, como
el dibujo) y **Super Papita** (sombrero de copa negro, capa roja y emblema
triangular, sin aspiradora), modelados solo con primitivas 3D de Godot, sin
assets externos.

## Modo arcade por niveles

Elige tu luchador y vence a los demás en orden, **cada uno en su sitio**:
Superbanana en **Jungle Japes**, Fabio la Faba en **la cazuela de fabada**,
Mexican Bros en **la taquería**, Sidra Man en **el llagar de sidra** y
Super Papita en **la mansión**. La IA se vuelve más difícil en cada nivel;
al perder puedes reintentar el nivel, y tras el último espera el **jefe
final: Super Papita Dorado** gigante, con 5 vidas, en la mansión.
También hay **combate suelto** contra un rival al azar en su escenario.

## Cómo se juega

Elige tu luchador en la pantalla de título; el otro lo controla la máquina.
No hay barra de vida: cada golpe sube el **porcentaje** del rival, y cuanto
más porcentaje tenga, más lejos saldrá despedido. Gana quien eche al otro
del escenario hasta dejarle sin sus **3 vidas**.

- **Moverse en el plano lateral (2.5D):** eje horizontal del joystick
  virtual (táctil), WASD o flechas; el eje vertical baja de plataforma,
  recupera o esquiva según contexto, como en Smash
- **Saltar:** Espacio (pulsa otra vez en el aire para el doble salto)
- **Golpe:** J (o Z)
- **Especial:** K (o X)
  - Superbanana lanza su **cáscara boomerang**, que va y vuelve.
  - Fabio la Faba lanza una **fabona en arco** que pega fuerte.
  - Mexican Bros lanza un **jalapeño picante** y Sidra Man un **chorro de
    sidra escanciado** en arco que empuja.
  - Todos golpean con **puñetazos** (golpe normal), **patada** smash
    cargada y patada voladora en el aire. El especial de Super Papita es
    la **rodada patata**: rueda hacia el rival y lo arrolla.
- **Táctil:** joystick único de 360 grados abajo a la izquierda, como el de
  Superpapita Mansion, y botones grandes SALTO, GOLPE y ESPECIAL a la
  derecha, con iconos dibujados y tamaño proporcional a la pantalla:
  multitáctil real, un pulgar mueve y el otro salta o golpea. Solo aparecen
  en pantallas táctiles.
- **Cámara lateral dinámica estilo Smash:** encuadra a ambos luchadores,
  se acerca/aleja según su separación y sigue la acción; arrastrar da un
  leve parallax y la tecla **C** o el botón **Vista** vuelve al encuadre
  por defecto.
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
  Bloquea sin subir % y casi sin empuje: escudando no te pueden tirar
  fuera de la plataforma (el agarre sí atraviesa el escudo). Se desgasta,
  encoge y si se rompe aturde.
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
  fabada volcánica (Fabio), lluvia de tacos de la piñata (Mexican Bros) o
géiser de sidra escanciada (Sidra Man). El HUD avisa con «FINAL!» y aura dorada.
- La IA usa escudo, esquiva, agarre contra escudo, smash cargado ocasional,
  recuperación, objetos y su Final Smash, sin ser perfecta.

- **Escenarios-casa en 2.5D**, uno por luchador, con la misma geometría
  jugable amplia (dos bases, plataforma central y dos altas): Jungle Japes
  (río que te devuelve a la orilla con +6%), la cazuela de fabada, la
  taquería con cactus y sombrero gigante, el llagar con barriles y botellas
  y la mansión con retratos y lámpara. Caer bajo el escenario no es KO:
  vuelves con +6%. Las zonas de KO están alejadas y el agarre de borde es
  generoso, así que solo pierdes vida si sales despedido de verdad.
- **Knockback suave:** los golpes normales empujan poco a % bajo/medio y
  con trayectoria más horizontal que vertical; solo a % alto o con smash
  cargado/Final Smash se sale despedido de verdad.

- **Rendimiento (web iPhone/iPad):** sin glow ni ajuste de color, sombras
  ortogonales de un solo split y solo proyectadas por los luchadores,
  materiales compartidos por color, decorado reducido y de baja poligonación,
  partículas a la mitad y render 3D al 85%. Modo de medición:
  `-- --smash-bench` imprime FPS, draw calls y primitivas.


## Inspiración Smash 64 (todo original)

Sin assets, código, música ni gráficos de ninguna ROM: solo ideas de
diseño genéricas del género, con personajes y escenarios propios.

- **Proporción y cámara:** luchadores grandes frente a la plataforma y
  encuadre lateral cercano estilo Smash 64; fondos amplios y coloridos
  con capas de siluetas en profundidad, baratas de dibujar.
- **Física:** carrera rápida, salto corto soltando SALTO pronto y salto
  largo manteniendo, doble salto, caída rápida con joystick abajo y
  pequeña pausa al aterrizar (más si caes atacando en el aire).
- **Ataques:** jab en combo de 3 puñetazos que enlaza a % bajo, smash
  cargado con pausa, aéreo con lag de aterrizaje, agarre con pummel
  (GOLPE agarrando) y lanzamiento adelante/atrás con dirección (el de
  atrás pega más), escudo que se rompe aturdiendo, esquiva y **tech**
  (ESCUDO justo antes de tocar suelo golpeado).
- **Objetos que caen con su nombre flotante:** bola Smash, **porra de
  pan** fortísima de 3 usos, **bomba** redonda que se lanza con GOLPE y
  explota (también a quien la lanzó), **estrella** de invencibilidad,
  **corazón** que cura 50%, **caja** que se rompe y suelta un objeto y
  manzana. Se cogen tocándolos.
- **Combate:** pantalla de versus con nombres, cuenta atrás 3-2-1
  ¡A LUCHAR!, anuncio ¡K.O.! y reaparición en plataforma flotante
  descendente con invulnerabilidad breve.
- **Peligros por escenario:** fantasma que empuja en la mansión,
  barriles cañón laterales en Jungle Japes que te disparan de vuelta,
  vapor que eleva sobre la cazuela, plataforma sombrero móvil y viento
  de arena en la taquería, y barril rodante en el llagar.
- **Sonido sintetizado por código** (osciladores y ruido, sin archivos):
  golpes, salto, escudo, KO, cuenta atrás, objetos, Final Smash y una
  musiquita de fondo original en bucle. Arranca tras el primer toque
  (regla del navegador) y tiene botón **Sonido: ON/OFF**.
