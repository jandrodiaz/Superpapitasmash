extends Node3D
## Super Papita Smash — peleas 3D estilo Smash Bros con la Patrulla Cítrica.
## Todo el escenario, la cámara, el HUD y los menús se construyen por código;
## los luchadores viven en fighter.gd y los proyectiles en projectile.gd.

const FighterScript := preload("res://scripts/fighter.gd")
const ProjectileScript := preload("res://scripts/projectile.gd")
const TouchButtonScript := preload("res://scripts/touch_button.gd")
const JoystickScript := preload("res://scripts/joystick.gd")

const ARENA_RADIUS := 13.5 # plataforma principal amplia tipo Battlefield en 3D
const BLAST_RADIUS := 22.0 # zonas de KO: salir despedido a % alto mata
const BLAST_Y_LOW := -13.0
const BLAST_Y_HIGH := 21.0

# Superficies jugables circulares: {center: Vector2(x,z), radius, top}.
# La arena principal es una isla redonda amplia: se lucha en 3D, no en línea.
# Jungle Japes en 3D: dos orillas amplias de hierba, plataforma central
# de madera sobre el río y dos plataformas altas sobre las orillas.
var platforms: Array = [
	{"center": Vector2(-7.2, 0), "radius": 6.2, "top": 0.0},
	{"center": Vector2(7.2, 0), "radius": 6.2, "top": 0.0},
	{"center": Vector2(0, 0), "radius": 3.4, "top": -0.9},
	{"center": Vector2(-7.2, -3.4), "radius": 2.4, "top": 3.1},
	{"center": Vector2(7.2, -3.4), "radius": 2.4, "top": 3.1},
]

var player: Node3D
var cpu: Node3D
var fighters: Array = []
var projectiles: Array = []
var sparks: Array = []
var clouds: Array = []
var river_strips: Array = []
var touch_buttons: Dictionary = {}
var touch_layer: CanvasLayer
var _stage_root: Node3D
var camera: Camera3D
var state := "menu" # menu, fight, over
var player_char := "banana"
var cpu_char := "faba"
# Roster y escenarios-casa: cada luchador defiende su sitio en el arcade.
const CHAR_ORDER := ["banana", "faba", "mexican", "sidra", "papita"]
const CHAR_NAMES := {"banana": "Superbanana", "faba": "Fabio la Faba",
		"mexican": "Mexican Bros", "sidra": "Sidra Man", "papita": "Super Papita"}
const STAGE_NAMES := {"banana": "Jungle Japes", "faba": "la cazuela de fabada",
		"mexican": "la taquería", "sidra": "el llagar de sidra",
		"papita": "la mansión"}
var current_stage := "banana"
var game_mode := "arcade" # arcade (niveles) o single (combate suelto)
var arcade_order: Array = []
var arcade_level := 0
var _ai_factor := 1.0 # dificultad IA, crece por nivel del arcade

# IA
var _ai_move := Vector3.ZERO
var _ai_jump := false
var _ai_attack := false
var _ai_special := false
var _ai_timer := 0.0
var _ai_shield_held := false
var _ai_shield_pressed := false
var _ai_attack_held := false
var _ai_grab := false
var _ai_special_up := false
var _ai_hold_attack := 0.0
var _ai_shield_time := 0.0

# Entrada táctil y detección de pulsaciones
var _touch := {"jump": false, "attack": false, "special": false, "shield": false}
var _joy_value := Vector2.ZERO
var joystick: Control
var _hud_panels: Array = []
var _test_mode := false
var _papita_test := false
var _test_time := 0.0
var _test_flags := {}
var _prev_jump := false
var _prev_attack := false
var _prev_special := false
var _prev_shield := false
var _gameplay_test := false
var _stage_test := false
var _test_cpu_shield := false
var items: Array = [] # bola Smash / manzana {node,kind,vel,health,landed}
var _item_timer := 6.0
var _item_kind_next := "smash_ball"
const ITEM_ROTATION := ["smash_ball", "bat", "crate", "star", "bomb", "bat",
		"crate", "star", "apple", "bomb", "crate", "heart"] # curación rara
var _item_index := 0
var _held_visuals := {} # fighter -> Node3D del objeto en la mano
var _respawn_platforms := {} # fighter -> plataforma flotante
# --- Smash 64: versus/cuenta atrás, peligros de escenario y jefe ---
var _versus_timer := 0.0
var _countdown_timer := 0.0
var _countdown_last := 4
var _versus_layer: CanvasLayer
var _versus_title: Label
var _versus_sub: Label
var _boss_level := false
var _stage_time := 0.0
var _ghost_node: Node3D
var _ghost_dir := 1.0
var _ghost_cd := {}
var _cannon_cd := {}
var _sombrero_node: Node3D
var _dynamic_platform: Dictionary = {}
var _wind_timer := 9.0
var _wind_active := 0.0
var _wind_dir := 1.0
var _barrel_timer := 5.0
var rolling_barrels: Array = []
var _smash64_test := false
var _balance_test := false
var _smash64_shot := false
var final_effects: Array = []
var hazards: Array = []

# HUD y menús
var _hud_player: Label
var _hud_cpu: Label
var _banner: Label
var _menu_layer: CanvasLayer
var _over_layer: CanvasLayer
var _over_title: Label
var _over_subtitle: Label
var _over_primary: Button
var _over_secondary: Button
var _over_action := "rematch"
var _level_label: Label
var _mode_btn: Button
var _menu_subtitle: Label
var _niveles_test := false
var _selector_shot := false
var _selector_time := 0.0
var _banner_timer := 0.0
var _screenshot_mode := false
var _drawing_shot := false
var _hud_layer: CanvasLayer
var cam_yaw := 0.0 # 0 = vista por defecto, tras la arena
var cam_pitch := 0.34
var cam_zoom := 1.0
var _cam_drag_id := -2 # -2 ninguno, -1 ratón, >=0 dedo
var _pinch: Dictionary = {}
var _pinch_dist := 0.0
var _screenshot_time := 0.0
# --- Paquete de impacto ---
var _shake := 0.0
var _zoom_pulse := 0.0
var _slowmo_timer := 0.0
var _time_factor := 1.0
var _trails: Array = []
var _impact_test := false
var _bench_mode := false
var _bench_time := 0.0
var _bench_frames := 0
var last_hitstop := 0.0
var hit_count := 0


func _ready() -> void:
	_build_audio()
	_build_environment()
	_build_stage("banana")
	_stage_no_shadows(_stage_root)
	_build_camera()
	_build_hud()
	_build_touch_controls()
	_build_menus()
	# Luchadores de muestra tras el menú, en pose.
	_create_fighters("banana", "faba")
	_hud_layer.visible = false
	state = "menu"
	if "--smash-screenshot" in OS.get_cmdline_user_args():
		_screenshot_mode = true
		start_match("papita")
	if "--smash-papita-drawing-shot" in OS.get_cmdline_user_args():
		_screenshot_mode = true
		_drawing_shot = true
		start_match("papita")
	if "--smash-test" in OS.get_cmdline_user_args():
		_test_mode = true
		start_match("banana")
	if "--smash-papita-test" in OS.get_cmdline_user_args():
		_test_mode = true
		_papita_test = true
		start_match("papita")
	if "--smash-impact-test" in OS.get_cmdline_user_args():
		_test_mode = true
		_impact_test = true
		start_match("banana")
	if "--smash-gameplay-test" in OS.get_cmdline_user_args():
		_test_mode = true
		_gameplay_test = true
		start_match("papita")
	if "--smash-bench" in OS.get_cmdline_user_args():
		_bench_mode = true
		start_match("papita")
	if "--smash-stage-test" in OS.get_cmdline_user_args():
		_test_mode = true
		_stage_test = true
		start_match("papita", "banana")
	if "--smash-niveles-test" in OS.get_cmdline_user_args():
		_test_mode = true
		_niveles_test = true
		start_arcade("mexican")
	if "--smash-niveles-shot" in OS.get_cmdline_user_args():
		_screenshot_mode = true
		start_match("mexican", "sidra")
	if "--smash-selector-shot" in OS.get_cmdline_user_args():
		_selector_shot = true
	if "--smash64-test" in OS.get_cmdline_user_args():
		_test_mode = true
		_smash64_test = true
		start_match("papita", "banana")
	if "--smash-balance-test" in OS.get_cmdline_user_args():
		_test_mode = true
		_balance_test = true
		start_match("papita", "banana")
	if "--smash64-shot" in OS.get_cmdline_user_args():
		_screenshot_mode = true
		_smash64_shot = true
		start_match("sidra", "papita")


# ------------------------------------------------------------ construcción --

var _mat_cache := {}
var _tex_mat_cache := {}

func _mat(color: Color) -> StandardMaterial3D:
	# Materiales compartidos por color: cientos de piezas, pocos materiales.
	if _mat_cache.has(color):
		return _mat_cache[color]
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.8
	_mat_cache[color] = m
	return m


func _add_box(parent: Node3D, size: Vector3, pos: Vector3, color: Color,
		rot := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.position = pos
	mi.rotation = rot
	mi.material_override = _mat(color)
	parent.add_child(mi)
	return mi


func _add_sphere(parent: Node3D, r: float, pos: Vector3, color: Color,
		scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = r
	mesh.height = r * 2.0
	mesh.radial_segments = 12
	mesh.rings = 8
	mi.mesh = mesh
	mi.position = pos
	mi.scale = scl
	mi.material_override = _mat(color)
	parent.add_child(mi)
	return mi


func _add_cyl(parent: Node3D, r_top: float, r_bottom: float, h: float,
		pos: Vector3, color: Color, rot := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = r_top
	mesh.bottom_radius = r_bottom
	mesh.height = h
	mesh.radial_segments = 14
	mi.mesh = mesh
	mi.position = pos
	mi.rotation = rot
	mi.material_override = _mat(color)
	parent.add_child(mi)
	return mi


func _noise_texture(base: Color, dark: Color, light: Color, freq := 0.06, seed_v := 7) -> ImageTexture:
	var img := Image.create(128, 128, false, Image.FORMAT_RGB8)
	var noise := FastNoiseLite.new()
	noise.seed = seed_v
	noise.frequency = freq
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX
	for y in 128:
		for x in 128:
			var n := noise.get_noise_2d(float(x), float(y)) * 0.5 + 0.5
			var grain := fmod(float(x * 37 + y * 91), 23.0) / 23.0 * 0.08
			var c := dark.lerp(light, n).lerp(base, 0.45)
			img.set_pixel(x, y, Color(clampf(c.r + grain, 0, 1), clampf(c.g + grain, 0, 1), clampf(c.b + grain, 0, 1)))
	return ImageTexture.create_from_image(img)


func _tex_mat(tex: Texture2D, uv_scale := 3.0, rough := 0.85) -> StandardMaterial3D:
	var key := str(tex.get_instance_id(), ":", uv_scale)
	if _tex_mat_cache.has(key):
		return _tex_mat_cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_texture = tex
	m.uv1_scale = Vector3(uv_scale, uv_scale, uv_scale)
	m.roughness = rough
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	_tex_mat_cache[key] = m
	return m


# ------------------------------------------------------------- sonido --
# Todo sintetizado por código con osciladores y ruido: sin archivos,
# sin música ni efectos de ninguna ROM. Melodía original sencilla.
var _sfx_players: Array = []
var _sfx_index := 0
var _sfx_streams := {}
var _music_player: AudioStreamPlayer
var _audio_unlocked := false
var _muted := false
var _mute_btn: Button
const SAMPLE_RATE := 22050

func _make_wav(samples: PackedByteArray) -> AudioStreamWAV:
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_8_BITS
	wav.mix_rate = SAMPLE_RATE
	wav.stereo = false
	wav.data = samples
	return wav


func _tone(freq_a: float, freq_b: float, dur: float, vol := 0.5,
		wave := "square", noise_mix := 0.0) -> AudioStreamWAV:
	var n := int(dur * SAMPLE_RATE)
	var data := PackedByteArray()
	data.resize(n)
	var phase := 0.0
	var rng := RandomNumberGenerator.new()
	rng.seed = 42
	for i in n:
		var t := float(i) / SAMPLE_RATE
		var f := lerpf(freq_a, freq_b, float(i) / maxf(1.0, float(n)))
		phase += TAU * f / SAMPLE_RATE
		var v := 0.0
		match wave:
			"square":
				v = 0.65 if sin(phase) >= 0.0 else -0.65
			"tri":
				v = asin(sin(phase)) * 0.9
			_:
				v = sin(phase)
		if noise_mix > 0.0:
			v = lerpf(v, rng.randf_range(-1.0, 1.0), noise_mix)
		var env := pow(1.0 - float(i) / float(n), 1.4)
		data[i] = int(clampf(128.0 + v * env * vol * 110.0, 1.0, 254.0))
	return _make_wav(data)


func _melody_wav() -> AudioStreamWAV:
	# Musiquita original en bucle: bajo + melodía pentatónica alegre.
	var bpm := 132.0
	var beat := 60.0 / bpm
	var bars := 4
	var total := int(beat * 4.0 * bars * SAMPLE_RATE)
	var data := PackedByteArray()
	data.resize(total)
	# Notas (Hz) originales, una por corchea; 0 = silencio.
	var lead := [523.0, 0.0, 587.0, 659.0, 784.0, 0.0, 659.0, 587.0,
			523.0, 0.0, 440.0, 523.0, 587.0, 0.0, 0.0, 0.0,
			659.0, 0.0, 784.0, 880.0, 784.0, 659.0, 587.0, 523.0,
			587.0, 659.0, 523.0, 0.0, 392.0, 0.0, 0.0, 0.0]
	var bass := [131.0, 196.0, 165.0, 196.0, 147.0, 220.0, 175.0, 220.0,
			131.0, 196.0, 165.0, 196.0, 98.0, 147.0, 131.0, 0.0]
	for i in total:
		var t := float(i) / SAMPLE_RATE
		var eighth := int(t / (beat * 0.5)) % lead.size()
		var quarter := int(t / beat) % bass.size()
		var v := 0.0
		if lead[eighth] > 0.0:
			var lt := fmod(t, beat * 0.5) / (beat * 0.5)
			v += (0.5 if sin(TAU * lead[eighth] * t) >= 0.0 else -0.5) \
					* pow(1.0 - lt, 0.7) * 0.34
		if bass[quarter] > 0.0:
			v += sin(TAU * bass[quarter] * t) * 0.4
		# Platillo suave en cada tiempo.
		var bt := fmod(t, beat) / beat
		if bt < 0.06:
			v += sin(TAU * 6200.0 * t) * (0.06 - bt) * 1.4
		data[i] = int(clampf(128.0 + v * 92.0, 1.0, 254.0))
	var wav := _make_wav(data)
	wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
	wav.loop_begin = 0
	wav.loop_end = total
	return wav


func _build_audio() -> void:
	_sfx_streams = {
		"punch": _tone(220.0, 70.0, 0.13, 0.65, "sine", 0.45),
		"swing": _tone(900.0, 300.0, 0.11, 0.22, "sine", 0.55),
		"jump": _tone(320.0, 760.0, 0.16, 0.32, "square"),
		"shield": _tone(1150.0, 900.0, 0.12, 0.3, "tri"),
		"shield_break": _tone(1400.0, 180.0, 0.45, 0.55, "square", 0.35),
		"ko": _tone(160.0, 38.0, 0.75, 0.85, "sine", 0.75),
		"explosion": _tone(120.0, 32.0, 0.65, 0.9, "sine", 0.85),
		"count": _tone(660.0, 660.0, 0.14, 0.4, "square"),
		"go": _tone(990.0, 1320.0, 0.32, 0.45, "square"),
		"item_spawn": _tone(880.0, 1560.0, 0.2, 0.3, "tri"),
		"item_pickup": _tone(740.0, 1180.0, 0.16, 0.36, "tri"),
		"throw": _tone(500.0, 980.0, 0.14, 0.28, "sine", 0.3),
		"crate": _tone(180.0, 60.0, 0.22, 0.6, "sine", 0.7),
		"final": _tone(392.0, 1568.0, 0.55, 0.5, "square"),
		"cannon": _tone(90.0, 420.0, 0.4, 0.7, "sine", 0.6),
		"ghost": _tone(880.0, 440.0, 0.4, 0.28, "sine"),
		"wind": _tone(300.0, 520.0, 0.8, 0.2, "sine", 0.8),
		"barrel": _tone(140.0, 80.0, 0.2, 0.55, "sine", 0.5),
		"grab": _tone(420.0, 260.0, 0.12, 0.35, "tri", 0.25),
	}
	for i in 8:
		var pl := AudioStreamPlayer.new()
		pl.volume_db = -7.0
		add_child(pl)
		_sfx_players.append(pl)
	_music_player = AudioStreamPlayer.new()
	_music_player.stream = _melody_wav()
	_music_player.volume_db = -17.0 # prudente, de fondo
	add_child(_music_player)


func play_sfx(name_sfx: String) -> void:
	if _muted or not _audio_unlocked or not _sfx_streams.has(name_sfx):
		return
	var pl: AudioStreamPlayer = _sfx_players[_sfx_index]
	_sfx_index = (_sfx_index + 1) % _sfx_players.size()
	pl.stream = _sfx_streams[name_sfx]
	pl.pitch_scale = randf_range(0.94, 1.07)
	pl.play()


func _unlock_audio() -> void:
	# El navegador exige un primer toque/clic antes de sonar.
	if _audio_unlocked:
		return
	_audio_unlocked = true
	if not _muted and _music_player != null and not _music_player.playing:
		_music_player.play()


func _toggle_mute() -> void:
	_muted = not _muted
	_mute_btn.text = "Sonido: OFF" if _muted else "Sonido: ON"
	if _muted:
		_music_player.stop()
	else:
		_unlock_audio()
		if not _music_player.playing:
			_music_player.play()


func _build_environment() -> void:
	var we := WorldEnvironment.new()
	var env := Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.16, 0.45, 0.92)
	sky_mat.sky_horizon_color = Color(0.72, 0.88, 1.0)
	sky_mat.sky_curve = 0.12
	sky_mat.ground_bottom_color = Color(0.45, 0.72, 0.88)
	sky_mat.ground_horizon_color = Color(0.85, 0.92, 0.98)
	sky_mat.sun_angle_max = 18.0
	sky_mat.sun_curve = 0.08
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.62, 0.72, 0.9)
	env.ambient_light_energy = 0.42
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 0.88
	env.tonemap_white = 1.15
	env.fog_enabled = false
	env.fog_light_color = Color(0.78, 0.89, 1.0)
	env.fog_density = 0.0022
	env.glow_enabled = false # glow fuera: caro en web iOS
	env.glow_intensity = 0.35
	env.glow_strength = 0.7
	env.glow_bloom = 0.08
	env.adjustment_enabled = false
	env.adjustment_saturation = 1.28
	env.adjustment_contrast = 1.06
	env.adjustment_brightness = 1.0
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52.0, -34.0, 0.0)
	sun.light_color = Color(1.0, 0.94, 0.82)
	sun.light_energy = 1.6
	sun.shadow_enabled = true
	sun.shadow_opacity = 0.55
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 42.0
	add_child(sun)
	var fill := DirectionalLight3D.new()
	fill.rotation_degrees = Vector3(-25.0, 130.0, 0.0)
	fill.light_color = Color(0.65, 0.8, 1.0)
	fill.light_energy = 0.35
	fill.shadow_enabled = false
	add_child(fill)


func _build_stage(stage_id: String) -> void:
	# Solo se carga el escenario del combate; el anterior se libera.
	if _stage_root != null and is_instance_valid(_stage_root):
		_stage_root.queue_free()
	clouds.clear()
	river_strips.clear()
	_stage_time = 0.0
	_ghost_node = null
	_sombrero_node = null
	_ghost_cd.clear()
	_cannon_cd.clear()
	_wind_timer = 9.0
	_wind_active = 0.0
	_barrel_timer = 5.0
	for rb in rolling_barrels:
		if is_instance_valid(rb.node):
			rb.node.queue_free()
	rolling_barrels.clear()
	if not _dynamic_platform.is_empty():
		platforms.erase(_dynamic_platform)
		_dynamic_platform = {}
	current_stage = stage_id
	var stage := Node3D.new()
	_stage_root = stage
	add_child(stage)
	if stage_id == "banana":
		_build_stage_jungle(stage)
		_build_cannon_barrels(stage)
	else:
		_build_stage_themed(stage, stage_id)
		if stage_id == "papita":
			_build_ghost(stage)
		elif stage_id == "mexican":
			_build_sombrero_platform(stage)
	_build_background_layers(stage, stage_id)
	_stage_no_shadows(stage)


func _build_background_layers(stage: Node3D, stage_id: String) -> void:
	# Paisaje amplio y colorido estilo N64: capas de siluetas baratas
	# con profundidad (lejos más claro, cerca más oscuro), sin assets.
	var palettes := {
		"banana": [Color(0.55, 0.8, 0.62), Color(0.3, 0.65, 0.42), Color(0.14, 0.48, 0.28)],
		"papita": [Color(0.42, 0.36, 0.62), Color(0.3, 0.24, 0.5), Color(0.18, 0.13, 0.36)],
		"faba": [Color(0.98, 0.85, 0.62), Color(0.92, 0.7, 0.45), Color(0.8, 0.52, 0.3)],
		"mexican": [Color(0.98, 0.72, 0.45), Color(0.92, 0.52, 0.3), Color(0.75, 0.36, 0.2)],
		"sidra": [Color(0.62, 0.82, 0.66), Color(0.42, 0.68, 0.48), Color(0.24, 0.52, 0.34)],
	}
	var pal: Array = palettes.get(stage_id, palettes["banana"])
	for layer in 3:
		var z := -24.0 + float(layer) * 5.0
		var base_y := -2.5 + float(layer) * 0.7
		for i in 7:
			var x := -30.0 + float(i) * 10.0 + float(layer) * 3.0
			var h := 6.0 + float((i * 37 + layer * 13) % 5) * 1.5
			var hill := MeshInstance3D.new()
			var cm := CylinderMesh.new()
			cm.top_radius = 0.2
			cm.bottom_radius = 6.5 - float(layer) * 0.8
			cm.height = h
			cm.radial_segments = 7
			hill.mesh = cm
			hill.position = Vector3(x, base_y + h * 0.32, z)
			hill.material_override = _mat(pal[layer])
			stage.add_child(hill)
	# Sol/luna grande y nubes planas de fondo.
	var orb := _add_sphere(stage, 2.6, Vector3(-17.0, 12.5, -27.0),
			Color(0.95, 0.92, 0.75) if stage_id == "papita" else Color(1.0, 0.86, 0.4))
	var om := StandardMaterial3D.new()
	om.albedo_color = orb.material_override.albedo_color if orb.material_override is StandardMaterial3D else Color(1, 0.86, 0.4)
	om.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	orb.material_override = om


func _build_cannon_barrels(stage: Node3D) -> void:
	# Barriles cañón laterales estilo DK: si caes cerca te disparan
	# de vuelta a la orilla (ver _update_stage_hazards).
	for side in [-1.0, 1.0]:
		var node := Node3D.new()
		node.position = Vector3(side * 15.6, -3.4, 0)
		node.rotation.z = side * 0.7
		stage.add_child(node)
		_add_cyl(node, 0.95, 0.95, 1.9, Vector3.ZERO, Color(0.62, 0.42, 0.24))
		_add_cyl(node, 0.78, 0.78, 0.25, Vector3(0, 0.95, 0), Color(0.2, 0.14, 0.1))
		for dy in [-0.55, 0.55]:
			var band := MeshInstance3D.new()
			var tm := TorusMesh.new()
			tm.inner_radius = 0.92
			tm.outer_radius = 1.04
			tm.rings = 18
			tm.ring_segments = 6
			band.mesh = tm
			band.position = Vector3(0, dy, 0)
			band.material_override = _mat(Color(0.85, 0.2, 0.16))
			node.add_child(band)
		var lbl := Label3D.new()
		lbl.text = "CAÑÓN"
		lbl.font_size = 64
		lbl.pixel_size = 0.008
		lbl.position = Vector3(side * 15.6, -1.7, 0)
		lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lbl.modulate = Color(1.0, 0.9, 0.4)
		lbl.outline_size = 12
		stage.add_child(lbl)


func _build_ghost(stage: Node3D) -> void:
	# Fantasma de la mansión que cruza empujando suave (original).
	_ghost_node = Node3D.new()
	_ghost_node.position = Vector3(-14.0, 2.3, -0.6)
	stage.add_child(_ghost_node)
	var gm := StandardMaterial3D.new()
	gm.albedo_color = Color(0.92, 0.96, 1.0, 0.82)
	gm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	gm.emission_enabled = true
	gm.emission = Color(0.6, 0.75, 1.0)
	gm.emission_energy_multiplier = 0.7
	var head := _add_sphere(_ghost_node, 0.85, Vector3.ZERO, Color(0.92, 0.96, 1.0),
			Vector3(1, 1.12, 0.9))
	head.material_override = gm
	var tail := _add_cyl(_ghost_node, 0.8, 0.18, 1.2, Vector3(0, -1.15, 0),
			Color(0.92, 0.96, 1.0))
	tail.material_override = gm
	for ex in [-0.3, 0.3]:
		_add_sphere(_ghost_node, 0.13, Vector3(ex, 0.18, 0.72), Color(0.08, 0.1, 0.25))
	_add_sphere(_ghost_node, 0.16, Vector3(0, -0.28, 0.74), Color(0.08, 0.1, 0.25),
			Vector3(0.8, 1.2, 0.5))


func _build_sombrero_platform(stage: Node3D) -> void:
	# Plataforma sombrero que sube y baja sobre la taquería.
	_sombrero_node = Node3D.new()
	_sombrero_node.position = Vector3(0, 5.0, 0)
	stage.add_child(_sombrero_node)
	_add_cyl(_sombrero_node, 2.5, 2.7, 0.3, Vector3.ZERO, Color(0.94, 0.78, 0.42))
	_add_cyl(_sombrero_node, 0.85, 1.3, 1.15, Vector3(0, 0.65, 0), Color(0.9, 0.7, 0.36))
	_add_cyl(_sombrero_node, 1.36, 1.42, 0.32, Vector3(0, 0.28, 0), Color(0.85, 0.18, 0.16))
	_dynamic_platform = {"center": Vector2(0, 0), "radius": 2.55, "top": 5.15}
	platforms.append(_dynamic_platform)


func _build_stage_jungle(stage: Node3D) -> void:
	var grass := Color(0.16, 0.58, 0.18)
	var grass_dark := Color(0.1, 0.46, 0.16)
	var dirt := Color(0.5, 0.34, 0.2)
	var rock := Color(0.45, 0.42, 0.48)
	var wood := Color(0.62, 0.42, 0.24)

	var grass_tex := _noise_texture(grass, Color(0.08, 0.38, 0.1), Color(0.38, 0.82, 0.24), 0.09, 11)
	var dirt_tex := _noise_texture(dirt, Color(0.3, 0.19, 0.1), Color(0.72, 0.52, 0.32), 0.07, 23)
	var rock_tex := _noise_texture(rock, Color(0.26, 0.25, 0.32), Color(0.66, 0.64, 0.7), 0.05, 37)
	var wood_tex := _noise_texture(wood, Color(0.4, 0.25, 0.12), Color(0.82, 0.6, 0.36), 0.045, 51)

	# Jungle Japes en 3D: dos orillas amplias de hierba con bloques verdes
	# y palmeras, río azul en el centro y plataforma de madera sobre él.
	for side in [-1.0, 1.0]:
		var bank_x: float = side * 7.2
		# Bloque de tierra de la orilla con laterales inclinados.
		var bank := MeshInstance3D.new()
		var bm2 := CylinderMesh.new()
		bm2.top_radius = 6.2
		bm2.bottom_radius = 4.6
		bm2.height = 3.4
		bm2.radial_segments = 20
		bank.mesh = bm2
		bank.position = Vector3(bank_x, -1.75, 0)
		bank.scale = Vector3(1.0, 1.0, 0.82)
		bank.material_override = _tex_mat(dirt_tex, 5.0)
		stage.add_child(bank)
		var bank_top := MeshInstance3D.new()
		var bt := CylinderMesh.new()
		bt.top_radius = 6.25
		bt.bottom_radius = 6.05
		bt.height = 0.42
		bt.radial_segments = 20
		bank_top.mesh = bt
		bank_top.position = Vector3(bank_x, -0.18, 0)
		bank_top.scale = Vector3(1.0, 1.0, 0.82)
		bank_top.material_override = _tex_mat(grass_tex, 5.0)
		stage.add_child(bank_top)
		# Borde claro de la orilla.
		var rim := MeshInstance3D.new()
		var rim_mesh := TorusMesh.new()
		rim_mesh.inner_radius = 5.95
		rim_mesh.outer_radius = 6.28
		rim_mesh.rings = 32
		rim_mesh.ring_segments = 6
		rim.mesh = rim_mesh
		rim.position = Vector3(bank_x, 0.03, 0)
		rim.scale = Vector3(1.0, 1.0, 0.82)
		rim.material_override = _mat(Color(0.97, 0.95, 0.8))
		stage.add_child(rim)
		# Bloques verdes decorativos tipo DK y barriles.
		for bp in [Vector3(bank_x - side * 4.4, 0.45, -3.6), Vector3(bank_x + side * 3.9, 0.45, -4.1),
				Vector3(bank_x + side * 4.6, 0.45, 3.2)]:
			var block := _add_box(stage, Vector3(1.15, 0.95, 1.15), bp, Color(0.18, 0.62, 0.22))
			block.material_override = _tex_mat(grass_tex, 1.2)
			_add_box(stage, Vector3(1.25, 0.16, 1.25), bp + Vector3(0, 0.55, 0), Color(0.35, 0.85, 0.3))
		for bp2 in [Vector3(bank_x - side * 3.4, 0.5, 3.9), Vector3(bank_x + side * 2.6, 0.5, -4.5)]:
			_build_barrel(stage, bp2)
		_build_palm(stage, Vector3(bank_x + side * 4.9, 0.0, -2.6), side)
		_build_palm(stage, Vector3(bank_x - side * 5.0, 0.0, 2.2), -side)
		_build_orange_tree(stage, Vector3(bank_x + side * 1.8, 0.0, -4.6))

	# Río azul animado entre las orillas, con espuma que corre.
	var river := _add_box(stage, Vector3(4.6, 0.18, 30.0), Vector3(0, -1.55, 0),
			Color(0.12, 0.5, 0.95))
	var river_mat := StandardMaterial3D.new()
	river_mat.albedo_color = Color(0.08, 0.42, 0.88, 0.94)
	river_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	river_mat.emission_enabled = true
	river_mat.emission = Color(0.1, 0.4, 0.9)
	river_mat.emission_energy_multiplier = 0.55
	river_mat.roughness = 0.25
	river.material_override = river_mat
	for i in 8:
		var strip := _add_box(stage, Vector3(randf_range(0.7, 1.6), 0.06, 0.32),
				Vector3(randf_range(-1.7, 1.7), -1.42, -13.0 + float(i) * 1.9),
				Color(0.85, 0.96, 1.0))
		strip.material_override = _mat(Color(0.85, 0.96, 1.0))
		river_strips.append(strip)

	# Plataforma central de madera sobre el río, amplia, con postes.
	for i in 7:
		var plank := _add_box(stage, Vector3(0.92, 0.22, 5.6),
				Vector3(-2.85 + float(i) * 0.95, -1.02, 0), wood)
		plank.material_override = _tex_mat(wood_tex, 1.6)
	for px in [-2.9, 2.9]:
		for pz in [-2.4, 2.4]:
			var post := MeshInstance3D.new()
			var pm := CylinderMesh.new()
			pm.top_radius = 0.16
			pm.bottom_radius = 0.2
			pm.height = 1.7
			pm.radial_segments = 10
			post.mesh = pm
			post.position = Vector3(px, -0.95, pz)
			post.material_override = _tex_mat(wood_tex, 1.0)
			stage.add_child(post)
	_build_barrel(stage, Vector3(-2.7, -0.4, -2.2))
	_build_barrel(stage, Vector3(2.7, -0.4, 2.2))

	# Plataformas altas de madera sobre cada orilla.
	for p in platforms.slice(3):
		var c: Vector2 = p.center
		for i in 5:
			var plank2 := _add_box(stage, Vector3(0.92, 0.2, 3.4),
					Vector3(c.x - 1.9 + float(i) * 0.95, p.top - 0.12, c.y), wood)
			plank2.material_override = _tex_mat(wood_tex, 1.6)
		for px2 in [-2.0, 2.0]:
			var post2 := MeshInstance3D.new()
			var pm2 := CylinderMesh.new()
			pm2.top_radius = 0.14
			pm2.bottom_radius = 0.18
			pm2.height = 3.0
			pm2.radial_segments = 10
			post2.mesh = pm2
			post2.position = Vector3(c.x + px2, p.top - 1.65, c.y - 1.3)
			post2.material_override = _tex_mat(wood_tex, 1.0)
			stage.add_child(post2)

	# Hierba y flores en las orillas.
	var rng := RandomNumberGenerator.new()
	rng.seed = 12345
	for i in 44:
		var side2 := -1.0 if i % 2 == 0 else 1.0
		var a := rng.randf_range(0.0, TAU)
		var rr := sqrt(rng.randf()) * 5.5
		var blade := MeshInstance3D.new()
		var bm3 := CylinderMesh.new()
		bm3.top_radius = 0.008
		bm3.bottom_radius = 0.05
		bm3.height = rng.randf_range(0.22, 0.44)
		bm3.radial_segments = 5
		blade.mesh = bm3
		blade.position = Vector3(side2 * 7.2 + cos(a) * rr, 0.15, sin(a) * rr * 0.8)
		blade.rotation = Vector3(rng.randf_range(-0.25, 0.25), 0, rng.randf_range(-0.3, 0.3))
		blade.material_override = _mat(Color(0.2, 0.62, 0.2).lerp(Color(0.55, 0.9, 0.3), rng.randf()))
		stage.add_child(blade)
	for i in 14:
		var side3 := -1.0 if i % 2 == 0 else 1.0
		var a2 := rng.randf_range(0.0, TAU)
		var rr2 := sqrt(rng.randf()) * 5.2
		var flower_color: Color = [Color(1, 0.45, 0.55), Color(1, 0.85, 0.3),
				Color(0.95, 0.95, 1), Color(0.75, 0.5, 1)][i % 4]
		_add_sphere(stage, 0.1, Vector3(side3 * 7.2 + cos(a2) * rr2, 0.1, sin(a2) * rr2 * 0.8), flower_color)

	# Fondo en anillo: montañas, colinas con nieve, nubes y sol.
	for i in 10:
		var a4 := float(i) / 10.0 * TAU
		if sin(a4) > 0.55:
			continue # deja libre el frente, por donde mira la cámara
		var mountain := MeshInstance3D.new()
		var mm := CylinderMesh.new()
		mm.top_radius = 0.1
		mm.bottom_radius = randf_range(5.0, 8.0)
		mm.height = randf_range(7.0, 11.0)
		mm.radial_segments = 7
		mountain.mesh = mm
		mountain.position = Vector3(cos(a4) * 34.0, 0.0, sin(a4) * 34.0)
		mountain.material_override = _mat(Color(0.12, 0.42, 0.26))
		stage.add_child(mountain)
	for i in 7:
		var a5 := PI + float(i) / 6.0 * PI # arco trasero
		var hill := MeshInstance3D.new()
		var hm := CylinderMesh.new()
		hm.top_radius = 0.15
		hm.bottom_radius = 6.5
		hm.height = 7.5
		hm.radial_segments = 9
		hill.mesh = hm
		hill.position = Vector3(cos(a5) * 27.0, -0.5, sin(a5) * 27.0)
		hill.material_override = _mat(Color(0.16, 0.52, 0.34))
		stage.add_child(hill)
		_add_sphere(stage, 1.6, hill.position + Vector3(0, 3.4, 0),
				Color(0.16, 0.55, 0.24), Vector3(1.3, 0.7, 1))
	for i in 6:
		var cloud := Node3D.new()
		cloud.position = Vector3(randf_range(-26.0, 26.0), randf_range(8.0, 14.0),
				randf_range(-22.0, -12.0))
		stage.add_child(cloud)
		clouds.append(cloud)
		for j in 3:
			_add_sphere(cloud, randf_range(0.9, 1.7),
					Vector3(j * 1.25 - 1.8, randf_range(-0.2, 0.35), 0), Color(1, 1, 1),
					Vector3(1.25, 0.62, 0.8))
	var sun_ball := _add_sphere(stage, 2.1, Vector3(19.0, 12.5, -26), Color(1.0, 0.88, 0.4))
	var sun_mat := StandardMaterial3D.new()
	sun_mat.albedo_color = Color(1.0, 0.85, 0.35)
	sun_mat.emission_enabled = true
	sun_mat.emission = Color(1.0, 0.75, 0.25)
	sun_mat.emission_energy_multiplier = 2.2
	sun_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sun_ball.material_override = sun_mat
	for pos in [Vector3(-17.0, 5.5, -12), Vector3(16.5, 7.5, -14), Vector3(-12.0, 10.0, -17)]:
		var mini := MeshInstance3D.new()
		var mim := CylinderMesh.new()
		mim.top_radius = 2.0
		mim.bottom_radius = 1.7
		mim.height = 0.4
		mim.radial_segments = 20
		mini.mesh = mim
		mini.position = pos
		mini.material_override = _mat(grass)
		stage.add_child(mini)
		var mini_tip := MeshInstance3D.new()
		var mtm := CylinderMesh.new()
		mtm.top_radius = 1.3
		mtm.bottom_radius = 0.1
		mtm.height = 1.8
		mtm.radial_segments = 8
		mini_tip.mesh = mtm
		mini_tip.position = pos + Vector3(0, -1.05, 0)
		mini_tip.material_override = _mat(rock)
		stage.add_child(mini_tip)
		_build_orange_tree(stage, pos + Vector3(0.4, 0.2, -0.3))


	# Ambiente Smash: banderines de colores y público en gradas flotantes
	# traseras/laterales (barato: cajas y esferas, sin tocar el frente).
	var flag_colors := [Color(0.9, 0.2, 0.2), Color(1.0, 0.8, 0.2),
			Color(0.2, 0.55, 0.95), Color(0.3, 0.8, 0.35), Color(0.75, 0.4, 0.95)]
	for side in [-1.0, 1.0]:
		var pole_x: float = side * 11.6
		_add_box(stage, Vector3(0.16, 5.6, 0.16), Vector3(pole_x, 2.2, -7.5),
				Color(0.45, 0.3, 0.17))
		for i in 9:
			var t := float(i) / 8.0
			var fx := lerpf(pole_x, side * 2.0, t)
			var fy := 4.9 - sin(t * PI) * 0.85
			_add_box(stage, Vector3(0.62, 0.78, 0.05),
					Vector3(fx, fy, -7.5), flag_colors[i % flag_colors.size()],
					Vector3(0, 0, side * 0.18))
	for stand in [Vector3(-15.5, 1.2, -9.0), Vector3(15.5, 1.2, -9.0),
			Vector3(0, 2.0, -17.5)]:
		_add_box(stage, Vector3(7.5, 0.5, 2.6), stand, Color(0.35, 0.42, 0.72))
		_add_box(stage, Vector3(7.5, 0.5, 2.2), stand + Vector3(0, 0.85, -0.5),
				Color(0.28, 0.36, 0.66))
		var crowd_rng := RandomNumberGenerator.new()
		crowd_rng.seed = int(stand.x * 10.0 + 500.0)
		for row in 2:
			for i in 8:
				var cx: float = stand.x - 3.2 + float(i) * 0.88
				var cy: float = stand.y + 0.62 + float(row) * 0.85
				var cz: float = stand.z + 0.45 - float(row) * 0.5
				_add_sphere(stage, 0.27, Vector3(cx, cy, cz),
						flag_colors[crowd_rng.randi() % flag_colors.size()],
						Vector3(1, 1.15, 0.9))
				_add_sphere(stage, 0.17, Vector3(cx, cy + 0.42, cz),
						Color(0.96, 0.8, 0.62))


func _build_stage_themed(stage: Node3D, stage_id: String) -> void:
	# Escenarios-casa con la MISMA geometría jugable que Jungle Japes
	# (dos bases amplias, plataforma central y dos altas) cambiando
	# colores y decorado ligero con materiales compartidos.
	var themes := {
		"papita": {"top": Color(0.42, 0.3, 0.55), "side": Color(0.3, 0.2, 0.42),
				"center": Color(0.72, 0.12, 0.18), "plat": Color(0.5, 0.34, 0.2),
				"wall": Color(0.24, 0.16, 0.38)},
		"faba": {"top": Color(0.85, 0.62, 0.4), "side": Color(0.62, 0.4, 0.26),
				"center": Color(0.25, 0.25, 0.3), "plat": Color(0.55, 0.38, 0.24),
				"wall": Color(0.92, 0.85, 0.72)},
		"mexican": {"top": Color(0.94, 0.76, 0.45), "side": Color(0.8, 0.58, 0.32),
				"center": Color(0.62, 0.42, 0.24), "plat": Color(0.7, 0.48, 0.28),
				"wall": Color(0.55, 0.8, 0.95)},
		"sidra": {"top": Color(0.55, 0.4, 0.26), "side": Color(0.42, 0.3, 0.19),
				"center": Color(0.48, 0.34, 0.2), "plat": Color(0.6, 0.44, 0.28),
				"wall": Color(0.62, 0.6, 0.58)},
	}
	var th: Dictionary = themes[stage_id]
	# Fondo: pared/panel trasero grande y suelo lejano.
	_add_box(stage, Vector3(38, 17, 0.6), Vector3(0, 4.5, -9.5), th.wall)
	_add_box(stage, Vector3(44, 0.4, 26), Vector3(0, -3.6, -2), th.side)
	for side in [-1.0, 1.0]:
		var bank_x: float = side * 7.2
		var bank := _add_cyl(stage, 6.2, 4.8, 3.4, Vector3(bank_x, -1.75, 0), th.side)
		bank.scale = Vector3(1, 1, 0.82)
		var top := _add_cyl(stage, 6.25, 6.05, 0.42, Vector3(bank_x, -0.18, 0), th.top)
		top.scale = Vector3(1, 1, 0.82)
		var rim := MeshInstance3D.new()
		var rim_mesh := TorusMesh.new()
		rim_mesh.inner_radius = 5.95
		rim_mesh.outer_radius = 6.28
		rim_mesh.rings = 28
		rim_mesh.ring_segments = 6
		rim.mesh = rim_mesh
		rim.position = Vector3(bank_x, 0.03, 0)
		rim.scale = Vector3(1, 1, 0.82)
		rim.material_override = _mat(Color(0.97, 0.95, 0.8))
		stage.add_child(rim)
	# Plataforma central.
	if stage_id == "faba":
		# La cazuela gigante: olla con fabada burbujeante.
		_add_cyl(stage, 3.5, 3.1, 1.5, Vector3(0, -1.65, 0), Color(0.22, 0.22, 0.28))
		_add_cyl(stage, 3.35, 3.35, 0.22, Vector3(0, -0.98, 0), Color(0.88, 0.5, 0.2))
		for sx in [-1.0, 1.0]:
			var handle := MeshInstance3D.new()
			var hm := TorusMesh.new()
			hm.inner_radius = 0.42
			hm.outer_radius = 0.58
			hm.rings = 16
			hm.ring_segments = 6
			handle.mesh = hm
			handle.position = Vector3(sx * 3.6, -1.3, 0)
			handle.rotation.y = PI / 2.0
			handle.material_override = _mat(Color(0.3, 0.3, 0.36))
			stage.add_child(handle)
		# Fabes y tropezones asomando en el caldo.
		for i in 10:
			var a := float(i) / 10.0 * TAU
			_add_sphere(stage, 0.3, Vector3(cos(a) * 2.4, -0.82, sin(a) * 1.9),
					Color(0.94, 0.87, 0.66) if i % 3 != 0 else Color(0.82, 0.24, 0.14),
					Vector3(1, 0.55, 0.85))
	else:
		for i in 7:
			_add_box(stage, Vector3(0.92, 0.22, 5.6),
					Vector3(-2.85 + float(i) * 0.95, -1.02, 0), th.center)
		for px in [-2.9, 2.9]:
			for pz in [-2.4, 2.4]:
				_add_cyl(stage, 0.16, 0.2, 1.7, Vector3(px, -0.95, pz), th.plat)
	# Plataformas altas.
	for p in platforms.slice(3):
		var c: Vector2 = p.center
		for i in 5:
			_add_box(stage, Vector3(0.92, 0.2, 3.4),
					Vector3(c.x - 1.9 + float(i) * 0.95, p.top - 0.12, c.y), th.plat)
		for px2 in [-2.0, 2.0]:
			_add_cyl(stage, 0.14, 0.18, 3.0,
					Vector3(c.x + px2, p.top - 1.65, c.y - 1.3), th.side)
	# Nubes baratas para todos menos la mansión (interior).
	if stage_id != "papita":
		for i in 5:
			var cloud := Node3D.new()
			cloud.position = Vector3(-20.0 + float(i) * 10.0, 10.5 + float(i % 2) * 2.0, -13.0)
			stage.add_child(cloud)
			clouds.append(cloud)
			for j in 3:
				_add_sphere(cloud, 1.2, Vector3(j * 1.3 - 1.3, 0, 0), Color(1, 1, 1),
						Vector3(1.25, 0.6, 0.8))
	match stage_id:
		"papita":
			_decor_mansion(stage)
		"faba":
			_decor_cocina(stage)
		"mexican":
			_decor_taqueria(stage)
		"sidra":
			_decor_llagar(stage)


func _decor_mansion(stage: Node3D) -> void:
	# Vestíbulo de la mansión: retratos, columnas, escalera y lámpara.
	var gold := Color(0.85, 0.65, 0.25)
	for i in 5:
		var x := -12.0 + float(i) * 6.0
		_add_box(stage, Vector3(2.4, 3.2, 0.18), Vector3(x, 6.4, -9.1), gold)
		_add_box(stage, Vector3(2.0, 2.8, 0.2), Vector3(x, 6.4, -9.05),
				[Color(0.35, 0.5, 0.8), Color(0.8, 0.4, 0.35), Color(0.4, 0.75, 0.45),
				Color(0.75, 0.6, 0.9), Color(0.9, 0.75, 0.35)][i])
		_add_sphere(stage, 0.42, Vector3(x, 6.9, -8.9), Color(0.95, 0.85, 0.7))
	for sx in [-13.5, -4.5, 4.5, 13.5]:
		_add_cyl(stage, 0.42, 0.5, 11.0, Vector3(sx, 2.2, -7.6), Color(0.88, 0.84, 0.78))
		_add_box(stage, Vector3(1.3, 0.5, 1.3), Vector3(sx, 7.9, -7.6), gold)
	# Escalera trasera a ambos lados.
	for side in [-1.0, 1.0]:
		for i in 6:
			_add_box(stage, Vector3(2.6, 0.32, 1.1),
					Vector3(side * (11.5 - float(i) * 0.55), 0.2 + float(i) * 0.55, -6.2),
					Color(0.5, 0.34, 0.2))
	# Lámpara de araña con velas.
	_add_cyl(stage, 0.06, 0.06, 3.0, Vector3(0, 11.0, -4.5), Color(0.2, 0.2, 0.24))
	var ring := MeshInstance3D.new()
	var rm := TorusMesh.new()
	rm.inner_radius = 1.5
	rm.outer_radius = 1.75
	rm.rings = 24
	rm.ring_segments = 6
	ring.mesh = rm
	ring.position = Vector3(0, 9.4, -4.5)
	ring.material_override = _mat(gold)
	stage.add_child(ring)
	for i in 8:
		var a := float(i) / 8.0 * TAU
		_add_sphere(stage, 0.17, Vector3(cos(a) * 1.62, 9.75, -4.5 + sin(a) * 1.62),
				Color(1.0, 0.85, 0.45))


func _decor_cocina(stage: Node3D) -> void:
	# Cocina: azulejos, sartenes colgando, chorizo y morcilla, vapor.
	for ix in 9:
		for iy in 3:
			if (ix + iy) % 2 == 0:
				_add_box(stage, Vector3(3.6, 1.7, 0.12),
						Vector3(-16.0 + float(ix) * 4.0, 3.2 + float(iy) * 1.8, -9.15),
						Color(0.55, 0.78, 0.85))
	for i in 4:
		var x := -10.5 + float(i) * 7.0
		_add_cyl(stage, 0.05, 0.05, 1.4, Vector3(x, 9.6, -8.6), Color(0.3, 0.3, 0.34))
		_add_cyl(stage, 0.85, 0.85, 0.14, Vector3(x, 8.7, -8.6),
				Color(0.25, 0.25, 0.3), Vector3(PI / 2.0, 0, 0))
	# Ristra de chorizos y morcillas a los lados.
	for side in [-1.0, 1.0]:
		for i in 5:
			_add_sphere(stage, 0.34, Vector3(side * 12.8, 6.8 - float(i) * 0.72, -6.5),
					Color(0.82, 0.24, 0.14) if i % 2 == 0 else Color(0.3, 0.16, 0.14),
					Vector3(0.85, 1.25, 0.85))
		_build_barrel(stage, Vector3(side * 11.8, 0.5, 3.6))
	# Vapor sobre la cazuela.
	for i in 6:
		_add_sphere(stage, 0.55, Vector3(-1.8 + float(i) * 0.72, 0.6 + float(i % 3) * 0.55, -1.6),
				Color(1, 1, 1), Vector3(1.2, 0.7, 0.9))


func _decor_taqueria(stage: Node3D) -> void:
	# Taquería/desierto: cactus, sombrero gigante, puesto y papel picado.
	var sun_ball := _add_sphere(stage, 2.0, Vector3(15.0, 11.0, -14.0), Color(1.0, 0.85, 0.35))
	var sun_mat := StandardMaterial3D.new()
	sun_mat.albedo_color = Color(1.0, 0.85, 0.35)
	sun_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sun_ball.material_override = sun_mat
	for pos in [Vector3(-12.5, 0, -4.5), Vector3(12.5, 0, -4.0),
			Vector3(-10.5, 0, 3.8), Vector3(11.0, 0, 4.2)]:
		_add_cyl(stage, 0.42, 0.5, 3.4, pos + Vector3(0, 1.7, 0), Color(0.22, 0.62, 0.3))
		_add_sphere(stage, 0.42, pos + Vector3(0, 3.4, 0), Color(0.22, 0.62, 0.3))
		_add_cyl(stage, 0.26, 0.3, 1.5, pos + Vector3(0.75, 2.2, 0), Color(0.28, 0.7, 0.34))
		_add_sphere(stage, 0.2, pos + Vector3(0, 3.85, 0), Color(0.95, 0.4, 0.55))
	# Sombrero gigante tras la plataforma central.
	_add_cyl(stage, 3.4, 3.7, 0.35, Vector3(0, 5.6, -7.8), Color(0.94, 0.78, 0.42))
	_add_cyl(stage, 1.1, 1.7, 1.7, Vector3(0, 6.6, -7.8), Color(0.9, 0.7, 0.36))
	_add_cyl(stage, 1.78, 1.85, 0.4, Vector3(0, 5.95, -7.8), Color(0.85, 0.18, 0.16))
	# Toldo del puesto con franjas.
	for i in 8:
		_add_box(stage, Vector3(1.7, 0.14, 3.2),
				Vector3(-6.0 + float(i) * 1.72, 7.6, -6.4),
				Color(0.88, 0.2, 0.18) if i % 2 == 0 else Color(0.97, 0.95, 0.9),
				Vector3(0.28, 0, 0))
	# Papel picado de colores.
	var flag_colors := [Color(0.92, 0.3, 0.55), Color(1.0, 0.8, 0.2),
			Color(0.2, 0.75, 0.9), Color(0.35, 0.85, 0.4), Color(0.95, 0.5, 0.15)]
	for i in 11:
		var t := float(i) / 10.0
		_add_box(stage, Vector3(0.85, 1.05, 0.05),
				Vector3(lerpf(-13.0, 13.0, t), 9.3 - sin(t * PI) * 1.1, -7.2),
				flag_colors[i % flag_colors.size()])


func _decor_llagar(stage: Node3D) -> void:
	# Llagar asturiano: barriles grandes, manzanos y botellas.
	for side in [-1.0, 1.0]:
		for i in 3:
			var bx: float = side * (10.5 + float(i) * 1.9)
			var barrel := _add_cyl(stage, 1.05, 1.05, 2.6, Vector3(bx, 1.3, -6.2),
					Color(0.55, 0.38, 0.22))
			barrel.scale = Vector3(1, 1, 1)
			for dy in [-0.8, 0.8]:
				var band := MeshInstance3D.new()
				var tm := TorusMesh.new()
				tm.inner_radius = 1.02
				tm.outer_radius = 1.14
				tm.rings = 20
				tm.ring_segments = 6
				band.mesh = tm
				band.position = Vector3(bx, 1.3 + dy, -6.2)
				band.material_override = _mat(Color(0.3, 0.3, 0.34))
				stage.add_child(band)
		_build_orange_tree(stage, Vector3(side * 12.2, 0, 3.4))
		_build_barrel(stage, Vector3(side * 11.4, 0.5, 4.4))
	# Fila de botellas de sidra al fondo.
	for i in 9:
		var x := -8.0 + float(i) * 2.0
		_add_cyl(stage, 0.34, 0.38, 1.7, Vector3(x, 4.6, -8.4), Color(0.13, 0.42, 0.22))
		_add_cyl(stage, 0.13, 0.3, 0.8, Vector3(x, 5.85, -8.4), Color(0.13, 0.42, 0.22))
		_add_box(stage, Vector3(0.5, 0.6, 0.06), Vector3(x, 4.55, -8.0),
				Color(0.96, 0.91, 0.76))
	_add_box(stage, Vector3(19, 0.35, 1.0), Vector3(0, 3.65, -8.4),
			Color(0.48, 0.34, 0.2))
	# Manzanas caídas en las bases.
	for i in 8:
		var side2 := -1.0 if i % 2 == 0 else 1.0
		_add_sphere(stage, 0.24, Vector3(side2 * (5.0 + float(i % 4) * 1.7), 0.22,
				3.4 - float(i % 3)), Color(0.85, 0.18, 0.15))


func _stage_no_shadows(stage: Node) -> void:
	# El decorado no proyecta sombra (solo los luchadores): la pasada de
	# sombras era el mayor coste en web. La sombra de contacto de cada
	# luchador mantiene el suelo legible.
	for child in stage.get_children():
		if child is MeshInstance3D:
			(child as MeshInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_stage_no_shadows(child)


func _build_barrel(parent: Node3D, base: Vector3) -> void:
	var barrel := MeshInstance3D.new()
	var bm := CylinderMesh.new()
	bm.top_radius = 0.42
	bm.bottom_radius = 0.42
	bm.height = 1.0
	bm.radial_segments = 14
	barrel.mesh = bm
	barrel.position = base
	barrel.material_override = _mat(Color(0.58, 0.38, 0.2))
	parent.add_child(barrel)
	for dy in [-0.32, 0.32]:
		var band := MeshInstance3D.new()
		var tm := TorusMesh.new()
		tm.inner_radius = 0.40
		tm.outer_radius = 0.46
		tm.rings = 20
		tm.ring_segments = 6
		band.mesh = tm
		band.position = base + Vector3(0, dy, 0)
		band.material_override = _mat(Color(0.3, 0.3, 0.34))
		parent.add_child(band)


func _build_palm(parent: Node3D, base: Vector3, lean: float) -> void:
	var pos := base
	for i in 5:
		var seg := MeshInstance3D.new()
		var sm := CylinderMesh.new()
		sm.top_radius = 0.17 - float(i) * 0.015
		sm.bottom_radius = 0.20 - float(i) * 0.015
		sm.height = 1.05
		sm.radial_segments = 9
		seg.mesh = sm
		pos += Vector3(lean * 0.22, 0.95, 0)
		seg.position = pos
		seg.rotation.z = lean * -0.22
		seg.material_override = _mat(Color(0.52, 0.38, 0.24))
		parent.add_child(seg)
	var top := pos + Vector3(lean * 0.25, 0.55, 0)
	for i in 5:
		var a := float(i) / 5.0 * TAU
		var leaf := _add_sphere(parent, 1.15, top + Vector3(cos(a) * 1.15, 0.28 - absf(sin(a)) * 0.2, sin(a) * 1.15),
				Color(0.16, 0.62, 0.24), Vector3(1.5, 0.22, 0.55))
		leaf.rotation.y = -a
		leaf.rotation.z = cos(a) * -0.45
	for i in 3:
		_add_sphere(parent, 0.22, top + Vector3(cos(float(i) * 2.1) * 0.35, -0.28, sin(float(i) * 2.1) * 0.35),
				Color(0.42, 0.3, 0.16))


func _build_orange_tree(parent: Node3D, base: Vector3) -> void:
	var trunk := MeshInstance3D.new()
	var tm := CylinderMesh.new()
	tm.top_radius = 0.14
	tm.bottom_radius = 0.22
	tm.height = 1.5
	trunk.mesh = tm
	trunk.position = base + Vector3(0, 0.75, 0)
	trunk.material_override = _mat(Color(0.45, 0.3, 0.17))
	parent.add_child(trunk)
	_add_sphere(parent, 1.05, base + Vector3(0, 2.05, 0), Color(0.22, 0.6, 0.26),
			Vector3(1, 0.92, 1))
	var rng := RandomNumberGenerator.new()
	rng.seed = int(base.x * 100.0)
	for i in 5:
		var a := rng.randf_range(0.0, TAU)
		var y := rng.randf_range(1.55, 2.6)
		_add_sphere(parent, 0.14, base + Vector3(cos(a) * 0.95, y, sin(a) * 0.7 + 0.35),
				Color(1.0, 0.55, 0.1))


func _build_camera() -> void:
	camera = Camera3D.new()
	camera.position = Vector3(0, 9.0, 24.0)
	camera.fov = 46.0
	add_child(camera)
	camera.look_at(Vector3(0, 1.2, 0), Vector3.UP)


func _create_fighters(p_player_char: String, p_cpu_char := "") -> void:
	for f in fighters:
		f.queue_free()
	fighters.clear()
	for p in projectiles:
		p.queue_free()
	projectiles.clear()
	for it in items:
		it.node.queue_free()
	items.clear()
	for hz in hazards:
		hz.node.queue_free()
	hazards.clear()
	final_effects.clear()
	_item_timer = 5.0
	_item_index = 0
	_item_kind_next = ITEM_ROTATION[0]
	for k in _held_visuals.keys():
		if is_instance_valid(_held_visuals[k]):
			_held_visuals[k].queue_free()
	_held_visuals.clear()
	for k2 in _respawn_platforms.keys():
		if is_instance_valid(_respawn_platforms[k2]):
			_respawn_platforms[k2].queue_free()
	_respawn_platforms.clear()

	player_char = p_player_char
	if p_cpu_char != "":
		cpu_char = p_cpu_char
	else:
		var others := CHAR_ORDER.duplicate()
		others.erase(p_player_char)
		cpu_char = others[randi() % others.size()]
	player = FighterScript.new()
	player.setup(player_char, platforms, self)
	add_child(player)
	player.reset_for_match(Vector3(-6.0, 0.0, 0), 1)
	cpu = FighterScript.new()
	cpu.setup(cpu_char, platforms, self)
	add_child(cpu)
	cpu.reset_for_match(Vector3(6.0, 0.0, 0), -1)
	fighters = [player, cpu]
	if _hud_panels.size() >= 2:
		((_hud_panels[0] as Panel).get_theme_stylebox("panel") as StyleBoxFlat).border_color = player.accent
		((_hud_panels[1] as Panel).get_theme_stylebox("panel") as StyleBoxFlat).border_color = cpu.accent
	_update_hud()


# --------------------------------------------------------------------- HUD --

func _label(text: String, size: int, color := Color.WHITE) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.65))
	l.add_theme_constant_override("shadow_offset_x", 2)
	l.add_theme_constant_override("shadow_offset_y", 2)
	l.add_theme_color_override("font_outline_color", Color(0.04, 0.06, 0.16, 0.9))
	l.add_theme_constant_override("outline_size", 8)
	return l


func _hud_panel(pos: Vector2, accent: Color) -> Panel:
	var panel := Panel.new()
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.05, 0.09, 0.22, 0.78)
	style.corner_radius_top_left = 20
	style.corner_radius_top_right = 20
	style.corner_radius_bottom_left = 20
	style.corner_radius_bottom_right = 20
	style.border_color = accent
	style.set_border_width_all(3)
	style.shadow_color = Color(0, 0, 0, 0.45)
	style.shadow_size = 6
	style.shadow_offset = Vector2(0, 3)
	panel.add_theme_stylebox_override("panel", style)
	panel.position = pos
	panel.size = Vector2(292, 104)
	_hud_panels.append(panel)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return panel


func _build_hud() -> void:
	var layer := CanvasLayer.new()
	_hud_layer = layer
	layer.layer = 2
	add_child(layer)
	layer.add_child(_hud_panel(Vector2.ZERO, Color(1.0, 0.82, 0.1)))
	layer.add_child(_hud_panel(Vector2.ZERO, Color(0.55, 0.85, 0.35)))
	_hud_player = _label("", 36)
	_hud_player.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_hud_player)
	_hud_cpu = _label("", 36)
	_hud_cpu.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_hud_cpu.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_hud_cpu)
	_banner = _label("", 88, Color(1.0, 0.9, 0.3))
	_banner.add_theme_color_override("font_outline_color", Color(0.35, 0.12, 0.0))
	_banner.add_theme_constant_override("outline_size", 14)
	_banner.set_anchors_preset(Control.PRESET_CENTER)
	_banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_banner.position = Vector2(-450, -280)
	_banner.size = Vector2(900, 130)
	_banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_banner)
	_mute_btn = _styled_button("Sonido: ON", 22)
	_mute_btn.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_mute_btn.position = Vector2(-172, 82)
	_mute_btn.size = Vector2(154, 52)
	_mute_btn.modulate = Color(1, 1, 1, 0.85)
	_mute_btn.pressed.connect(_toggle_mute)
	layer.add_child(_mute_btn)
	var cam_btn := _styled_button("Vista", 26)
	cam_btn.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	cam_btn.position = Vector2(-172, 18)
	cam_btn.size = Vector2(154, 58)
	cam_btn.modulate = Color(1, 1, 1, 0.85)
	cam_btn.pressed.connect(reset_camera)
	layer.add_child(cam_btn)
	_level_label = _label("", 26, Color(1.0, 0.9, 0.4))
	_level_label.position = Vector2(18, 126)
	_level_label.size = Vector2(760, 40)
	_level_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_level_label)
	var hint := _label("Arrastra: cámara · C: vista", 20, Color(1, 1, 1, 0.85))
	hint.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	hint.position = Vector2(-332, 140)
	hint.size = Vector2(314, 30)
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	hint.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(hint)
	get_viewport().size_changed.connect(_layout_hud)
	_layout_hud()


func _layout_hud() -> void:
	# HUD centrado abajo, proporcional a la pantalla real (iPhone/iPad/PC).
	if _hud_panels.size() < 2 or _hud_player == null:
		return
	var vp := get_viewport().get_visible_rect().size
	var pw := clampf(vp.x * 0.27, 240.0, 350.0)
	var ph := clampf(vp.y * 0.145, 72.0, 104.0)
	var bottom := clampf(vp.y * 0.02, 8.0, 16.0)
	var cx := vp.x * 0.5
	(_hud_panels[0] as Control).position = Vector2(cx - pw - 8.0, bottom)
	(_hud_panels[0] as Control).size = Vector2(pw, ph)
	(_hud_panels[1] as Control).position = Vector2(cx + 8.0, bottom)
	(_hud_panels[1] as Control).size = Vector2(pw, ph)
	var fs := int(clampf(ph * 0.32, 24.0, 32.0))
	_hud_player.add_theme_font_size_override("font_size", fs)
	_hud_cpu.add_theme_font_size_override("font_size", fs)
	_hud_player.position = Vector2(cx - pw + 8.0, bottom + 6.0)
	_hud_player.size = Vector2(pw - 24.0, ph - 10.0)
	_hud_cpu.position = Vector2(cx + 24.0, bottom + 6.0)
	_hud_cpu.size = Vector2(pw - 24.0, ph - 10.0)


var _hud_cache := ""

func _update_hud() -> void:
	if player == null or cpu == null:
		return
	var key := str(int(player.percent), "/", player.lives, "/", player.final_ready,
			"|", int(cpu.percent), "/", cpu.lives, "/", cpu.final_ready)
	if key == _hud_cache:
		return # sin cambios: no tocar textos ni temas cada frame
	_hud_cache = key
	_hud_player.text = "%s%s\n%d%%   %s" % [player.display_name,
			"  FINAL!" if player.final_ready else "", int(player.percent),
			"Vidas x%d" % maxi(player.lives, 0)]
	_hud_player.add_theme_color_override("font_color",
			Color.WHITE.lerp(Color(1, 0.25, 0.2), clampf(player.percent / 130.0, 0.0, 1.0)))
	_hud_cpu.text = "%s%s\n%d%%   %s" % [cpu.display_name,
			"  FINAL!" if cpu.final_ready else "", int(cpu.percent),
			"Vidas x%d" % maxi(cpu.lives, 0)]
	_hud_cpu.add_theme_color_override("font_color",
			Color.WHITE.lerp(Color(1, 0.25, 0.2), clampf(cpu.percent / 130.0, 0.0, 1.0)))


func _show_banner(text: String, seconds := 1.4) -> void:
	_banner.text = text
	_banner_timer = seconds


func _styled_button(text: String, font_size := 30) -> Button:
	var b := Button.new()
	b.text = text
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", font_size)
	var normal := StyleBoxFlat.new()
	normal.bg_color = Color(0.1, 0.16, 0.34, 0.92)
	normal.corner_radius_top_left = 16
	normal.corner_radius_top_right = 16
	normal.corner_radius_bottom_left = 16
	normal.corner_radius_bottom_right = 16
	normal.border_color = Color(1.0, 0.85, 0.25)
	normal.set_border_width_all(3)
	normal.content_margin_left = 22
	normal.content_margin_right = 22
	normal.content_margin_top = 12
	normal.content_margin_bottom = 12
	b.add_theme_stylebox_override("normal", normal)
	var hover := normal.duplicate() as StyleBoxFlat
	hover.bg_color = Color(0.18, 0.28, 0.55, 0.95)
	b.add_theme_stylebox_override("hover", hover)
	b.add_theme_stylebox_override("pressed", hover)
	return b


func _build_menus() -> void:
	_menu_layer = CanvasLayer.new()
	_menu_layer.layer = 4
	add_child(_menu_layer)
	var menu_panel := Panel.new()
	var mp_style := StyleBoxFlat.new()
	mp_style.bg_color = Color(0.04, 0.08, 0.2, 0.55)
	mp_style.corner_radius_top_left = 28
	mp_style.corner_radius_top_right = 28
	mp_style.corner_radius_bottom_left = 28
	mp_style.corner_radius_bottom_right = 28
	mp_style.border_color = Color(1.0, 0.85, 0.25, 0.8)
	mp_style.set_border_width_all(3)
	menu_panel.add_theme_stylebox_override("panel", mp_style)
	menu_panel.set_anchors_preset(Control.PRESET_CENTER)
	menu_panel.position = Vector2(-560, -330)
	menu_panel.size = Vector2(1120, 640)
	menu_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_menu_layer.add_child(menu_panel)
	var title := _label("SUPER PAPITA SMASH", 76, Color(1.0, 0.88, 0.25))
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.set_anchors_preset(Control.PRESET_CENTER_TOP)
	title.position = Vector2(-500, 36)
	title.size = Vector2(1000, 100)
	_menu_layer.add_child(title)
	_menu_subtitle = _label("", 32)
	_menu_subtitle.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_menu_subtitle.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_menu_subtitle.position = Vector2(-500, 132)
	_menu_subtitle.size = Vector2(1000, 50)
	_menu_layer.add_child(_menu_subtitle)
	# Modo: arcade por niveles (cada rival en su escenario) o suelto.
	_mode_btn = _styled_button("", 28)
	_mode_btn.set_anchors_preset(Control.PRESET_CENTER)
	_mode_btn.position = Vector2(-260, -28)
	_mode_btn.size = Vector2(520, 66)
	_mode_btn.pressed.connect(_toggle_mode)
	_menu_layer.add_child(_mode_btn)
	_update_mode_ui()
	# Selector con los cinco luchadores, tocable.
	for i in CHAR_ORDER.size():
		var cid: String = CHAR_ORDER[i]
		var btn := _styled_button(CHAR_NAMES[cid], 26)
		btn.set_anchors_preset(Control.PRESET_CENTER)
		btn.position = Vector2(-545.0 + float(i) * 222.0, 78)
		btn.size = Vector2(212, 92)
		btn.pressed.connect(func() -> void: _choose_fighter(cid))
		_menu_layer.add_child(btn)

	var help := _label("Joystick o WASD · Espacio salto · J golpe (mantén: smash) · K especial\n" +
			"L escudo (con dirección: esquiva; con golpe: agarre) · Bola Smash = Final Smash · 3 vidas", 23, Color(0.92, 0.96, 1.0))
	help.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	help.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	help.position = Vector2(-560, -108)
	help.size = Vector2(1120, 80)
	_menu_layer.add_child(help)

	_over_layer = CanvasLayer.new()
	_over_layer.layer = 4
	_over_layer.visible = false
	add_child(_over_layer)
	_over_title = _label("", 68, Color(1.0, 0.88, 0.25))
	_over_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_over_title.set_anchors_preset(Control.PRESET_CENTER)
	_over_title.position = Vector2(-550, -220)
	_over_title.size = Vector2(1100, 110)
	_over_layer.add_child(_over_title)
	_over_subtitle = _label("", 34)
	_over_subtitle.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_over_subtitle.set_anchors_preset(Control.PRESET_CENTER)
	_over_subtitle.position = Vector2(-550, -105)
	_over_subtitle.size = Vector2(1100, 60)
	_over_layer.add_child(_over_subtitle)
	_over_primary = _styled_button("Revancha", 36)
	_over_primary.set_anchors_preset(Control.PRESET_CENTER)
	_over_primary.position = Vector2(-430, 30)
	_over_primary.size = Vector2(400, 84)
	_over_primary.pressed.connect(_on_over_primary)
	_over_layer.add_child(_over_primary)
	_over_secondary = _styled_button("Cambiar luchador", 36)
	_over_secondary.set_anchors_preset(Control.PRESET_CENTER)
	_over_secondary.position = Vector2(30, 30)
	_over_secondary.size = Vector2(400, 84)
	_over_secondary.pressed.connect(_back_to_menu)
	_over_layer.add_child(_over_secondary)


func _build_versus() -> void:
	_versus_layer = CanvasLayer.new()
	_versus_layer.layer = 5
	_versus_layer.visible = false
	add_child(_versus_layer)
	var panel := Panel.new()
	var st := StyleBoxFlat.new()
	st.bg_color = Color(0.03, 0.05, 0.16, 0.88)
	panel.add_theme_stylebox_override("panel", st)
	panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_versus_layer.add_child(panel)
	_versus_title = _label("", 64, Color(1.0, 0.88, 0.25))
	_versus_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_versus_title.set_anchors_preset(Control.PRESET_CENTER)
	_versus_title.position = Vector2(-560, -190)
	_versus_title.size = Vector2(1120, 170)
	_versus_layer.add_child(_versus_title)
	_versus_sub = _label("", 38)
	_versus_sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_versus_sub.set_anchors_preset(Control.PRESET_CENTER)
	_versus_sub.position = Vector2(-560, 30)
	_versus_sub.size = Vector2(1120, 70)
	_versus_layer.add_child(_versus_sub)


func _begin_versus_countdown(title: String, sub: String) -> void:
	# Versus + 3-2-1 ¡A LUCHAR! estilo Smash 64. En tests/capturas se
	# salta para no bloquear la verificación.
	if _test_mode or _screenshot_mode or _bench_mode:
		_versus_timer = 0.0
		_countdown_timer = 0.0
		if _versus_layer != null:
			_versus_layer.visible = false
		_show_banner("¡A LUCHAR!", 1.0)
		return
	if _versus_layer == null:
		_build_versus()
	_versus_title.text = title
	_versus_sub.text = sub
	_versus_layer.visible = true
	_versus_timer = 1.35
	_countdown_timer = 0.0
	_countdown_last = 4


func _build_touch_controls() -> void:
	# Solo en pantallas táctiles (en escritorio, teclado/mando); la captura
	# de verificación los fuerza para poder revisarlos.
	touch_layer = CanvasLayer.new()
	touch_layer.layer = 3
	add_child(touch_layer)
	var show := DisplayServer.is_touchscreen_available() or OS.has_feature("web_android") \
			or OS.has_feature("web_ios") or "--smash-screenshot" in OS.get_cmdline_user_args() \
			or "--smash-niveles-shot" in OS.get_cmdline_user_args() \
			or "--smash64-shot" in OS.get_cmdline_user_args()
	touch_layer.visible = show
	joystick = JoystickScript.new()
	joystick.changed.connect(func(v: Vector2) -> void: _joy_value = v)
	touch_layer.add_child(joystick)
	# [clave, texto, color] — el icono se dibuja con formas, sin glifos.
	var defs := [
		["special", "ESPECIAL", Color(0.55, 0.2, 0.75, 0.55)],
		["attack", "GOLPE", Color(0.85, 0.3, 0.12, 0.55)],
		["jump", "SALTO", Color(0.1, 0.62, 0.3, 0.55)],
		["shield", "ESCUDO", Color(0.12, 0.38, 0.85, 0.55)],
	]
	for d in defs:
		var b: Control = TouchButtonScript.new()
		b.setup(d[0], d[1], d[2])
		b.pressed_changed.connect(func(key: String, pressed: bool) -> void: _touch[key] = pressed)
		touch_layer.add_child(b)
		touch_buttons[d[0]] = b
	get_viewport().size_changed.connect(_layout_touch_controls)
	_layout_touch_controls()


func _layout_touch_controls() -> void:
	# Tamaños como fracción del ALTO de la pantalla visible: en el iPhone
	# apaisado el joystick ocupa ~36% del alto y los botones 25-30%, así se
	# ven grandes de verdad con los pulgares, no como en el pantallazo PC.
	if joystick == null:
		return
	var vp := get_viewport().get_visible_rect().size
	var h := vp.y
	var margin := clampf(h * 0.035, 14.0, 34.0)
	var joy_d := clampf(h * 0.38, 170.0, 280.0)
	joystick.position = Vector2(margin, h - margin - joy_d)
	joystick.size = Vector2(joy_d, joy_d)
	joystick.queue_redraw()
	var jump_d := clampf(h * 0.27, 104.0, 196.0)
	var attack_d := clampf(h * 0.25, 98.0, 182.0)
	var special_d := clampf(h * 0.23, 90.0, 168.0)
	var shield_d := clampf(h * 0.23, 90.0, 168.0)
	var gap := clampf(h * 0.03, 12.0, 26.0)
	var jump_b: Control = touch_buttons["jump"]
	jump_b.size = Vector2(jump_d, jump_d)
	jump_b.position = Vector2(vp.x - margin - jump_d, h - margin - jump_d)
	var attack_b: Control = touch_buttons["attack"]
	attack_b.size = Vector2(attack_d, attack_d)
	attack_b.position = Vector2(vp.x - margin - jump_d - gap - attack_d,
			h - margin - attack_d)
	var special_b: Control = touch_buttons["special"]
	special_b.size = Vector2(special_d, special_d)
	special_b.position = Vector2(vp.x - margin - jump_d - gap - attack_d + (attack_d - special_d) * 0.5,
			h - margin - attack_d - gap - special_d)
	var shield_b: Control = touch_buttons["shield"]
	shield_b.size = Vector2(shield_d, shield_d)
	shield_b.position = Vector2(vp.x - margin - jump_d + (jump_d - shield_d) * 0.5,
			h - margin - jump_d - gap - shield_d)


func reset_camera() -> void:
	cam_yaw = 0.0
	cam_pitch = 0.18
	cam_zoom = 1.0


func _unhandled_input(event: InputEvent) -> void:
	if (event is InputEventKey and event.pressed) or event is InputEventMouseButton \
			or event is InputEventScreenTouch:
		_unlock_audio()
	# Órbita de cámara: solo llega aquí lo que no tocaron los botones
	# (ellos consumen su toque con accept_event), así no se pelean.
	if event is InputEventKey:
		var k := event as InputEventKey
		if k.pressed and not k.echo and k.keycode == KEY_C:
			reset_camera()
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			cam_zoom = clampf(cam_zoom * 0.92, 0.55, 1.6)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			cam_zoom = clampf(cam_zoom * 1.09, 0.55, 1.6)
		elif mb.button_index == MOUSE_BUTTON_LEFT:
			_cam_drag_id = -1 if mb.pressed else -2
	elif event is InputEventMouseMotion and _cam_drag_id == -1:
		var mm := event as InputEventMouseMotion
		cam_yaw = clampf(cam_yaw - mm.relative.x * 0.002, -0.35, 0.35)
		cam_pitch = clampf(cam_pitch + mm.relative.y * 0.004, -0.12, 0.75)
	elif event is InputEventScreenTouch:
		var t := event as InputEventScreenTouch
		if t.pressed:
			_pinch[t.index] = t.position
			if _pinch.size() == 1:
				_cam_drag_id = t.index
			elif _pinch.size() == 2:
				_cam_drag_id = -2
				var pts: Array = _pinch.values()
				_pinch_dist = (pts[0] as Vector2).distance_to(pts[1])
		else:
			_pinch.erase(t.index)
			if _cam_drag_id == t.index:
				_cam_drag_id = -2
	elif event is InputEventScreenDrag:
		var d := event as InputEventScreenDrag
		if _pinch.has(d.index):
			_pinch[d.index] = d.position
		if _pinch.size() == 2:
			var pts2: Array = _pinch.values()
			var dist: float = (pts2[0] as Vector2).distance_to(pts2[1])
			if _pinch_dist > 10.0 and dist > 10.0:
				cam_zoom = clampf(cam_zoom * _pinch_dist / dist, 0.55, 1.6)
			_pinch_dist = dist
		elif _cam_drag_id == d.index:
			cam_yaw = clampf(cam_yaw - d.relative.x * 0.0025, -0.35, 0.35)
			cam_pitch = clampf(cam_pitch + d.relative.y * 0.005, -0.12, 0.75)


func _toggle_mode() -> void:
	_unlock_audio()
	game_mode = "single" if game_mode == "arcade" else "arcade"
	_update_mode_ui()


func _update_mode_ui() -> void:
	if _mode_btn == null:
		return
	if game_mode == "arcade":
		_mode_btn.text = "Modo: ARCADE por niveles"
		_menu_subtitle.text = "Elige luchador: vence a los demás, cada uno en su sitio"
	else:
		_mode_btn.text = "Modo: combate suelto"
		_menu_subtitle.text = "Elige luchador: rival al azar en su escenario"


func _choose_fighter(cid: String) -> void:
	_unlock_audio()
	if game_mode == "arcade":
		start_arcade(cid)
	else:
		# Combate suelto: rival al azar, en el escenario-casa del rival.
		var others := CHAR_ORDER.duplicate()
		others.erase(cid)
		start_match(cid, others[randi() % others.size()])


func _back_to_menu() -> void:
	_over_layer.visible = false
	_menu_layer.visible = true
	_build_stage("banana")
	_create_fighters(player_char, "faba")
	_level_label.text = ""
	_hud_layer.visible = false
	state = "menu"


func start_match(p_player_char: String, p_cpu_char := "") -> void:
	# El combate se libra en el escenario-casa del rival.
	var rival := p_cpu_char
	if rival == "":
		var others := CHAR_ORDER.duplicate()
		others.erase(p_player_char)
		rival = others[randi() % others.size()]
	_menu_layer.visible = false
	_over_layer.visible = false
	_build_stage(rival)
	_create_fighters(p_player_char, rival)
	_ai_factor = 1.0
	_level_label.text = "%s en %s" % [CHAR_NAMES[rival], STAGE_NAMES[rival]]
	_hud_layer.visible = true
	state = "fight"
	_boss_level = false
	_begin_versus_countdown("%s\nVS\n%s" % [CHAR_NAMES[p_player_char],
			CHAR_NAMES[rival]], "en %s" % STAGE_NAMES[rival])


func start_arcade(p_player_char: String) -> void:
	player_char = p_player_char
	game_mode = "arcade"
	arcade_order = CHAR_ORDER.duplicate()
	arcade_order.erase(p_player_char)
	arcade_level = 0
	_boss_level = false
	_start_arcade_level()


func _start_arcade_level() -> void:
	_menu_layer.visible = false
	_over_layer.visible = false
	if _boss_level:
		# Jefe final: Super Papita Dorado gigante en la mansión, 5 vidas.
		_build_stage("papita")
		_create_fighters(player_char, "papita")
		cpu.set_golden_boss()
		cpu.lives = 5
		_ai_factor = 1.38
		_level_label.text = "JEFE FINAL: Super Papita Dorado en la mansión"
		_hud_layer.visible = true
		state = "fight"
		_update_hud()
		_begin_versus_countdown("%s\nVS\n¡SUPER PAPITA DORADO!" % CHAR_NAMES[player_char],
				"Jefe final en la mansión · 5 vidas")
		return
	var rival: String = arcade_order[arcade_level]
	_build_stage(rival)
	_create_fighters(player_char, rival)
	# Dificultad IA creciente por nivel.
	_ai_factor = 0.72 + float(arcade_level) * 0.22
	_level_label.text = "Nivel %d/%d: %s en %s" % [arcade_level + 1,
			arcade_order.size() + 1, CHAR_NAMES[rival], STAGE_NAMES[rival]]
	_hud_layer.visible = true
	state = "fight"
	_begin_versus_countdown("NIVEL %d\n%s VS %s" % [arcade_level + 1,
			CHAR_NAMES[player_char], CHAR_NAMES[rival]],
			"en %s" % STAGE_NAMES[rival])


func _on_over_primary() -> void:
	match _over_action:
		"next_level":
			arcade_level += 1
			_start_arcade_level()
		"boss_level":
			_boss_level = true
			_start_arcade_level()
		"retry_level":
			_start_arcade_level()
		"arcade_again":
			start_arcade(player_char)
		_:
			start_match(player_char, cpu_char)


# ------------------------------------------------------------------- juego --

func _physics_process(delta: float) -> void:
	if _banner_timer > 0.0:
		_banner_timer -= delta
		if _banner_timer <= 0.0:
			_banner.text = ""
	if state != "fight":
		_update_camera(delta)
		return

	# Cámara lenta breve en KO: solo luchadores/proyectiles; cámara,
	# partículas y HUD siguen a tiempo real.
	if _slowmo_timer > 0.0:
		_slowmo_timer -= delta
		_time_factor = lerpf(_time_factor, 0.3, minf(1.0, delta * 18.0))
	else:
		_time_factor = lerpf(_time_factor, 1.0, minf(1.0, delta * 6.0))
	var fdelta := delta * _time_factor
	# Versus y cuenta atrás 3-2-1: luchadores en pose, cámara viva.
	if _versus_timer > 0.0 or _countdown_timer > 0.0:
		if _versus_timer > 0.0:
			_versus_timer -= delta
			if _versus_timer <= 0.0:
				_versus_layer.visible = false
				_countdown_timer = 1.65
				_countdown_last = 4
		else:
			_countdown_timer -= delta
			var n := int(ceil(_countdown_timer / 0.55))
			if n != _countdown_last and n >= 1:
				_countdown_last = n
				_show_banner(str(n), 0.55)
				play_sfx("count")
			if _countdown_timer <= 0.0:
				_show_banner("¡A LUCHAR!", 0.9)
				play_sfx("go")
		_update_camera(delta)
		_update_hud()
		return
	var input := _read_player_input()
	# Objeto en mano: GOLPE usa/lanza el objeto en vez del puñetazo.
	if input.attack and player.held_item != "" and player.grabbing == null:
		_use_held_item(player, cpu)
		input.attack = false
		input.extra["attack_held"] = false
	player.step(fdelta, input.move, input.jump, input.attack, input.special, cpu,
			input.extra)
	if _test_mode:
		cpu.step(fdelta, Vector3.ZERO, false, false, false, player,
				{"shield_held": _test_cpu_shield, "shield_pressed": false,
				"attack_held": false, "grab_pressed": false,
				"special_up": false, "drop_through": false})
	else:
		_update_ai(fdelta)
		if _ai_attack and cpu.held_item != "" and cpu.grabbing == null:
			_use_held_item(cpu, player)
			_ai_attack = false
			_ai_attack_held = false
		cpu.step(fdelta, _ai_move, _ai_jump, _ai_attack, _ai_special, player,
				{"shield_held": _ai_shield_held, "shield_pressed": _ai_shield_pressed,
				"attack_held": _ai_attack_held, "grab_pressed": _ai_grab,
				"special_up": _ai_special_up, "drop_through": false})
	_separate_fighters()
	_update_items(fdelta)
	_update_stage_hazards(fdelta)
	_update_held_visuals()
	_update_respawn_platforms()
	_update_finals(fdelta)
	_ai_jump = false
	_ai_attack = false
	_ai_special = false
	_ai_shield_pressed = false
	_ai_grab = false
	_ai_special_up = false

	for p in projectiles.duplicate():
		if not p.step(fdelta):
			projectiles.erase(p)
			p.queue_free()
	for tr in _trails.duplicate():
		tr.life -= delta
		var k: float = clampf(tr.life / tr.max_life, 0.0, 1.0)
		tr.node.scale = Vector3.ONE * tr.size * k
		(tr.node.material_override as StandardMaterial3D).albedo_color.a = 0.4 * k
		if tr.life <= 0.0:
			_trails.erase(tr)
			tr.node.queue_free()
	for s in sparks.duplicate():
		s.life -= delta
		s.node.scale = Vector3.ONE * (1.0 + (0.28 - s.life) * 6.0)
		if s.life <= 0.0:
			sparks.erase(s)
			s.node.queue_free()

	_check_river(player)
	_check_river(cpu)
	_check_blast_zones(player)
	_check_blast_zones(cpu)
	for strip in river_strips:
		strip.position.z += delta * 3.2
		if strip.position.z > 13.0:
			strip.position.z -= 26.0
	_update_hud()
	_update_camera(delta)

	if _screenshot_mode:
		_screenshot_time += delta
		if _drawing_shot:
			# Captura frontal limpia para comparar el modelo con el dibujo.
			player.position = Vector3(0, 0, 1.8)
			player.velocity = Vector3.ZERO
			player.facing_dir = Vector3(0, 0, 1)
			player.percent = 0.0
			player.invuln = 0.0
			player.hitstun = 0.0
			cpu.position = player.position
			cpu.velocity = Vector3.ZERO
			cpu.respawn_timer = 9.0
			cpu.visible = false
			for child in player.get_children():
				if child is Label3D:
					child.visible = false
			_hud_layer.visible = false
			touch_layer.visible = false
			cam_yaw = 0.0
			cam_pitch = 0.08
			cam_zoom = 0.40
			if _screenshot_time > 0.9:
				_screenshot_mode = false
				await RenderingServer.frame_post_draw
				var img := get_viewport().get_texture().get_image()
				var out := OS.get_environment("SMASH_SHOT")
				if out == "":
					out = OS.get_environment("HOME") + "/workspace/smash-superpapita-dibujo.png"
				img.save_png(out)
				print("SMASH_SHOT_SAVED ", out, " ", img.get_size())
				get_tree().quit()
		elif _smash64_shot:
			# Pose Smash 64: Sidra Man con porra de pan en el llagar,
			# barril rodante, caja y estrella en el escenario.
			player.position = Vector3(-5.2, 0, 0)
			cpu.position = Vector3(3.4, 0, 0)
			player.velocity = Vector3.ZERO
			cpu.velocity = Vector3.ZERO
			player.facing_dir = Vector3.RIGHT
			cpu.facing_dir = Vector3.LEFT
			player.percent = 35.0
			cpu.percent = 68.0
			player.held_item = "bat"
			player.held_uses = 3
			_ai_timer = 99.0
			_ai_move = Vector3.ZERO
			if not _test_flags.has("shot64"):
				_test_flags["shot64"] = true
				_barrel_timer = 0.0
				_update_stage_hazards(0.016)
				if rolling_barrels.size() > 0:
					rolling_barrels[0].node.position = Vector3(-0.5, 0.62, 0)
					rolling_barrels[0].dir = 0.0
				_spawn_item("crate", Vector3(7.6, 0.7, 0))
				_spawn_item("star", Vector3(-8.6, 1.6, 0))
				_banner.text = ""
			_update_held_visuals()
			joystick.set_forced(Vector2(0.6, -0.4))
			_joy_value = Vector2.ZERO
			cam_yaw = 0.0
			cam_pitch = 0.18
			cam_zoom = 0.78
			if _screenshot_time > 1.1:
				_screenshot_mode = false
				await RenderingServer.frame_post_draw
				var img := get_viewport().get_texture().get_image()
				var out := OS.get_environment("SMASH_SHOT")
				if out == "":
					out = OS.get_environment("HOME") + "/workspace/smash64.png"
				img.save_png(out)
				print("SMASH_SHOT_SAVED ", out, " ", img.get_size())
				get_tree().quit()
		else:
			# Pose de gameplay Smash: Papita cargando smash con Final listo,
			# rival tras su burbuja de escudo, bola Smash flotando y los
			# cuatro botones grandes (ESCUDO incluido).
			player.position = Vector3(-4.6, 0, 0)
			cpu.position = Vector3(-2.3, 0, 0)
			player.velocity = Vector3.ZERO
			cpu.velocity = Vector3.ZERO
			player.facing_dir = Vector3(0.85, 0, 0.35).normalized()
			cpu.facing_dir = Vector3(-0.85, 0, 0.35).normalized()
			player.percent = 42.0
			cpu.percent = 96.0
			player.final_ready = true
			player._attack_kind = "punch"
			player._attack_anim = 0.20 # puñetazo extendido en la captura
			cpu.shielding = true
			cpu.shield_health = 72.0
			_ai_timer = 99.0
			_ai_move = Vector3.ZERO
			_ai_shield_held = true
			_ai_shield_time = 99.0
			_touch["attack"] = false
			if not _test_flags.has("shot_ball"):
				_test_flags["shot_ball"] = true
				_spawn_item("smash_ball")
				items[0].node.position = Vector3(0, 4.6, -3.5)
				_banner.text = ""
			else:
				items[0].node.position = Vector3(0, 4.6 + sin(_screenshot_time * 3.0) * 0.15, -3.5)
			joystick.set_forced(Vector2(0.72, -0.55))
			_joy_value = Vector2.ZERO
			(touch_buttons["shield"] as Control).set_forced(true)
			cam_yaw = 0.0
			cam_pitch = 0.18
			cam_zoom = 0.70
			if _screenshot_time > 1.1:
				_screenshot_mode = false
				await RenderingServer.frame_post_draw
				var img := get_viewport().get_texture().get_image()
				var out := OS.get_environment("SMASH_SHOT")
				if out == "":
					out = OS.get_environment("HOME") + "/workspace/smash-gameplay.png"
				img.save_png(out)
				print("SMASH_SHOT_SAVED ", out, " ", img.get_size())
				get_tree().quit()
	if _test_mode:
		if _balance_test:
			_run_balance_test(delta)
		elif _smash64_test:
			_run_smash64_test(delta)
		elif _niveles_test:
			_run_niveles_test(delta)
		elif _stage_test:
			_run_stage_test(delta)
		elif _gameplay_test:
			_run_gameplay_test(delta)
		elif _impact_test:
			_run_impact_test(delta)
		elif _papita_test:
			_run_papita_test(delta)
		else:
			_run_test(delta)


func _run_balance_test(delta: float) -> void:
	# A 150% un smash hace KO y a 200% un golpe normal también: nadie
	# se queda a 300% en una vida.
	_test_time += delta
	var t := _test_time
	_ai_timer = 99.0
	_ai_move = Vector3.ZERO
	_test_cpu_shield = false
	if t < 0.08 and not _test_flags.has("placed"):
		_test_flags["placed"] = true
		_test_flags["lives0"] = cpu.lives
		player.position = Vector3(-6.0, 0, 0)
		player.velocity = Vector3.ZERO
		cpu.position = Vector3(6.0, 0, 0)
		cpu.velocity = Vector3.ZERO
		cpu.percent = 150.0
		cpu.hitstun = 0.0
		cpu.invuln = 0.0
		cpu.shielding = false
		cpu.take_hit(14.0, Vector3.RIGHT, 2.15, player) # smash sin cargar del todo
		_test_flags["kb150"] = cpu.velocity.x
	elif t > 2.5 and not _test_flags.has("ko150"):
		_test_flags["ko150"] = cpu.lives == int(_test_flags["lives0"]) - 1
		_test_flags["lives1"] = cpu.lives
		if cpu.has_meta("respawn_at"):
			cpu.remove_meta("respawn_at")
		cpu.respawn_timer = 0.0
		cpu.respawn_platform_timer = 0.0
		cpu.dead = false
		cpu.visible = true
		cpu.position = Vector3(6.0, 0, 0)
		cpu.velocity = Vector3.ZERO
		cpu.percent = 200.0
		cpu.hitstun = 0.0
		cpu.invuln = 0.0
		cpu.shielding = false
		cpu.take_hit(6.0, Vector3.RIGHT, 1.0, player) # golpe normal
		_test_flags["kb200"] = cpu.velocity.x
	elif t > 5.5 and not _test_flags.has("done"):
		_test_flags["done"] = true
		_test_flags["ko200"] = cpu.lives == int(_test_flags["lives1"]) - 1
		print("SMASH_BALANCE_TEST kb150=", snappedf(_test_flags.get("kb150", 0.0), 0.1),
				" ko150=", _test_flags.get("ko150"),
				" kb200=", snappedf(_test_flags.get("kb200", 0.0), 0.1),
				" ko200=", _test_flags.get("ko200"),
				" cpu_lives=", cpu.lives, " lives1=", _test_flags.get("lives1"),
				" cpu_pos=", cpu.position, " state=", state)
		get_tree().quit()


func _run_stage_test(delta: float) -> void:
	# Puñetazo conecta, escudo en el borde no sale de la arena y el KO
	# solo llega con knockback fuerte (zonas de KO alejadas).
	_test_time += delta
	var t := _test_time
	if t < 0.08 and not _test_flags.has("punch_placed"):
		_test_flags["punch_placed"] = true
		_ai_timer = 99.0
		_ai_move = Vector3.ZERO
		player.position = Vector3(-8.0, 0, 0)
		player.facing_dir = Vector3.RIGHT
		player.velocity = Vector3.ZERO
		player.on_ground = true
		cpu.position = Vector3(-6.5, 0, 0)
		cpu.percent = 0.0
		cpu.velocity = Vector3.ZERO
		_touch["attack"] = true
	elif t < 0.3:
		_touch["attack"] = false
		cpu.position = Vector3(-6.5, 0, 0)
		cpu.velocity = Vector3.ZERO
		cpu.shielding = false
		_ai_shield_held = false
	elif t < 0.55 and not _test_flags.has("punch"):
		_test_flags["punch"] = cpu.percent > 0.0 and player._attack_kind == "punch"
		# Escudo en el borde: rival golpea fuerte y el defensor no sale.
		cpu.position = Vector3(12.7, 0, 0)
		cpu.velocity = Vector3.ZERO
		cpu.percent = 90.0
		cpu.shield_health = 100.0
		cpu.on_ground = true
		cpu.hitstun = 0.0
		cpu.invuln = 0.0
		_test_cpu_shield = true
		player.position = Vector3(10.9, 0, 0)
		player.facing_dir = Vector3.RIGHT
		player.velocity = Vector3.ZERO
		player.attack_cooldown = 0.0
		_test_flags["lives_before"] = cpu.lives
		_touch["attack"] = true
	elif t < 1.15:
		_touch["attack"] = false
		_ai_timer = 99.0
		_ai_move = Vector3.ZERO
	elif t < 1.35 and not _test_flags.has("shield_edge"):
		var radial := Vector2(cpu.position.x - 7.2, cpu.position.z).length()
		_test_flags["shield_edge"] = radial <= 6.2 and cpu.lives == int(_test_flags["lives_before"]) and cpu.percent == 90.0
		_test_cpu_shield = false
		# Sin escudo y con % alto, un smash cargado sí lo manda fuera.
		cpu.shielding = false
		cpu.position = Vector3(12.2, 0, 0)
		cpu.velocity = Vector3.ZERO
		cpu.percent = 170.0
		cpu.hitstun = 0.0
		cpu.invuln = 0.0
		player.position = Vector3(10.4, 0, 0)
		player.facing_dir = Vector3.RIGHT
		player.velocity = Vector3.ZERO
		player.attack_cooldown = 0.0
		_touch["attack"] = true
	elif t < 2.35:
		_ai_timer = 99.0
		_ai_move = Vector3.ZERO
		_ai_shield_held = false
		cpu.shielding = false
		if cpu.hitstun <= 0.0 and Vector2(cpu.position.x, cpu.position.z).length() < ARENA_RADIUS:
			cpu.position = Vector3(12.2, 0, 0)
			cpu.velocity = Vector3.ZERO
	elif t < 2.5:
		_touch["attack"] = false # suelta la patada smash cargada
	elif t > 6.5 and not _test_flags.has("done"):
		_test_flags["done"] = true
		_test_flags["ko"] = cpu.lives == int(_test_flags["lives_before"]) - 1
		print("SMASH_STAGE_TEST punch=", _test_flags.get("punch"),
				" shield_edge=", _test_flags.get("shield_edge"),
				" ko_strong=", _test_flags.get("ko"),
				" cpu_pos=", cpu.position, " cpu_lives=", cpu.lives)
		get_tree().quit()


func _run_gameplay_test(delta: float) -> void:
	# Mecánicas Smash: escudo bloquea, smash cargado, recuperación Up-B,
	# agarre/lanzamiento y bola Smash -> Final Smash. Simulado, determinista.
	_test_time += delta
	var t := _test_time
	if t < 0.08 and not _test_flags.has("shield_placed"):
		_test_flags["shield_placed"] = true
		player.position = Vector3(-1.2, 0, 0)
		player.facing_dir = Vector3.RIGHT
		player.velocity = Vector3.ZERO
		cpu.position = Vector3(0.3, 0, 0)
		cpu.percent = 0.0
		cpu.shield_health = 100.0
		_test_cpu_shield = true
		_touch["attack"] = true
	elif t < 0.45:
		_touch["attack"] = false
		cpu.position = Vector3(0.3, 0, 0)
		cpu.velocity = Vector3.ZERO
	elif t < 0.55 and not _test_flags.has("shield"):
		_test_flags["shield"] = cpu.percent == 0.0 and cpu.shield_health < 100.0
		_test_cpu_shield = false
		# Smash cargado: mantener GOLPE ~1 s y soltar.
		player.position = Vector3(-1.2, 0, 0)
		player.facing_dir = Vector3.RIGHT
		player.velocity = Vector3.ZERO
		player.attack_cooldown = 0.0
		cpu.position = Vector3(0.5, 0, 0)
		cpu.percent = 0.0
		cpu.velocity = Vector3.ZERO
		cpu.hitstun = 0.0
		_touch["attack"] = true
	elif t < 1.55:
		cpu.position = Vector3(0.5, 0, 0)
		cpu.velocity = Vector3.ZERO
	elif t < 1.65:
		_touch["attack"] = false # suelta: smash a carga casi completa
	elif t < 2.0 and not _test_flags.has("charge"):
		_test_flags["charge"] = cpu.percent > 16.0
		_test_flags["charge_percent"] = cpu.percent
		# Recuperación Up-B fuera de la arena, sin saltos.
		player.position = Vector3(ARENA_RADIUS + 2.5, 0.5, 0)
		player.velocity = Vector3(2, -6, 0)
		player.on_ground = false
		player.jumps_left = 0
		player.recovery_used = false
		player.hitstun = 0.0
		player.special_cooldown = 0.0
		_joy_value = Vector2(0, -1)
		_touch["special"] = true
	elif t < 2.2:
		_touch["special"] = false
		_joy_value = Vector2.ZERO
		if player.recovery_used and player.velocity.y > 6.0:
			_test_flags["recovery"] = true
	elif t < 2.45 and not _test_flags.has("grab_placed"):
		_test_flags["grab_placed"] = true
		player.position = Vector3(-1.0, 0, 0)
		player.velocity = Vector3.ZERO
		player.facing_dir = Vector3.RIGHT
		player.on_ground = true
		player.hitstun = 0.0
		cpu.position = Vector3(0.3, 0, 0)
		cpu.velocity = Vector3.ZERO
		cpu.percent = 30.0
		cpu.hitstun = 0.0
		cpu.invuln = 0.0
		_touch["shield"] = true
		_touch["attack"] = true # escudo+golpe = agarre
	elif t < 2.65:
		_touch["shield"] = false
		_touch["attack"] = false
		if player.grabbing == cpu:
			_test_flags["grab"] = true
	elif t < 2.8 and not _test_flags.has("throw"):
		_joy_value = Vector2(1, 0)
		_touch["attack"] = true # lanza en la dirección del joystick
	elif t < 3.1:
		_touch["attack"] = false
		_joy_value = Vector2.ZERO
		if cpu.percent > 30.0 and player.grabbing == null:
			_test_flags["throw"] = true
	elif t < 3.35 and not _test_flags.has("ball_placed"):
		_test_flags["ball_placed"] = true
		player.position = Vector3(-1.5, 0, 0)
		player.velocity = Vector3.ZERO
		player.facing_dir = Vector3.RIGHT
		player.attack_cooldown = 0.0
		player.final_ready = false
		cpu.position = Vector3(3.5, 0, 0)
		cpu.velocity = Vector3.ZERO
		cpu.percent = 20.0
		cpu.hitstun = 0.0
		_spawn_item("smash_ball")
		items[items.size() - 1].health = 5.0
		items[items.size() - 1].node.position = Vector3(0.1, 1.3, 0)
		_touch["attack"] = true
	elif t < 3.7:
		_touch["attack"] = false
		if items.size() > 0:
			items[0].node.position = Vector3(0.1, 1.3, 0)
		if player.final_ready:
			_test_flags["final_ready"] = true
	elif t < 3.9 and not _test_flags.has("final_used"):
		_test_flags["final_used"] = true
		player.special_cooldown = 0.0
		_touch["special"] = true
	elif t < 4.1:
		_touch["special"] = false
		if final_effects.size() > 0 or hazards.size() > 0:
			_test_flags["final_active"] = true
	elif t > 6.2 and not _test_flags.has("done"):
		_test_flags["done"] = true
		_test_flags["final_hit"] = cpu.percent > 20.0
		print("SMASH_GAMEPLAY_TEST shield=", _test_flags.get("shield"),
				" charge=", _test_flags.get("charge"),
				" charge_percent=", _test_flags.get("charge_percent"),
				" recovery=", _test_flags.get("recovery"),
				" grab=", _test_flags.get("grab"),
				" throw=", _test_flags.get("throw"),
				" final_ready=", _test_flags.get("final_ready"),
				" final_active=", _test_flags.get("final_active"),
				" final_hit=", _test_flags.get("final_hit"),
				" cpu_percent=", cpu.percent)
		get_tree().quit()



func _run_impact_test(delta: float) -> void:
	# Hitstop al conectar, magullado a % alto y cámara lenta en KO.
	_test_time += delta
	var t := _test_time
	if _slowmo_timer > 0.0 or _time_factor < 0.85:
		_test_flags["slowmo_seen"] = true
	if t < 0.1 and not _test_flags.has("placed"):
		_test_flags["placed"] = true
		player.position = Vector3(-1.0, 0, 0)
		player.facing_dir = Vector3.RIGHT
		player.invuln = 0.0
		cpu.position = Vector3(0.4, 0, 0)
		cpu.percent = 120.0 # magullado: estrellas visibles
		cpu.velocity = Vector3.ZERO
		_test_flags["hits_before"] = hit_count
		_touch["attack"] = true
	elif t < 0.2:
		_touch["attack"] = false
		cpu.position = player.position + Vector3(1.4, 0, 0)
		cpu.velocity = Vector3.ZERO
	elif t < 0.45 and not _test_flags.has("hitstop"):
		if hit_count > int(_test_flags.get("hits_before", 0)):
			_test_flags["hitstop"] = last_hitstop > 0.03
			_test_flags["shake"] = _shake > 0.0 or _zoom_pulse > 0.0
			_test_flags["stars"] = cpu._stars != null and cpu._stars.visible
	elif t < 0.7 and not _test_flags.has("ko_placed"):
		_test_flags["ko_placed"] = true
		cpu.percent = 160.0
		cpu.position = Vector3(BLAST_RADIUS + 1.0, 3.0, 0)
		cpu.velocity = Vector3(10, 2, 0)
		_test_flags["lives_before"] = cpu.lives
	elif t > 1.6 and not _test_flags.has("done"):
		_test_flags["done"] = true
		_test_flags["slowmo"] = bool(_test_flags.get("slowmo_seen", false))
		_test_flags["ko"] = cpu.lives == int(_test_flags.get("lives_before", 3)) - 1
		print("SMASH_IMPACT_TEST hitstop=", _test_flags.get("hitstop"),
				" last_hitstop=", last_hitstop,
				" shake_or_zoom=", _test_flags.get("shake"),
				" bruise_stars=", _test_flags.get("stars"),
				" ko=", _test_flags.get("ko"),
				" slowmo=", _test_flags.get("slowmo"),
				" time_factor=", _time_factor)
		get_tree().quit()


func _run_test(delta: float) -> void:
	# Bucle simulado de verificación: moverse en 3D, golpear, % y KO.
	_test_time += delta
	var t := _test_time
	if t < 0.8:
		# El jugador corre en diagonal (X y Z a la vez) vía joystick simulado.
		_joy_value = Vector2(0.8, -0.6)
		player.invuln = 5.0 # que la IA no desvíe la trayectoria del test
		if not _test_flags.has("start"):
			_test_flags["start"] = player.position
			cpu.position = Vector3(7.0, 0, -6.0)
	elif t < 0.9 and not _test_flags.has("moved"):
		_joy_value = Vector2.ZERO
		var st: Vector3 = _test_flags["start"]
		_test_flags["moved"] = absf(player.position.x - st.x) > 0.5 and absf(player.position.z) < 0.01
		# Coloca al rival delante y golpea.
		cpu.position = player.position + player.facing_dir * 1.4
		cpu.percent = 0.0
		player.invuln = 5.0 # que la IA no interrumpa el golpe del test
		player.hitstun = 0.0
		_touch["attack"] = true
	elif t < 1.0:
		# Mantén al rival delante hasta que el golpe conecte (test determinista).
		cpu.position = player.position + player.facing_dir * 1.4
		cpu.velocity = Vector3.ZERO
		cpu.shielding = false
		_ai_shield_held = false
		_ai_shield_time = 0.0
	elif t < 1.25:
		_touch["attack"] = false # toque corto: golpe normal al soltar
		cpu.position = player.position + player.facing_dir * 1.4
		cpu.velocity = Vector3.ZERO
		cpu.shielding = false
		_ai_shield_held = false
	elif t < 1.45 and not _test_flags.has("hit"):
		_test_flags["hit"] = cpu.percent > 0.0
		# KO: rival con mucho % golpeado hacia fuera y fuera de la arena.
		cpu.percent = 150.0
		cpu.position = Vector3(BLAST_RADIUS + 1.0, 2.0, 0)
		cpu.velocity = Vector3(12, 4, 0)
		_test_flags["lives_before"] = cpu.lives
	elif t > 3.2 and not _test_flags.has("done"):
		_test_flags["done"] = true
		_test_flags["ko"] = cpu.lives == int(_test_flags.get("lives_before", 3)) - 1
		_test_flags["respawned"] = cpu.visible and cpu.respawn_timer <= 0.0 and cpu.percent == 0.0
		print("SMASH_TEST_DEBUG state=", state, " stage=", current_stage, " lives=", cpu.lives, " dead=", cpu.dead, " respawn_t=", cpu.respawn_timer, " held=", player.held_item, " player=", player.position, " cpu=", cpu.position,
				" cpu_percent=", cpu.percent, " facing=", player.facing_dir)
		print("SMASH_TEST moved3d=", _test_flags.get("moved"), " hit_percent=", _test_flags.get("hit"),
				" ko_life_lost=", _test_flags.get("ko"), " respawned=", _test_flags.get("respawned"))
		get_tree().quit()


func _run_papita_test(delta: float) -> void:
	# Verificación de Super Papita: puñetazo y rodada-patata arrollando.
	_test_time += delta
	var t := _test_time
	if t < 0.1 and not _test_flags.has("placed"):
		_test_flags["placed"] = true
		player.position = Vector3(-2.0, 0, 0)
		player.facing_dir = Vector3.RIGHT
		player.invuln = 0.0
		cpu.position = Vector3(-0.2, 0, 0)
		cpu.percent = 0.0
		cpu.velocity = Vector3.ZERO
		_touch["attack"] = true
	elif t < 0.25:
		_touch["attack"] = false
	elif t < 0.6 and not _test_flags.has("punch"):
		_test_flags["punch"] = cpu.percent > 0.0
		# Rodada: rival a unos metros, Papita rueda y lo arrolla.
		player.position = Vector3(-10.5, 0, 0)
		player.velocity = Vector3.ZERO
		player.facing_dir = Vector3.RIGHT
		player.special_cooldown = 0.0
		cpu.position = Vector3(-5.5, 0, 0)
		cpu.velocity = Vector3.ZERO
		cpu.percent = 0.0
		cpu.invuln = 0.0
		cpu.hitstun = 0.0
		_test_flags["roll_start_x"] = player.position.x
		_ai_timer = 99.0
		_ai_move = Vector3.ZERO
		_ai_shield_held = false
		_touch["special"] = true
	elif t < 0.75:
		_touch["special"] = false
	elif t < 2.2:
		_ai_shield_held = false # que la IA no bloquee/esquive la rodada del test
		_ai_shield_time = 0.0
		_ai_timer = 99.0
		_ai_move = Vector3.ZERO
		cpu.shielding = false
		if player.position.x < -7.0:
			cpu.position = Vector3(-5.5, 0, 0)
			cpu.velocity = Vector3.ZERO
	elif t > 2.2 and not _test_flags.has("done"):
		_test_flags["done"] = true
		_test_flags["rolled"] = player.position.x > float(_test_flags.get("roll_start_x", -4.0)) + 3.0
		_test_flags["roll_hit"] = cpu.percent > 0.0
		print("SMASH_PAPITA_TEST punch=", _test_flags.get("punch"),
				" rolled=", _test_flags.get("rolled"),
				" roll_hit=", _test_flags.get("roll_hit"),
				" player_char=", player.char_id, " cpu_char=", cpu.char_id)
		get_tree().quit()


func _camera_basis() -> Dictionary:
	# Ejes horizontales de la cámara: el joystick mueve relativo a la vista.
	var fwd := Vector3(-sin(cam_yaw), 0, -cos(cam_yaw))
	var right := Vector3(cos(cam_yaw), 0, -sin(cam_yaw))
	return {"fwd": fwd, "right": right}


func _read_player_input() -> Dictionary:
	var screen := _joy_value # joystick 360 (x derecha, y abajo)
	var kx := 0.0
	var ky := 0.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		kx -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		kx += 1.0
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
		ky -= 1.0
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
		ky += 1.0
	if kx != 0.0 or ky != 0.0:
		screen = Vector2(kx, ky).normalized()
	var stick := Vector2(Input.get_joy_axis(0, JOY_AXIS_LEFT_X),
			Input.get_joy_axis(0, JOY_AXIS_LEFT_Y))
	if stick.length() > 0.25:
		screen = stick.limit_length(1.0)
	# 2.5D: eje horizontal del joystick mueve; el vertical baja de
	# plataforma / recuperación / esquiva según contexto.
	var move := Vector3(clampf(screen.x, -1.0, 1.0), 0, 0)
	var jump_now: bool = Input.is_key_pressed(KEY_SPACE) or _touch.jump \
			or Input.is_joy_button_pressed(0, JOY_BUTTON_A)
	var attack_now: bool = Input.is_key_pressed(KEY_J) or Input.is_key_pressed(KEY_Z) \
			or _touch.attack or Input.is_joy_button_pressed(0, JOY_BUTTON_X)
	var special_now: bool = Input.is_key_pressed(KEY_K) or Input.is_key_pressed(KEY_X) \
			or _touch.special or Input.is_joy_button_pressed(0, JOY_BUTTON_B)
	var shield_now: bool = Input.is_key_pressed(KEY_L) or Input.is_key_pressed(KEY_SHIFT) \
			or _touch.shield or Input.is_joy_button_pressed(0, JOY_BUTTON_LEFT_SHOULDER) \
			or Input.is_joy_button_pressed(0, JOY_BUTTON_RIGHT_SHOULDER)
	var grab_now: bool = Input.is_key_pressed(KEY_U) \
			or Input.is_joy_button_pressed(0, JOY_BUTTON_Y) \
			or (shield_now and attack_now and not _prev_attack)
	var attack_pressed := attack_now and not _prev_attack
	var result := {
		"move": move,
		"jump": jump_now and not _prev_jump,
		"attack": attack_pressed and not grab_now,
		"special": special_now and not _prev_special,
		"extra": {
			"shield_held": shield_now,
			"shield_pressed": shield_now and not _prev_shield,
			"attack_held": attack_now and not shield_now,
			"grab_pressed": grab_now,
			"special_up": screen.y < -0.42,
			"drop_through": screen.y > 0.62,
			"jump_held": jump_now,
			"fast_fall": screen.y > 0.55,
		},
	}
	_prev_jump = jump_now
	_prev_attack = attack_now
	_prev_special = special_now
	_prev_shield = shield_now
	return result

func _update_ai(delta: float) -> void:
	# Temporizadores de mantener botones (carga smash / escudo).
	if _ai_hold_attack > 0.0:
		_ai_hold_attack -= delta
		_ai_attack_held = _ai_hold_attack > 0.0
	else:
		_ai_attack_held = false
	if _ai_shield_time > 0.0:
		_ai_shield_time -= delta
		_ai_shield_held = _ai_shield_time > 0.0
	else:
		_ai_shield_held = false
	_ai_timer -= delta
	if _ai_timer > 0.0 or cpu.respawn_timer > 0.0:
		return
	_ai_timer = 0.16 / _ai_factor
	var to_player: Vector3 = player.position - cpu.position
	var dy := to_player.y
	to_player.y = 0.0
	var dist := to_player.length()
	var radial := Vector2(cpu.position.x, cpu.position.z).length()
	var offstage := radial > ARENA_RADIUS + 0.4 or cpu.position.y < -1.5

	if cpu.final_ready and dist < 8.5 and cpu.on_ground:
		_ai_special = true
		return
	if offstage:
		var to_center := Vector3(-cpu.position.x, 0, -cpu.position.z)
		_ai_move = to_center.normalized() if to_center.length() > 0.1 else Vector3.ZERO
		# A % alto la recuperación de la IA falla a veces: no es perfecta.
		var fumble: bool = cpu.percent >= 130.0 and randf() < 0.45
		if cpu.velocity.y < 0.5 and cpu.jumps_left > 0 and not fumble:
			_ai_jump = true
		elif cpu.velocity.y < -1.0 and cpu.jumps_left <= 0 \
				and not cpu.recovery_used and not fumble:
			_ai_special = true
			_ai_special_up = true
		return

	# Defensa: escudo si el jugador ataca/carga cerca, esquiva a veces.
	var player_threat: bool = dist < 3.0 and (player._windup > 0.0 \
			or player._charging or player._roll_timer > 0.0)
	var shield_chance := 0.72 * _ai_factor \
			* (0.4 if cpu.percent >= 110.0 else 1.0) # a % alto, menos escudo
	if player_threat and cpu.on_ground and randf() < shield_chance:
		if randf() < 0.3:
			_ai_move = Vector3(-to_player.z, 0, to_player.x).normalized() \
					* (1.0 if randf() < 0.5 else -1.0)
			_ai_shield_pressed = true
			_ai_shield_held = true
			_ai_shield_time = 0.12
		else:
			_ai_shield_held = true
			_ai_shield_time = randf_range(0.35, 0.8)
			_ai_move = Vector3.ZERO
		return
	# Objetos: a por la bola Smash o la manzana si le pilla cerca.
	for it in items:
		var to_item: Vector3 = it.node.position - cpu.position
		to_item.y = 0.0
		if to_item.length() < 6.5 and (it.kind in ["smash_ball", "bat", "bomb",
				"star", "crate"] or cpu.percent > 45.0):
			_ai_move = to_item.normalized()
			if it.kind in ["smash_ball", "crate"] and to_item.length() < 2.1 and randf() < 0.85:
				_ai_attack = true
				_ai_attack_held = true
				_ai_hold_attack = 0.08
			return

	if dist > 1.55:
		_ai_move = to_player.normalized()
		if radial > ARENA_RADIUS - 1.2 and Vector2(player.position.x, player.position.z).length() > ARENA_RADIUS:
			_ai_move = Vector3(-cpu.position.x, 0, -cpu.position.z).normalized()
		# Smash cargado ocasional esperando al rival, más a % alto.
		if dist < 4.2 and cpu.on_ground and randf() < (0.16 if player.percent > 70.0 else 0.05):
			_ai_attack = true
			_ai_attack_held = true
			_ai_hold_attack = randf_range(0.45, 0.95)
			_ai_move = Vector3.ZERO
	else:
		_ai_move = Vector3.ZERO
		if dist > 0.05:
			cpu.facing_dir = to_player.normalized()
			cpu.facing = 1 if cpu.facing_dir.x >= 0.0 else -1
		var roll := randf()
		if player.shielding and roll < 0.55:
			_ai_grab = true # el agarre atraviesa el escudo
		elif roll < 0.68 * _ai_factor:
			_ai_attack = true
			_ai_attack_held = true
			_ai_hold_attack = 0.08
	if dy > 1.8 and dist < 3.4 and cpu.on_ground and randf() < 0.8:
		_ai_jump = true
	elif not cpu.on_ground and dy > 2.6 and cpu.jumps_left > 0 and randf() < 0.5:
		_ai_jump = true
	if dist > 3.2 and dist < 9.0 and absf(dy) < 2.2 and randf() < 0.4 * _ai_factor:
		_ai_special = true
	if randf() < 0.04:
		_ai_jump = true

func _check_river(f: Node3D) -> void:
	# Caer al río no es KO: salpica, +6% y la corriente te devuelve a la
	# orilla más cercana. Solo hay KO si sales despedido lejos de verdad.
	# En los demás escenarios pasa igual si caes bajo el nivel principal.
	if f.respawn_timer > 0.0 or f.dead:
		return
	var fell: bool = (absf(f.position.x) < 3.6 and absf(f.position.z) < 11.0 \
			and f.position.y < -1.1) if current_stage == "banana" else \
			(absf(f.position.x) < 14.5 and f.position.y < -2.6)
	if fell and f.percent >= 160.0:
		return # a % alto no hay rescate: caer es KO, como en Smash
	if fell:
		f.percent = minf(999.0, f.percent + 6.0)
		var side := 1.0 if f.position.x >= 0.0 else -1.0
		f.position = Vector3(side * 4.6, 2.2, clampf(f.position.z, -4.0, 4.0))
		f.velocity = Vector3(side * 2.0, 7.0, 0)
		f.hitstun = 0.25
		f.invuln = maxf(f.invuln, 0.8)
		f.jumps_left = 2
		f.recovery_used = false
		spawn_hit_spark(Vector3(0, -0.6, f.position.z), Color(0.4, 0.75, 1.0))
		show_banner_text("¡AL RÍO! +6%" if current_stage == "banana" else "¡DE VUELTA! +6%", 0.8)


func _check_blast_zones(f: Node3D) -> void:
	if state != "fight" or f.respawn_timer > 0.0 or f.dead:
		return
	var radial := Vector2(f.position.x, f.position.z).length()
	var out: bool = absf(f.position.x) > BLAST_RADIUS or f.position.y < BLAST_Y_LOW \
			or f.position.y > BLAST_Y_HIGH
	if not out:
		return
	f.lives -= 1
	var clamped := f.position
	var cr := Vector2(clamped.x, clamped.z)
	if cr.length() > 15.0:
		cr = cr.normalized() * 15.0
		clamped.x = cr.x
		clamped.z = cr.y
	clamped.y = clampf(clamped.y, -6.0, 13.0)
	spawn_ko_burst(clamped, f.accent)
	play_sfx("ko")
	_shake = maxf(_shake, 0.55)
	_zoom_pulse = maxf(_zoom_pulse, 0.07)
	_slowmo_timer = 0.95 if f.lives <= 1 else 0.55 # KO final: más lenta
	if f.lives <= 0:
		_show_banner("¡K.O.!", 1.4)
		f.dead = true
		f.visible = false
		_end_match(cpu if f == player else player)
	else:
		f.respawn_timer = 1.1
		f.velocity = Vector3.ZERO
		# Reaparece sobre la plataforma superior tras la pausa (ver _process).
		f.set_meta("respawn_at", Time.get_ticks_msec() + 1100)
		_show_banner("¡K.O.! %s pierde una vida" % f.display_name, 1.3)
	_update_hud()


func _process(delta: float) -> void:
	if _selector_shot:
		_selector_time += delta
		if _selector_time > 0.9:
			_selector_shot = false
			await RenderingServer.frame_post_draw
			var img := get_viewport().get_texture().get_image()
			var out := OS.get_environment("SMASH_SHOT")
			if out == "":
				out = OS.get_environment("HOME") + "/workspace/smash-selector.png"
			img.save_png(out)
			print("SMASH_SHOT_SAVED ", out, " ", img.get_size())
			get_tree().quit()
	if _bench_mode:
		_bench_time += delta
		_bench_frames += 1
		if _bench_time >= 5.0:
			print("SMASH_BENCH fps=", snappedf(_bench_frames / _bench_time, 0.1),
				" draw_calls=", Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME),
				" objects=", Performance.get_monitor(Performance.RENDER_TOTAL_OBJECTS_IN_FRAME),
				" primitives=", Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME),
				" nodes=", Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
			get_tree().quit()
	for cloud in clouds:
		cloud.position.x += delta * 0.35
		if cloud.position.x > 30.0:
			cloud.position.x = -30.0
	# Reapariciones programadas.
	for f in fighters:
		if f.has_meta("respawn_at") and Time.get_ticks_msec() >= int(f.get_meta("respawn_at")):
			f.remove_meta("respawn_at")
			if not f.dead:
				f.respawn(Vector3(-6.0 if f == player else 6.0, 7.5, 0))
				f.facing_dir = Vector3(1, 0, 0) if f == player else Vector3(-1, 0, 0)


func _end_match(winner: Node3D) -> void:
	state = "over"
	_show_banner("", 0.0)
	if game_mode == "arcade" and arcade_order.size() > 0:
		if winner == player and _boss_level:
			_over_title.text = "¡CAMPEÓN: %s!" % player.display_name.to_upper()
			_over_subtitle.text = "¡Has vencido al Super Papita Dorado!"
			_over_primary.text = "Jugar otra vez"
			_over_action = "arcade_again"
		elif winner == player and arcade_level >= arcade_order.size() - 1:
			_over_title.text = "¡ÚLTIMO NIVEL SUPERADO!"
			_over_subtitle.text = "Queda el jefe final: Super Papita Dorado en la mansión."
			_over_primary.text = "¡A por el jefe!"
			_over_action = "boss_level"
		elif winner == player:
			var next_rival: String = arcade_order[arcade_level + 1]
			_over_title.text = "¡NIVEL %d SUPERADO!" % (arcade_level + 1)
			_over_subtitle.text = "Siguiente: %s en %s" % [CHAR_NAMES[next_rival],
					STAGE_NAMES[next_rival]]
			_over_primary.text = "Siguiente nivel"
			_over_action = "next_level"
		else:
			_over_title.text = "¡GANA %s!" % cpu.display_name.to_upper()
			_over_subtitle.text = ("Jefe final en la mansión. ¡A reintentarlo!"
					if _boss_level else "Nivel %d: %s en %s. ¡A reintentarlo!" % [
					arcade_level + 1, CHAR_NAMES[cpu_char], STAGE_NAMES[cpu_char]])
			_over_primary.text = "Reintentar nivel"
			_over_action = "retry_level"
		_over_secondary.text = "Cambiar luchador"
	else:
		_over_title.text = "¡GANA %s!" % winner.display_name.to_upper()
		_over_subtitle.text = ""
		_over_primary.text = "Revancha"
		_over_action = "rematch"
		_over_secondary.text = "Cambiar luchador"
	_over_layer.visible = true


func on_hit(attacker: Node3D, defender: Node3D, damage: float, knock_scale: float) -> void:
	play_sfx("punch")
	# Hitstop selectivo: atacante y defensor se congelan unos frames,
	# más con golpes fuertes y % alto. Cámara y partículas no se paran.
	var hs := clampf(0.035 + damage * 0.004 + defender.percent * 0.00035
			+ (knock_scale - 1.0) * 0.05, 0.04, 0.14)
	last_hitstop = hs
	hit_count += 1
	# Combos a % bajo: conectar un golpe normal recarga antes el siguiente.
	if attacker != null and is_instance_valid(attacker) and damage <= 9.0 \
			and defender.percent < 55.0:
		attacker.attack_cooldown = minf(attacker.attack_cooldown, 0.16)
	defender.hitstop = maxf(defender.hitstop, hs)
	if attacker != null and is_instance_valid(attacker):
		attacker.hitstop = maxf(attacker.hitstop, hs)
	if knock_scale >= 1.08 or defender.percent >= 90.0:
		_shake = maxf(_shake, 0.28 + clampf(defender.percent / 400.0, 0.0, 0.3))
		_zoom_pulse = maxf(_zoom_pulse, 0.045)


func _separate_fighters() -> void:
	# Empujón suave sin jitter: separa el solape y cancela la velocidad
	# que los acerca, sin teletransportes bruscos.
	if player.respawn_timer > 0.0 or cpu.respawn_timer > 0.0:
		return
	var delta_pos: Vector3 = cpu.position - player.position
	if absf(delta_pos.y) > 1.6:
		return
	delta_pos.y = 0.0
	var dist := delta_pos.length()
	var min_dist := 1.05
	if dist >= min_dist:
		return
	var axis := delta_pos.normalized() if dist > 0.01 else Vector3.RIGHT
	var push := (min_dist - dist) * 0.5
	player.position -= axis * push
	cpu.position += axis * push
	for f in [player, cpu]:
		var dir_sign := -1.0 if f == player else 1.0
		var closing: float = Vector3(f.velocity.x, 0, f.velocity.z).dot(axis) * dir_sign
		if closing < 0.0:
			f.velocity.x -= axis.x * closing * dir_sign
			f.velocity.z -= axis.z * closing * dir_sign


# ------------------------------------------------------- objetos y Final --

func show_banner_text(text: String, seconds := 1.2) -> void:
	_show_banner(text, seconds)


func spawn_charge_spark(pos: Vector3, color: Color, amount: float) -> void:
	_burst(pos, color, int(4.0 + amount * 8.0), 3.2, 0.9, 2.0)


func spawn_block_spark(pos: Vector3) -> void:
	_burst(pos, Color(0.65, 0.88, 1.0), 18, 5.5, 1.1)
	_burst(pos, Color.WHITE, 8, 3.5, 0.8)


func on_block(attacker: Node3D, defender: Node3D, damage: float, knock_scale: float) -> void:
	play_sfx("shield")
	# Bloquear también da un mini hitstop, más corto que conectar.
	var hs := clampf(0.025 + damage * 0.002, 0.03, 0.07)
	defender.hitstop = maxf(defender.hitstop, hs)
	if attacker != null and is_instance_valid(attacker):
		attacker.hitstop = maxf(attacker.hitstop, hs)


const ITEM_NAMES := {"smash_ball": "¡Bola Smash!", "apple": "¡Manzana!",
		"bat": "¡Porra de pan!", "bomb": "¡Bomba!", "star": "¡Estrella!",
		"heart": "¡Corazón!", "crate": "¡Caja!"}

func _make_item_visual(kind: String) -> Node3D:
	var node := Node3D.new()
	match kind:
		"smash_ball":
			var ball := _add_sphere(node, 0.62, Vector3.ZERO, Color(0.25, 0.75, 1.0))
			var m := StandardMaterial3D.new()
			m.albedo_color = Color(0.3, 0.8, 1.0, 0.92)
			m.emission_enabled = true
			m.emission = Color(0.25, 0.7, 1.0)
			m.emission_energy_multiplier = 1.7
			m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			ball.material_override = m
			_add_box(node, Vector3(0.2, 1.3, 0.2), Vector3.ZERO, Color(0.05, 0.05, 0.1))
			_add_box(node, Vector3(1.3, 0.2, 0.2), Vector3.ZERO, Color(0.05, 0.05, 0.1))
		"bat": # porra de pan original: barra dorada con mango
			_add_cyl(node, 0.3, 0.36, 1.7, Vector3(0, 0.45, 0), Color(0.92, 0.68, 0.34),
					Vector3(0, 0, 0.5))
			_add_sphere(node, 0.38, Vector3(-0.42, 1.18, 0), Color(0.98, 0.78, 0.42))
			_add_cyl(node, 0.11, 0.13, 0.7, Vector3(0.42, -0.35, 0), Color(0.55, 0.36, 0.18),
					Vector3(0, 0, 0.5))
		"bomb": # bomba redonda negra con mecha chispeante
			_add_sphere(node, 0.55, Vector3.ZERO, Color(0.12, 0.12, 0.18))
			_add_sphere(node, 0.18, Vector3(-0.2, 0.22, 0.45), Color(0.75, 0.85, 1.0))
			_add_cyl(node, 0.16, 0.2, 0.3, Vector3(0, 0.58, 0), Color(0.45, 0.45, 0.5))
			_add_sphere(node, 0.16, Vector3(0.18, 0.88, 0), Color(1.0, 0.75, 0.2))
		"star": # estrella de invencibilidad, dibujada con cajas cruzadas
			var sm := StandardMaterial3D.new()
			sm.albedo_color = Color(1.0, 0.85, 0.2)
			sm.emission_enabled = true
			sm.emission = Color(1.0, 0.75, 0.15)
			sm.emission_energy_multiplier = 1.4
			sm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			for rot in [0.0, PI / 2.5, -PI / 2.5]:
				var bar := _add_box(node, Vector3(0.34, 1.35, 0.3), Vector3.ZERO,
						Color(1.0, 0.85, 0.2), Vector3(0, 0, rot))
				bar.material_override = sm
			for ex in [-0.14, 0.14]:
				_add_sphere(node, 0.07, Vector3(ex, 0.12, 0.18), Color(0.1, 0.08, 0.05))
		"heart":
			_add_sphere(node, 0.42, Vector3(-0.28, 0.22, 0), Color(0.95, 0.2, 0.3))
			_add_sphere(node, 0.42, Vector3(0.28, 0.22, 0), Color(0.95, 0.2, 0.3))
			_add_box(node, Vector3(0.78, 0.78, 0.55), Vector3(0, -0.18, 0),
					Color(0.95, 0.2, 0.3), Vector3(0, 0, PI / 4.0))
		"crate": # caja de madera que se rompe y suelta objeto
			_add_box(node, Vector3(1.25, 1.25, 1.25), Vector3.ZERO, Color(0.72, 0.52, 0.3))
			_add_box(node, Vector3(1.35, 0.22, 1.35), Vector3(0, 0.52, 0), Color(0.55, 0.38, 0.2))
			_add_box(node, Vector3(1.35, 0.22, 1.35), Vector3(0, -0.52, 0), Color(0.55, 0.38, 0.2))
			_add_box(node, Vector3(0.22, 1.3, 0.1), Vector3(0, 0, 0.64), Color(0.55, 0.38, 0.2),
					Vector3(0, 0, 0.7))
			_add_box(node, Vector3(0.22, 1.3, 0.1), Vector3(0, 0, 0.64), Color(0.55, 0.38, 0.2),
					Vector3(0, 0, -0.7))
		_: # manzana
			_add_sphere(node, 0.42, Vector3.ZERO, Color(0.9, 0.16, 0.14), Vector3(1, 0.92, 1))
			_add_box(node, Vector3(0.09, 0.34, 0.09), Vector3(0, 0.48, 0), Color(0.4, 0.25, 0.12),
					Vector3(0, 0, 0.25))
			_add_sphere(node, 0.2, Vector3(0.22, 0.58, 0), Color(0.3, 0.75, 0.3),
					Vector3(1.3, 0.45, 0.7))
	return node


func _spawn_item(kind: String, at_pos := Vector3(999, 999, 0)) -> void:
	var node := _make_item_visual(kind)
	if at_pos.x > 900.0:
		node.position = Vector3(randf_range(-9.0, 9.0), 8.5, 0)
	else:
		node.position = at_pos
	add_child(node)
	# Indicador claro: nombre flotante sobre el objeto.
	var lbl := Label3D.new()
	lbl.text = ITEM_NAMES.get(kind, kind)
	lbl.font_size = 72
	lbl.pixel_size = 0.0075
	lbl.position = Vector3(0, 1.25, 0)
	lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lbl.modulate = Color(1.0, 0.92, 0.45)
	lbl.outline_size = 14
	lbl.outline_modulate = Color(0.1, 0.08, 0.2, 0.9)
	node.add_child(lbl)
	var health := 18.0 if kind == "smash_ball" else (22.0 if kind == "crate" else 1.0)
	items.append({"node": node, "kind": kind, "vel": Vector3(0, -1.2, 0),
			"health": health, "landed": false, "bob": randf_range(0.0, TAU),
			"thrown": false, "owner": null, "life": 22.0})
	_show_banner(ITEM_NAMES.get(kind, kind), 1.0)
	play_sfx("item_spawn")


func _pickup_item(it: Dictionary, f: Node3D) -> void:
	var kind: String = it.kind
	items.erase(it)
	it.node.queue_free()
	match kind:
		"apple":
			f.percent = maxf(0.0, f.percent - 18.0)
			_show_banner("%s come la manzana: -18%%" % f.display_name, 1.1)
		"heart":
			f.percent = maxf(0.0, f.percent - 50.0)
			_show_banner("%s: ¡corazón! -50%%" % f.display_name, 1.2)
		"star":
			f.star_timer = 6.0
			f.invuln = maxf(f.invuln, 6.0)
			_show_banner("¡%s es invencible!" % f.display_name, 1.2)
		"bat", "bomb":
			f.held_item = kind
			f.held_uses = 3 if kind == "bat" else 1
			_show_banner("%s coge %s · GOLPE para usar" % [f.display_name,
					"la porra de pan" if kind == "bat" else "la bomba"], 1.2)
	spawn_hit_spark(f.position + Vector3(0, 1.3, 0), Color(0.5, 1.0, 0.55))
	play_sfx("item_pickup")
	_update_hud()


func _use_held_item(f: Node3D, opponent: Node3D) -> void:
	# GOLPE con objeto: porra = golpe fortísimo; bomba = lanzarla.
	if f.held_item == "bat":
		f._attack_kind = "kick"
		f._attack_dur = 0.42
		f._attack_anim = 0.42
		f.attack_cooldown = maxf(f.attack_cooldown, 0.5)
		play_sfx("swing")
		if opponent != null and is_instance_valid(opponent):
			var to_o: Vector3 = opponent.position - f.position
			if absf(to_o.x) < 3.1 and absf(to_o.y) < 2.2 \
					and signf(to_o.x) == signf(f.facing_dir.x):
				opponent.take_hit(18.0, Vector3(signf(f.facing_dir.x), 0, 0), 1.95, f)
		on_attack_swing(f, 18.0, 3.0)
		f.held_uses -= 1
		if f.held_uses <= 0:
			f.held_item = ""
			_show_banner("¡La porra se rompe!", 0.8)
	elif f.held_item == "bomb":
		f.held_item = ""
		f._attack_anim = 0.36
		var node := _make_item_visual("bomb")
		node.position = f.position + Vector3(f.facing_dir.x * 1.1, 1.7, 0)
		add_child(node)
		items.append({"node": node, "kind": "bomb",
				"vel": Vector3(f.facing_dir.x * 11.0, 6.5, 0),
				"health": 1.0, "landed": false, "bob": 0.0,
				"thrown": true, "owner": f, "life": 4.0})
		play_sfx("throw")


func _explode_bomb(it: Dictionary) -> void:
	var pos: Vector3 = it.node.position
	items.erase(it)
	it.node.queue_free()
	spawn_ko_burst(pos, Color(1.0, 0.55, 0.15))
	_burst(pos, Color(1.0, 0.8, 0.3), 26, 8.0, 1.4)
	_shake = maxf(_shake, 0.45)
	play_sfx("explosion")
	_show_banner("¡BOOM!", 0.8)
	for f in fighters:
		var d: Vector3 = f.position + Vector3(0, 1.0, 0) - pos
		if d.length() < 3.4 and f.respawn_timer <= 0.0:
			var dir3 := Vector3(signf(d.x) if absf(d.x) > 0.2 else 1.0, 0, 0)
			f.invuln = 0.0 # la bomba también pega a quien la lanzó
			f.take_hit(16.0, dir3, 1.55, it.owner)


func _break_crate(it: Dictionary, attacker: Node3D) -> void:
	var pos: Vector3 = it.node.position
	items.erase(it)
	it.node.queue_free()
	_burst(pos, Color(0.72, 0.52, 0.3), 20, 6.0, 1.1)
	play_sfx("crate")
	var drop: String = ["bat", "star", "bomb", "bat", "star", "apple",
			"bomb", "heart"][randi() % 8] # la caja casi nunca cura
	_spawn_item(drop, pos + Vector3(0, 0.8, 0))


func _update_items(delta: float) -> void:
	if state == "fight" and not _test_mode:
		_item_timer -= delta
		if _item_timer <= 0.0 and items.size() < 2:
			_spawn_item(_item_kind_next)
			_item_index = (_item_index + 1) % ITEM_ROTATION.size()
			_item_kind_next = ITEM_ROTATION[_item_index]
			_item_timer = randf_range(10.0, 15.0)
	for it in items.duplicate():
		var node: Node3D = it.node
		it.bob += delta * 2.4
		it.life -= delta
		if it.life <= 0.0 and not it.thrown:
			items.erase(it)
			node.queue_free()
			continue
		if it.kind == "smash_ball":
			if node.position.y > 2.8:
				node.position.y -= delta * 1.6
			node.position.y += sin(it.bob) * delta * 0.55
			node.position.x += sin(it.bob * 0.37) * delta * 0.9
			node.position.x = clampf(node.position.x, -11.0, 11.0)
			node.rotation.y += delta * 1.8
			if randf() < 0.2:
				spawn_charge_spark(node.position, Color(0.5, 0.85, 1.0), 0.5)
			continue
		# Objetos físicos: caen, aterrizan y se cogen tocándolos.
		if it.thrown:
			it.vel.y -= 24.0 * delta
			node.position += it.vel * delta
			node.rotation.z -= delta * 7.0
			var ground := _ground_height_at(node.position)
			var hit_fighter := false
			for f in fighters:
				if f != it.owner and node.position.distance_to(
						f.position + Vector3(0, 1.1, 0)) < 1.25:
					hit_fighter = true
			if hit_fighter or (ground > -50.0 and node.position.y <= ground + 0.55) \
					or node.position.y < -4.0 or it.life <= 0.0:
				_explode_bomb(it)
			continue
		if not it.landed:
			it.vel.y -= 18.0 * delta
			node.position += it.vel * delta
			var ground2 := _ground_height_at(node.position)
			if ground2 > -50.0 and node.position.y <= ground2 + 0.6:
				node.position.y = ground2 + 0.6
				it.landed = true
				spawn_dust(node.position, 0.7)
		else:
			node.rotation.y += delta * 1.6
			node.position.y += sin(it.bob) * delta * 0.12
		if it.kind == "crate":
			continue # la caja se rompe a golpes, no se coge
		for f in fighters:
			var can_take: bool = it.kind in ["apple", "heart", "star"] or f.held_item == ""
			if can_take and f.respawn_timer <= 0.0 and node.position.distance_to(
					f.position + Vector3(0, 1.1, 0)) < 1.35:
				_pickup_item(it, f)
				break


func _update_held_visuals() -> void:
	for f in fighters:
		var vis: Node3D = _held_visuals.get(f)
		if f.held_item == "":
			if vis != null and is_instance_valid(vis):
				vis.queue_free()
			_held_visuals.erase(f)
			continue
		if vis == null or not is_instance_valid(vis) or vis.get_meta("kind") != f.held_item:
			if vis != null and is_instance_valid(vis):
				vis.queue_free()
			vis = _make_item_visual(f.held_item)
			vis.set_meta("kind", f.held_item)
			vis.scale = Vector3.ONE * 0.85
			add_child(vis)
			_held_visuals[f] = vis
		vis.position = f.position + Vector3(f.facing_dir.x * 1.25, 1.65, 0.35)
		vis.rotation.z = -f.facing_dir.x * 0.5


func _update_respawn_platforms() -> void:
	for f in fighters:
		var plat: Node3D = _respawn_platforms.get(f)
		if f.respawn_platform_timer <= 0.0:
			if plat != null and is_instance_valid(plat):
				plat.visible = false
			continue
		if plat == null or not is_instance_valid(plat):
			plat = Node3D.new()
			add_child(plat)
			_add_cyl(plat, 1.7, 1.45, 0.22, Vector3.ZERO, Color(0.75, 0.85, 1.0))
			_add_cyl(plat, 1.15, 0.25, 0.8, Vector3(0, -0.5, 0), Color(0.45, 0.6, 0.95))
			_respawn_platforms[f] = plat
		plat.visible = true
		plat.position = f.position + Vector3(0, -0.14, 0)



func _update_stage_hazards(delta: float, force := false) -> void:
	if _test_mode and not force:
		return # en tests solo cuando el test lo pide (determinista)
	_stage_time += delta
	match current_stage:
		"banana":
			# Barril cañón: caer cerca de un lateral te dispara de vuelta.
			for f in fighters:
				_cannon_cd[f] = maxf(0.0, float(_cannon_cd.get(f, 0.0)) - delta)
				if f.respawn_timer > 0.0 or f.dead or _cannon_cd[f] > 0.0:
					continue
				for side in [-1.0, 1.0]:
					var cannon := Vector3(side * 15.6, -3.4, 0)
					if f.position.distance_to(cannon) < 3.1 and f.position.y < -0.8:
						_cannon_cd[f] = 2.5
						f.position = cannon + Vector3(0, 0.8, 0)
						f.velocity = Vector3(-side * 10.5, 17.5, 0)
						f.invuln = maxf(f.invuln, 0.9)
						f.jumps_left = 2
						f.recovery_used = false
						f.hitstun = 0.0
						spawn_ko_burst(cannon, Color(1.0, 0.8, 0.3))
						_show_banner("¡BARRIL CAÑÓN!", 0.9)
						play_sfx("cannon")
						break
		"papita":
			# Fantasma que cruza la mansión empujando suave.
			if _ghost_node != null and is_instance_valid(_ghost_node):
				_ghost_node.position.x += _ghost_dir * delta * 3.4
				_ghost_node.position.y = 2.3 + sin(_stage_time * 2.2) * 0.45
				if absf(_ghost_node.position.x) > 15.0:
					_ghost_dir = -_ghost_dir
					_ghost_node.position.x = clampf(_ghost_node.position.x, -15.0, 15.0)
				for f in fighters:
					_ghost_cd[f] = maxf(0.0, float(_ghost_cd.get(f, 0.0)) - delta)
					if _ghost_cd[f] <= 0.0 and f.respawn_timer <= 0.0 \
							and f.position.distance_to(_ghost_node.position) < 1.7:
						_ghost_cd[f] = 1.4
						f.velocity.x += _ghost_dir * 6.5
						f.velocity.y = maxf(f.velocity.y, 3.5)
						spawn_hit_spark(f.position + Vector3(0, 1.2, 0),
								Color(0.8, 0.9, 1.0))
						_show_banner("¡El fantasma empuja!", 0.8)
						play_sfx("ghost")
		"faba":
			# Vapor de la cazuela: eleva a quien salta sobre la olla.
			for f in fighters:
				if f.respawn_timer <= 0.0 and absf(f.position.x) < 2.7 \
						and f.position.y > -1.2 and f.position.y < 3.4 and not f.shielding:
					f.velocity.y = minf(f.velocity.y + 46.0 * delta, 9.5)
					if randf() < 0.35:
						spawn_charge_spark(f.position + Vector3(randf_range(-0.6, 0.6), 0.2, 0),
								Color(1, 1, 1), 0.6)
		"mexican":
			# Sombrero que sube/baja + viento de arena ocasional.
			if _sombrero_node != null and is_instance_valid(_sombrero_node):
				var y := 5.0 + sin(_stage_time * 0.85) * 1.05
				_sombrero_node.position.y = y
				if not _dynamic_platform.is_empty():
					_dynamic_platform["top"] = y + 0.15
			_wind_timer -= delta
			if _wind_timer <= 0.0:
				_wind_timer = randf_range(11.0, 16.0)
				_wind_active = 3.0
				_wind_dir = 1.0 if randf() < 0.5 else -1.0
				_show_banner("¡Viento de arena!", 1.0)
				play_sfx("wind")
			if _wind_active > 0.0:
				_wind_active -= delta
				for f in fighters:
					if f.respawn_timer <= 0.0 and not f.shielding:
						f.velocity.x += _wind_dir * 7.5 * delta
				if randf() < 0.6:
					spawn_dust(Vector3(-_wind_dir * 12.0, randf_range(0.3, 2.5), 0), 1.2)
		"sidra":
			# Barril rodante que cruza las bases: hay que saltarlo.
			_barrel_timer -= delta
			if _barrel_timer <= 0.0 and rolling_barrels.size() < 1:
				_barrel_timer = randf_range(8.0, 12.0)
				var dir_r := 1.0 if randf() < 0.5 else -1.0
				var node := Node3D.new()
				node.position = Vector3(-dir_r * 13.5, 0.62, 0)
				add_child(node)
				_add_cyl(node, 0.62, 0.62, 1.05, Vector3.ZERO,
						Color(0.58, 0.4, 0.23), Vector3(PI / 2.0, 0, 0))
				for dz in [-0.38, 0.38]:
					var band := MeshInstance3D.new()
					var tm := TorusMesh.new()
					tm.inner_radius = 0.6
					tm.outer_radius = 0.7
					tm.rings = 16
					tm.ring_segments = 6
					band.mesh = tm
					band.position = Vector3(0, 0, dz)
					band.material_override = _mat(Color(0.3, 0.3, 0.34))
					node.add_child(band)
				rolling_barrels.append({"node": node, "dir": dir_r, "hit": {}})
				_show_banner("¡Barril rodante!", 0.9)
			for rb in rolling_barrels.duplicate():
				rb.node.position.x += rb.dir * delta * 5.2
				rb.node.rotation.z -= rb.dir * delta * 8.0
				# Baja al hueco central y sube a la otra base rodando.
				var ax := absf(rb.node.position.x)
				rb.node.position.y = -0.28 if ax < 3.4 else 0.62
				for f in fighters:
					if not rb.hit.has(f) and f.respawn_timer <= 0.0 \
							and f.position.distance_to(rb.node.position) < 1.45:
						rb.hit[f] = true
						f.take_hit(6.0, Vector3(rb.dir, 0, 0), 0.85, null)
						play_sfx("barrel")
				if ax > 15.5:
					rolling_barrels.erase(rb)
					rb.node.queue_free()


func _ground_height_at(pos: Vector3) -> float:
	var best := -50.0
	for p in platforms:
		var c: Vector2 = p.center
		if Vector2(pos.x, pos.z).distance_to(c) <= p.radius and p.top <= pos.y + 0.5:
			best = maxf(best, p.top)
	return best


func on_attack_swing(attacker: Node3D, damage: float, reach: float) -> void:
	damage = maxf(damage, 6.0) # el jab flojo también rompe objetos
	# Los golpes también pegan a la bola Smash.
	for it in items.duplicate():
		if it.kind not in ["smash_ball", "crate"]:
			continue
		var to_item: Vector3 = it.node.position - (attacker.position + Vector3(0, 1.1, 0))
		var flat := Vector3(to_item.x, 0, to_item.z)
		if flat.length() < reach + 0.5 and absf(to_item.y) < 2.2 \
				and (flat.length() < 0.9 or flat.normalized().dot(attacker.facing_dir) > 0.15):
			if it.kind == "crate":
				it.health -= damage
				spawn_hit_spark(it.node.position, Color(0.85, 0.65, 0.4))
				if it.health <= 0.0:
					_break_crate(it, attacker)
			else:
				_damage_smash_ball(it, attacker, damage)


func try_projectile_hit_item(proj: Node3D, owner_fighter: Node3D, damage: float) -> bool:
	for it in items.duplicate():
		if it.kind in ["smash_ball", "crate"] and proj.position.distance_to(it.node.position) < 1.05:
			if it.kind == "crate":
				it.health -= damage
				if it.health <= 0.0:
					_break_crate(it, owner_fighter)
			else:
				_damage_smash_ball(it, owner_fighter, damage)
			return true
	return false


func _damage_smash_ball(it: Dictionary, attacker: Node3D, damage: float) -> void:
	it.health -= damage
	spawn_hit_spark(it.node.position, Color(0.55, 0.9, 1.0))
	_shake = maxf(_shake, 0.16)
	if it.health <= 0.0:
		items.erase(it)
		spawn_ko_burst(it.node.position, Color(0.5, 0.85, 1.0))
		it.node.queue_free()
		attacker.final_ready = true
		_show_banner("¡FINAL SMASH de %s! Pulsa ESPECIAL" % attacker.display_name, 1.6)
		_slowmo_timer = maxf(_slowmo_timer, 0.35)


func activate_final(attacker: Node3D, opponent: Node3D) -> void:
	play_sfx("final")
	_show_banner("¡FINAL SMASH!", 1.3)
	_shake = maxf(_shake, 0.5)
	_zoom_pulse = maxf(_zoom_pulse, 0.06)
	_slowmo_timer = maxf(_slowmo_timer, 0.45)
	spawn_ko_burst(attacker.position + Vector3(0, 1.4, 0), Color(1.0, 0.85, 0.25))
	final_effects.append({"kind": attacker.char_id, "owner": attacker,
			"target": opponent, "timer": 0.0, "spawned": 0})


func _spawn_hazard(kind: String, owner_fighter: Node3D, target: Node3D,
		pos: Vector3, vel: Vector3, damage: float, knock: float, radius: float) -> void:
	var node := Node3D.new()
	node.position = pos
	add_child(node)
	if kind == "potato":
		_add_sphere(node, 0.42, Vector3.ZERO, Color(0.83, 0.65, 0.35), Vector3(1, 1.25, 0.85))
		_add_box(node, Vector3(0.7, 0.16, 0.7), Vector3(0, 0.55, 0), Color(0.05, 0.05, 0.06))
	elif kind == "cluster":
		for off in [Vector3(-0.4, 0, 0), Vector3(0.4, 0, 0), Vector3(0, 0.45, 0),
				Vector3(-0.2, -0.4, 0.2), Vector3(0.25, -0.35, -0.2)]:
			_add_sphere(node, 0.42, off, Color(1.0, 0.83, 0.12), Vector3(1, 1.3, 0.8))
	elif kind == "taco":
		# Mini taco de la lluvia de Mexican Bros.
		_add_sphere(node, 0.42, Vector3.ZERO, Color(0.96, 0.78, 0.42), Vector3(1.15, 0.85, 0.55))
		_add_sphere(node, 0.2, Vector3(0, 0.3, 0), Color(0.35, 0.78, 0.3), Vector3(1.4, 0.6, 0.8))
		_add_sphere(node, 0.14, Vector3(0.25, 0.32, 0.1), Color(0.9, 0.22, 0.16))
	elif kind == "cider_drop":
		_add_sphere(node, 0.34, Vector3.ZERO, Color(0.98, 0.85, 0.45), Vector3(0.85, 1.25, 0.85))
		_add_sphere(node, 0.16, Vector3(0.15, 0.35, 0.1), Color(1, 1, 1))
	else: # fabada
		_add_sphere(node, 0.55, Vector3.ZERO, Color(0.94, 0.87, 0.66), Vector3(0.95, 1.25, 0.8))
		_add_sphere(node, 0.3, Vector3(0.3, 0.5, 0.2), Color(0.85, 0.25, 0.12))
	hazards.append({"node": node, "kind": kind, "owner": owner_fighter,
			"target": target, "vel": vel, "damage": damage, "knock": knock,
			"radius": radius, "life": 3.0, "hit_done": false})


func _update_finals(delta: float) -> void:
	for fx in final_effects.duplicate():
		fx.timer += delta
		var owner_fighter: Node3D = fx.owner
		var target: Node3D = fx.target
		if not is_instance_valid(owner_fighter) or not is_instance_valid(target):
			final_effects.erase(fx)
			continue
		if fx.kind == "papita":
			# Lluvia de patatas con sombrero sobre el rival.
			if fx.timer > float(fx.spawned) * 0.13 and fx.spawned < 14:
				fx.spawned += 1
				var pos := target.position + Vector3(randf_range(-1.8, 1.8), 11.0,
						randf_range(-1.8, 1.8))
				_spawn_hazard("potato", owner_fighter, target, pos,
						Vector3(randf_range(-1.0, 1.0), -13.0, randf_range(-1.0, 1.0)),
						7.0, 1.05, 1.4)
			if fx.timer > 2.4:
				final_effects.erase(fx)
		elif fx.kind == "banana":
			# Racimo explosivo teledirigido.
			if fx.spawned == 0:
				fx.spawned = 1
				var dir3: Vector3 = (target.position - owner_fighter.position)
				dir3.y = 0.0
				dir3 = dir3.normalized() if dir3.length() > 0.1 else owner_fighter.facing_dir
				_spawn_hazard("cluster", owner_fighter, target,
						owner_fighter.position + Vector3(0, 1.6, 0),
						dir3 * 13.0 + Vector3(0, 3.0, 0), 24.0, 1.7, 1.5)
			if fx.timer > 1.2:
				final_effects.erase(fx)
		elif fx.kind == "mexican":
			# Piñata explosiva: lluvia de tacos y nachos sobre el rival.
			if fx.timer > float(fx.spawned) * 0.11 and fx.spawned < 16:
				fx.spawned += 1
				var pos3 := target.position + Vector3(randf_range(-2.2, 2.2), 11.0,
						randf_range(-1.2, 1.2))
				_spawn_hazard("taco", owner_fighter, target, pos3,
						Vector3(randf_range(-1.2, 1.2), -12.0, 0), 6.5, 0.95, 1.35)
			if fx.timer > 2.6:
				final_effects.erase(fx)
		elif fx.kind == "sidra":
			# Escanciado gigante: géiser de sidra bajo el rival.
			if fx.spawned == 0 and fx.timer > 0.4:
				fx.spawned = 1
				var pos4 := target.position
				spawn_ko_burst(pos4 + Vector3(0, 0.6, 0), Color(0.98, 0.85, 0.45))
				_shake = maxf(_shake, 0.6)
				for i in 9:
					var a2 := randf_range(0.0, TAU)
					_spawn_hazard("cider_drop", owner_fighter, target,
							pos4 + Vector3(cos(a2) * 0.6, 0.4, sin(a2) * 0.6),
							Vector3(cos(a2) * randf_range(0.8, 3.0),
									randf_range(11.0, 16.0), sin(a2) * 1.5),
							8.0, 1.15, 1.25)
				if absf(target.position.x - pos4.x) < 3.2:
					var dir6 := Vector3(signf(target.position.x - owner_fighter.position.x), 0, 0)
					if dir6.x == 0.0:
						dir6 = Vector3.RIGHT
					target.take_hit(15.0, dir6, 1.5, owner_fighter)
			if fx.timer > 1.8:
				final_effects.erase(fx)
		else:
			# Fabada volcánica: erupción bajo el rival tras un aviso.
			if fx.spawned == 0 and fx.timer > 0.45:
				fx.spawned = 1
				var pos2 := target.position
				spawn_ko_burst(pos2 + Vector3(0, 0.6, 0), Color(0.9, 0.45, 0.15))
				_shake = maxf(_shake, 0.65)
				for i in 7:
					var a := randf_range(0.0, TAU)
					_spawn_hazard("fabada", owner_fighter, target,
							pos2 + Vector3(cos(a) * 0.7, 0.4, sin(a) * 0.7),
							Vector3(cos(a) * randf_range(1.0, 3.5), randf_range(10.0, 15.0),
									sin(a) * randf_range(1.0, 3.5)),
							9.0, 1.25, 1.2)
				var flat := Vector3(target.position.x - pos2.x, 0, target.position.z - pos2.z)
				if flat.length() < 3.4:
					var dir4 := flat.normalized() if flat.length() > 0.1 else Vector3.RIGHT
					target.take_hit(16.0, dir4, 1.55, owner_fighter)
			if fx.timer > 1.6:
				final_effects.erase(fx)
	for hz in hazards.duplicate():
		hz.life -= delta
		if hz.kind == "cluster" and is_instance_valid(hz.target):
			var to_t: Vector3 = (hz.target.position + Vector3(0, 1.0, 0)) - hz.node.position
			if to_t.length() > 0.1:
				hz.vel = hz.vel.lerp(to_t.normalized() * 15.0, minf(1.0, delta * 3.2))
		else:
			hz.vel.y -= 26.0 * delta
		hz.node.position += hz.vel * delta
		hz.node.rotation.z += delta * 7.0
		var remove: bool = hz.life <= 0.0
		if not hz.hit_done and is_instance_valid(hz.target) \
				and hz.node.position.distance_to(hz.target.position + Vector3(0, 1.0, 0)) < hz.radius:
			hz.hit_done = true
			var dir5 := Vector3(hz.vel.x, 0, hz.vel.z)
			dir5 = dir5.normalized() if dir5.length() > 0.2 else Vector3.RIGHT
			hz.target.take_hit(hz.damage, dir5, hz.knock, hz.owner)
			spawn_hit_spark(hz.node.position, Color(1.0, 0.85, 0.3))
			if hz.kind == "cluster":
				spawn_ko_burst(hz.node.position, Color(1.0, 0.8, 0.2))
				_shake = maxf(_shake, 0.6)
			remove = true
		if hz.node.position.y < -7.0:
			remove = true
		if remove:
			hazards.erase(hz)
			hz.node.queue_free()



func spawn_trail(pos: Vector3, color: Color, size := 0.5) -> void:
	var node := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = 0.5
	mesh.height = 1.0
	mesh.radial_segments = 10
	mesh.rings = 6
	node.mesh = mesh
	node.position = pos
	node.scale = Vector3.ONE * size
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(color.r, color.g, color.b, 0.4)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.emission_enabled = true
	m.emission = color
	m.emission_energy_multiplier = 0.8
	node.material_override = m
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(node)
	_trails.append({"node": node, "life": 0.32, "max_life": 0.32, "size": size})
	if _trails.size() > 36:
		var old_tr: Dictionary = _trails.pop_front()
		old_tr.node.queue_free()


func spawn_sweat(pos: Vector3) -> void:
	_burst(pos, Color(0.75, 0.9, 1.0, 0.9), 5, 1.8, 0.7, -6.0)


func spawn_projectile(owner_fighter: Node3D, target: Node3D) -> void:
	var p := ProjectileScript.new()
	var kind := "faba"
	match owner_fighter.char_id:
		"banana": kind = "boomerang"
		"mexican": kind = "jalapeno"
		"sidra": kind = "cider"
	p.setup(kind, owner_fighter, target)
	add_child(p)
	projectiles.append(p)


func _burst(pos: Vector3, color: Color, amount: int, speed: float, size: float, gravity := -9.0) -> void:
	var particles := GPUParticles3D.new()
	particles.amount = maxi(2, amount / 2) # mitad de partículas, mismo efecto
	particles.lifetime = 0.45
	particles.one_shot = true
	particles.explosiveness = 0.92
	particles.position = pos
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0, 1, 0)
	pm.spread = 180.0
	pm.initial_velocity_min = speed * 0.45
	pm.initial_velocity_max = speed
	pm.gravity = Vector3(0, gravity, 0)
	pm.damping_min = 1.0
	pm.damping_max = 2.5
	pm.scale_min = size * 0.6
	pm.scale_max = size
	pm.color = color
	particles.process_material = pm
	var quad := QuadMesh.new()
	quad.size = Vector2(0.16, 0.16)
	var qm := StandardMaterial3D.new()
	qm.albedo_color = color
	qm.emission_enabled = true
	qm.emission = color
	qm.emission_energy_multiplier = 1.6
	qm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	qm.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	quad.material = qm
	particles.draw_pass_1 = quad
	add_child(particles)
	particles.emitting = true
	get_tree().create_timer(1.0).timeout.connect(particles.queue_free)


func spawn_hit_spark(pos: Vector3, color: Color) -> void:
	_burst(pos, color, 26, 7.5, 1.5)
	_burst(pos, Color(1, 1, 1, 0.95), 12, 5.0, 1.0)
	var node := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = 0.3
	mesh.height = 0.6
	mesh.radial_segments = 12
	mesh.rings = 8
	node.mesh = mesh
	node.position = pos
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(color.r, color.g, color.b, 0.45)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	node.material_override = m
	add_child(node)
	sparks.append({"node": node, "life": 0.28})


func spawn_ko_burst(pos: Vector3, color: Color) -> void:
	_burst(pos, color, 70, 13.0, 2.2, -4.0)
	_burst(pos, Color(1, 0.9, 0.4), 40, 10.0, 1.6, -4.0)


func spawn_dust(pos: Vector3, strength := 1.0) -> void:
	_burst(pos + Vector3(0, 0.12, 0), Color(0.95, 0.92, 0.82, 0.75),
			int(10 * strength), 2.6 * strength, 1.3, 1.5)


func _update_camera(delta: float) -> void:
	if player == null or cpu == null:
		return
	# Cámara lateral dinámica estilo Smash: encuadra a ambos, se acerca y
	# aleja según la separación y sigue la acción con leve parallax.
	var mid: Vector3 = (player.position + cpu.position) * 0.5
	var separation: float = absf(player.position.x - cpu.position.x)
	var focus := Vector3(clampf(mid.x * 0.72, -7.5, 7.5),
			clampf(1.6 + mid.y * 0.35, 1.5, 5.2), 0)
	_shake = maxf(0.0, _shake - delta * 1.8)
	_zoom_pulse = maxf(0.0, _zoom_pulse - delta * 0.22)
	var dist := clampf(16.2 + separation * 0.78, 16.8, 27.5) * cam_zoom * (1.0 - _zoom_pulse)
	var target := focus + Vector3(cam_yaw * 5.0, 2.2 + cam_pitch * 7.0, dist)
	camera.position = camera.position.lerp(target, minf(1.0, delta * 5.0))
	if _shake > 0.0:
		var amp := _shake * _shake * 0.55
		camera.position += Vector3(randf_range(-amp, amp), randf_range(-amp, amp),
				randf_range(-amp, amp))
	camera.look_at(focus, Vector3.UP)


func _run_niveles_test(delta: float) -> void:
	# Nuevos luchadores (especiales y Final Smash), knockback suave y
	# avance de nivel del arcade cambiando rival y escenario.
	_test_time += delta
	var phase: int = int(_test_flags.get("phase", 0))
	var t := _test_time
	match phase:
		0:
			# Distancia de lanzamiento según %: normal a 0/50/100 y smash.
			cpu.invuln = 0.0
			cpu.shielding = false
			cpu.percent = 0.0
			cpu.take_hit(7.0, Vector3.RIGHT, 1.0, player)
			_test_flags["kb_low"] = cpu.velocity.x
			cpu.percent = 50.0
			cpu.hitstun = 0.0
			cpu.take_hit(7.0, Vector3.RIGHT, 1.0, player)
			_test_flags["kb_mid"] = cpu.velocity.x
			_test_flags["kb_mid_y"] = cpu.velocity.y
			cpu.percent = 100.0
			cpu.hitstun = 0.0
			cpu.take_hit(7.0, Vector3.RIGHT, 1.0, player)
			_test_flags["kb_high"] = cpu.velocity.x
			cpu.percent = 100.0
			cpu.hitstun = 0.0
			cpu.take_hit(23.0, Vector3.RIGHT, 2.0, player)
			_test_flags["kb_smash"] = cpu.velocity.x
			# Mexican Bros contra Sidra Man en el llagar.
			start_match("mexican", "sidra")
			_test_flags["stage_sidra"] = current_stage == "sidra"
			player.position = Vector3(-6.2, 0, 0)
			player.facing_dir = Vector3.RIGHT
			player.velocity = Vector3.ZERO
			player.on_ground = true
			cpu.position = Vector3(-4.4, 0, 0)
			cpu.velocity = Vector3.ZERO
			_touch["special"] = true
			_test_flags["phase"] = 1
			_test_time = 0.0
		1:
			_touch["special"] = false
			cpu.position = Vector3(-4.4, 0, 0)
			cpu.velocity = Vector3.ZERO
			cpu.invuln = 0.0
			cpu.ledge_timer = 0.0
			if cpu.percent > 0.0:
				_test_flags["jalapeno"] = true
			if t > 0.8:
				# Final Smash de Mexican Bros: lluvia de tacos.
				cpu.percent = 0.0
				cpu.hitstun = 0.0
				cpu.invuln = 0.0
				player.position = Vector3(-6.2, 0, 0)
				player.velocity = Vector3.ZERO
				player.final_ready = true
				player.special_cooldown = 0.0
				_touch["special"] = true
				_test_flags["phase"] = 2
				_test_time = 0.0
		2:
			_touch["special"] = false
			cpu.position = Vector3(-4.4, 0, 0)
			cpu.invuln = 0.0
			cpu.ledge_timer = 0.0
			if cpu.percent > 0.0:
				_test_flags["final_mexican"] = true
			if t > 2.2:
				# Sidra Man contra Mexican Bros en la taquería.
				start_match("sidra", "mexican")
				_test_flags["stage_mexican"] = current_stage == "mexican"
				player.position = Vector3(-4.0, 0, 0)
				player.facing_dir = Vector3.RIGHT
				player.velocity = Vector3.ZERO
				player.on_ground = true
				cpu.position = Vector3(2.2, 0, 0)
				cpu.velocity = Vector3.ZERO
				_touch["special"] = true
				_test_flags["phase"] = 3
				_test_time = 0.0
		3:
			_touch["special"] = false
			cpu.position = Vector3(2.2, 0, 0)
			cpu.velocity = Vector3.ZERO
			if cpu.percent > 0.0:
				_test_flags["cider"] = true
			if t > 1.6:
				# Final Smash de Sidra Man: géiser.
				cpu.percent = 0.0
				cpu.hitstun = 0.0
				cpu.invuln = 0.0
				cpu.position = Vector3(0.5, 0, 0)
				player.position = Vector3(-2.0, 0, 0)
				player.velocity = Vector3.ZERO
				player.final_ready = true
				player.special_cooldown = 0.0
				_touch["special"] = true
				_test_flags["phase"] = 4
				_test_time = 0.0
		4:
			_touch["special"] = false
			if cpu.percent > 0.0:
				_test_flags["final_sidra"] = true
			if t > 1.2:
				# Arcade: ganar el nivel 1 avanza a otro rival/escenario.
				game_mode = "arcade"
				start_arcade("papita")
				_test_flags["arcade_l1"] = arcade_level == 0 and cpu_char == "banana" \
						and current_stage == "banana"
				cpu.lives = 1
				cpu.position = Vector3(BLAST_RADIUS + 2.0, 2.0, 0)
				_test_flags["phase"] = 5
				_test_time = 0.0
		5:
			if state == "over" and _over_action == "next_level":
				_on_over_primary()
				_test_flags["arcade_advance"] = arcade_level == 1 and cpu_char == "faba" \
						and current_stage == "faba" and state == "fight"
				# Perder ofrece reintentar el mismo nivel.
				player.lives = 1
				player.position = Vector3(-BLAST_RADIUS - 2.0, 2.0, 0)
				_test_flags["phase"] = 6
				_test_time = 0.0
			elif t > 2.0:
				_test_flags["phase"] = 99
		6:
			if state == "over" and _over_action == "retry_level":
				_on_over_primary()
				_test_flags["arcade_retry"] = arcade_level == 1 and state == "fight"
				_test_flags["phase"] = 99
			elif t > 2.0:
				_test_flags["phase"] = 99
		_:
			print("SMASH_NIVELES_TEST jalapeno=", _test_flags.get("jalapeno"),
					" cider=", _test_flags.get("cider"),
					" final_mexican=", _test_flags.get("final_mexican"),
					" final_sidra=", _test_flags.get("final_sidra"),
					" stage_sidra=", _test_flags.get("stage_sidra"),
					" stage_mexican=", _test_flags.get("stage_mexican"),
					" arcade_l1=", _test_flags.get("arcade_l1"),
					" arcade_advance=", _test_flags.get("arcade_advance"),
					" arcade_retry=", _test_flags.get("arcade_retry"),
					" kb_low=", snappedf(float(_test_flags.get("kb_low", 0)), 0.1),
					" kb_mid=", snappedf(float(_test_flags.get("kb_mid", 0)), 0.1),
					" kb_mid_y=", snappedf(float(_test_flags.get("kb_mid_y", 0)), 0.1),
					" kb_high=", snappedf(float(_test_flags.get("kb_high", 0)), 0.1),
					" kb_smash100=", snappedf(float(_test_flags.get("kb_smash", 0)), 0.1))
			get_tree().quit()

func _run_smash64_test(delta: float) -> void:
	# Objetos 64, peligros de escenario, cuenta atrás, jefe y físicas.
	_test_time += delta
	var phase: int = int(_test_flags.get("phase", 0))
	match phase:
		0:
			_begin_versus_countdown("VS", "test")
			_test_flags["countdown_free"] = _versus_timer <= 0.0 and _countdown_timer <= 0.0
			# Porra de pan: coger tocando y pegar fortísimo con GOLPE.
			player.position = Vector3(-6.0, 0, 0)
			player.velocity = Vector3.ZERO
			player.on_ground = true
			player.facing_dir = Vector3.RIGHT
			cpu.position = Vector3(-3.6, 0, 0)
			cpu.velocity = Vector3.ZERO
			cpu.percent = 0.0
			_spawn_item("bat", player.position + Vector3(0, 1.1, 0))
			_update_items(0.016)
			_test_flags["bat_pickup"] = player.held_item == "bat"
			_use_held_item(player, cpu)
			_test_flags["bat_hit"] = cpu.percent >= 18.0
			# Bomba: coger, lanzar y que explote pegando.
			player.held_item = ""
			cpu.percent = 0.0
			cpu.hitstun = 0.0
			cpu.invuln = 0.0
			_spawn_item("bomb", player.position + Vector3(0, 1.1, 0))
			_update_items(0.016)
			_test_flags["bomb_pickup"] = player.held_item == "bomb"
			_use_held_item(player, cpu)
			for i in 90:
				_update_items(0.016)
				if cpu.percent > 0.0:
					break
			_test_flags["bomb_boom"] = cpu.percent >= 16.0
			# Estrella y corazón.
			player.percent = 80.0
			_spawn_item("heart", player.position + Vector3(0, 1.1, 0))
			_update_items(0.016)
			_test_flags["heart"] = player.percent <= 30.0
			_spawn_item("star", player.position + Vector3(0, 1.1, 0))
			_update_items(0.016)
			_test_flags["star"] = player.star_timer > 0.0 and player.invuln > 0.0
			player.star_timer = 0.0
			player.invuln = 0.0
			# Caja: romperla a golpes suelta objeto.
			var before := items.size()
			_spawn_item("crate", player.position + Vector3(1.8, 0.7, 0))
			for i in 3:
				on_attack_swing(player, 9.0, 2.6)
			_test_flags["crate_drop"] = items.size() >= before + 1
			for it in items.duplicate():
				it.node.queue_free()
			items.clear()
			# Jab en combo de 3 y tech.
			player._release_attack(cpu, 0.0)
			var jab1: int = player._jab_stage
			player.attack_cooldown = 0.0
			player._release_attack(cpu, 0.0)
			_test_flags["jab_combo"] = jab1 == 1 and player._jab_stage == 2
			# Barril cañón de Jungle Japes (escenario banana actual).
			start_match("papita", "banana")
			player.position = Vector3(14.8, -2.6, 0)
			player.velocity = Vector3(0, -6, 0)
			_update_stage_hazards(0.016, true)
			_test_flags["cannon"] = player.velocity.y > 12.0 and player.velocity.x < -5.0
			# Vapor de la cazuela.
			start_match("papita", "faba")
			player.position = Vector3(0, 0.5, 0)
			player.velocity = Vector3.ZERO
			player.shielding = false
			_update_stage_hazards(0.1, true)
			_test_flags["steam"] = player.velocity.y > 2.0
			# Fantasma, sombrero móvil y barril rodante existen/funcionan.
			start_match("banana", "papita")
			_test_flags["ghost"] = _ghost_node != null
			var gx: float = _ghost_node.position.x
			_update_stage_hazards(0.5, true)
			_test_flags["ghost_moves"] = absf(_ghost_node.position.x - gx) > 0.5
			start_match("banana", "mexican")
			_test_flags["sombrero"] = _sombrero_node != null and not _dynamic_platform.is_empty()
			var sy: float = _sombrero_node.position.y
			_update_stage_hazards(0.7, true)
			_test_flags["sombrero_moves"] = absf(_sombrero_node.position.y - sy) > 0.05
			start_match("banana", "sidra")
			_barrel_timer = 0.0
			_update_stage_hazards(0.016, true)
			_test_flags["rolling_barrel"] = rolling_barrels.size() == 1
			# Plataforma de reaparición.
			cpu.respawn(Vector3(6.0, 7.5, 0))
			_test_flags["respawn_platform"] = cpu.respawn_platform_timer > 0.0
			# Jefe final tras el último nivel del arcade.
			game_mode = "arcade"
			start_arcade("banana")
			arcade_level = arcade_order.size() - 1
			_start_arcade_level()
			cpu.lives = 1
			cpu.position = Vector3(BLAST_RADIUS + 2.0, 2.0, 0)
			_test_flags["phase"] = 1
			_test_time = 0.0
		1:
			if state == "over" and _over_action == "boss_level":
				_on_over_primary()
				_test_flags["boss"] = _boss_level and cpu.lives == 5 \
						and cpu.display_name == "Super Papita Dorado" and state == "fight"
				_test_flags["phase"] = 99
			elif _test_time > 2.5:
				_test_flags["phase"] = 99
		_:
			print("SMASH64_TEST countdown_free=", _test_flags.get("countdown_free"),
					" bat=", _test_flags.get("bat_pickup"), "/", _test_flags.get("bat_hit"),
					" bomb=", _test_flags.get("bomb_pickup"), "/", _test_flags.get("bomb_boom"),
					" heart=", _test_flags.get("heart"), " star=", _test_flags.get("star"),
					" crate=", _test_flags.get("crate_drop"),
					" jab=", _test_flags.get("jab_combo"),
					" cannon=", _test_flags.get("cannon"),
					" steam=", _test_flags.get("steam"),
					" ghost=", _test_flags.get("ghost"), "/", _test_flags.get("ghost_moves"),
					" sombrero=", _test_flags.get("sombrero"), "/", _test_flags.get("sombrero_moves"),
					" barrel=", _test_flags.get("rolling_barrel"),
					" respawn_plat=", _test_flags.get("respawn_platform"),
					" boss=", _test_flags.get("boss"))
			get_tree().quit()
