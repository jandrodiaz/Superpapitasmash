extends Node3D
## Super Papita Smash — peleas 3D estilo Smash Bros con la Patrulla Cítrica.
## Todo el escenario, la cámara, el HUD y los menús se construyen por código;
## los luchadores viven en fighter.gd y los proyectiles en projectile.gd.

const FighterScript := preload("res://scripts/fighter.gd")
const ProjectileScript := preload("res://scripts/projectile.gd")

const BLAST_X := 15.5
const BLAST_Y_LOW := -9.0
const BLAST_Y_HIGH := 17.0

# Plataformas jugables: {x1, x2, top}. La principal y tres flotantes.
var platforms: Array = [
	{"x1": -8.0, "x2": 8.0, "top": 0.0},
	{"x1": -7.2, "x2": -3.2, "top": 2.7},
	{"x1": 3.2, "x2": 7.2, "top": 2.7},
	{"x1": -2.1, "x2": 2.1, "top": 5.2},
]

var player: Node3D
var cpu: Node3D
var fighters: Array = []
var projectiles: Array = []
var sparks: Array = []
var camera: Camera3D
var state := "menu" # menu, fight, over
var player_char := "banana"

# IA
var _ai_dir := 0.0
var _ai_jump := false
var _ai_attack := false
var _ai_special := false
var _ai_timer := 0.0

# Entrada táctil y detección de pulsaciones
var _touch := {"left": false, "right": false, "jump": false, "attack": false, "special": false}
var _prev_jump := false
var _prev_attack := false
var _prev_special := false

# HUD y menús
var _hud_player: Label
var _hud_cpu: Label
var _banner: Label
var _menu_layer: CanvasLayer
var _over_layer: CanvasLayer
var _over_title: Label
var _banner_timer := 0.0
var _screenshot_mode := false
var _screenshot_time := 0.0


func _ready() -> void:
	_build_environment()
	_build_stage()
	_build_camera()
	_build_hud()
	_build_touch_controls()
	_build_menus()
	# Luchadores de muestra tras el menú, en pose.
	_create_fighters("banana")
	state = "menu"
	if "--smash-screenshot" in OS.get_cmdline_user_args():
		_screenshot_mode = true
		start_match("banana")


# ------------------------------------------------------------ construcción --

func _mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.8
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
	mesh.radial_segments = 20
	mesh.rings = 12
	mi.mesh = mesh
	mi.position = pos
	mi.scale = scl
	mi.material_override = _mat(color)
	parent.add_child(mi)
	return mi


func _build_environment() -> void:
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.42, 0.72, 0.95)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.75, 0.82, 0.95)
	env.ambient_light_energy = 0.85
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48.0, -32.0, 0.0)
	sun.light_energy = 1.25
	sun.shadow_enabled = true
	add_child(sun)


func _build_stage() -> void:
	var stage := Node3D.new()
	add_child(stage)
	var grass := Color(0.32, 0.72, 0.3)
	var grass_dark := Color(0.24, 0.58, 0.25)
	var dirt := Color(0.5, 0.34, 0.2)
	var rock := Color(0.45, 0.42, 0.48)
	var wood := Color(0.62, 0.42, 0.24)
	var wood_dark := Color(0.48, 0.31, 0.17)

	# Isla principal: césped, tierra y cono de roca flotante.
	_add_box(stage, Vector3(16.4, 0.55, 4.4), Vector3(0, -0.28, 0), grass)
	_add_box(stage, Vector3(15.6, 0.8, 3.8), Vector3(0, -0.95, 0), dirt)
	var cone := MeshInstance3D.new()
	var cone_mesh := CylinderMesh.new()
	cone_mesh.top_radius = 5.6
	cone_mesh.bottom_radius = 0.4
	cone_mesh.height = 5.2
	cone_mesh.radial_segments = 9
	cone.mesh = cone_mesh
	cone.position = Vector3(0, -3.9, 0)
	cone.scale = Vector3(1.35, 1.0, 0.55)
	cone.material_override = _mat(rock)
	stage.add_child(cone)
	# Borde claro para leer bien el límite de la plataforma.
	_add_box(stage, Vector3(16.4, 0.1, 0.18), Vector3(0, -0.02, 2.16), Color(0.95, 0.95, 0.8))

	# Plataformas laterales y superior, de madera con hierba encima.
	for p in platforms.slice(1):
		var w: float = p.x2 - p.x1
		var cx: float = (p.x1 + p.x2) * 0.5
		_add_box(stage, Vector3(w + 0.3, 0.32, 2.6), Vector3(cx, p.top - 0.18, 0), wood)
		_add_box(stage, Vector3(w + 0.34, 0.14, 2.7), Vector3(cx, p.top - 0.05, 0), grass_dark)
		for s in [-1.0, 1.0]:
			_add_box(stage, Vector3(0.22, 0.5, 2.2), Vector3(cx + s * (w * 0.5 - 0.2), p.top - 0.55, 0), wood_dark)

	# Detalles: flores, piedras, un árbol de naranjas (¡Patrulla Cítrica!).
	var rng := RandomNumberGenerator.new()
	rng.seed = 12345
	for i in 26:
		var x := rng.randf_range(-7.8, 7.8)
		var z := rng.randf_range(-1.9, 1.9)
		var flower_color: Color = [Color(1, 0.45, 0.55), Color(1, 0.85, 0.3),
				Color(0.95, 0.95, 1), Color(0.75, 0.5, 1)][i % 4]
		_add_sphere(stage, 0.09, Vector3(x, 0.1, z), flower_color)
	for i in 7:
		_add_sphere(stage, rng.randf_range(0.18, 0.4),
				Vector3(rng.randf_range(-7.5, 7.5), 0.08, rng.randf_range(-1.8, -1.2)), rock,
				Vector3(1, 0.65, 1))
	_build_orange_tree(stage, Vector3(-6.9, 0, -1.55))
	_build_orange_tree(stage, Vector3(6.9, 0, -1.55))

	# Fondo: montañas, nubes y sol de pega.
	for i in 6:
		var mountain := MeshInstance3D.new()
		var mm := CylinderMesh.new()
		mm.top_radius = 0.1
		mm.bottom_radius = randf_range(4.0, 7.0)
		mm.height = randf_range(6.0, 10.0)
		mm.radial_segments = 7
		mountain.mesh = mm
		mountain.position = Vector3(-26.0 + i * 10.5, 1.5, -22.0 - (i % 2) * 5.0)
		mountain.material_override = _mat(Color(0.35, 0.55, 0.72))
		stage.add_child(mountain)
	for i in 9:
		var cloud := Node3D.new()
		cloud.position = Vector3(randf_range(-24.0, 24.0), randf_range(7.0, 13.0),
				randf_range(-18.0, -10.0))
		stage.add_child(cloud)
		for j in 4:
			_add_sphere(cloud, randf_range(0.9, 1.7),
					Vector3(j * 1.25 - 1.8, randf_range(-0.2, 0.35), 0), Color(1, 1, 1),
					Vector3(1.25, 0.62, 0.8))
	_add_sphere(stage, 2.1, Vector3(17.5, 11.5, -24), Color(1.0, 0.88, 0.4))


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
	for i in 9:
		var a := rng.randf_range(0.0, TAU)
		var y := rng.randf_range(1.55, 2.6)
		_add_sphere(parent, 0.14, base + Vector3(cos(a) * 0.95, y, sin(a) * 0.7 + 0.35),
				Color(1.0, 0.55, 0.1))


func _build_camera() -> void:
	camera = Camera3D.new()
	camera.position = Vector3(0, 3.4, 25.0)
	camera.fov = 46.0
	add_child(camera)
	camera.look_at(Vector3(0, 2.4, 0), Vector3.UP)


func _create_fighters(p_player_char: String) -> void:
	for f in fighters:
		f.queue_free()
	fighters.clear()
	for p in projectiles:
		p.queue_free()
	projectiles.clear()

	player_char = p_player_char
	var cpu_char := "faba" if p_player_char == "banana" else "banana"
	player = FighterScript.new()
	player.setup(player_char, platforms, self)
	add_child(player)
	player.reset_for_match(Vector3(-3.5, 0.0, 0), 1)
	cpu = FighterScript.new()
	cpu.setup(cpu_char, platforms, self)
	add_child(cpu)
	cpu.reset_for_match(Vector3(3.5, 0.0, 0), -1)
	fighters = [player, cpu]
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
	return l


func _build_hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	_hud_player = _label("", 38)
	_hud_player.position = Vector2(300, 606)
	_hud_player.size = Vector2(270, 104)
	layer.add_child(_hud_player)
	_hud_cpu = _label("", 38)
	_hud_cpu.position = Vector2(580, 606)
	_hud_cpu.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_hud_cpu.size = Vector2(270, 104)
	layer.add_child(_hud_cpu)
	_banner = _label("", 84, Color(1.0, 0.9, 0.3))
	_banner.set_anchors_preset(Control.PRESET_CENTER)
	_banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_banner.position = Vector2(-400, -220)
	_banner.size = Vector2(800, 120)
	layer.add_child(_banner)


func _update_hud() -> void:
	if player == null or cpu == null:
		return
	_hud_player.text = "%s\n%d%%   %s" % [player.display_name, int(player.percent),
			"●".repeat(maxi(player.lives, 0))]
	_hud_player.add_theme_color_override("font_color",
			Color.WHITE.lerp(Color(1, 0.25, 0.2), clampf(player.percent / 130.0, 0.0, 1.0)))
	_hud_cpu.text = "%s\n%d%%   %s" % [cpu.display_name, int(cpu.percent),
			"●".repeat(maxi(cpu.lives, 0))]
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
	add_child(_menu_layer)
	var title := _label("SUPER PAPITA SMASH", 76, Color(1.0, 0.88, 0.25))
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.set_anchors_preset(Control.PRESET_CENTER_TOP)
	title.position = Vector2(-500, 36)
	title.size = Vector2(1000, 100)
	_menu_layer.add_child(title)
	var subtitle := _label("Patrulla Cítrica: elige tu luchador", 34)
	subtitle.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	subtitle.set_anchors_preset(Control.PRESET_CENTER_TOP)
	subtitle.position = Vector2(-500, 138)
	subtitle.size = Vector2(1000, 50)
	_menu_layer.add_child(subtitle)

	var btn_banana := _styled_button("🍌  Superbanana", 36)
	btn_banana.set_anchors_preset(Control.PRESET_CENTER)
	btn_banana.position = Vector2(-470, 120)
	btn_banana.size = Vector2(420, 84)
	btn_banana.pressed.connect(func() -> void: start_match("banana"))
	_menu_layer.add_child(btn_banana)
	var btn_faba := _styled_button("🫘  Fabio la Faba", 36)
	btn_faba.set_anchors_preset(Control.PRESET_CENTER)
	btn_faba.position = Vector2(50, 120)
	btn_faba.size = Vector2(420, 84)
	btn_faba.pressed.connect(func() -> void: start_match("faba"))
	_menu_layer.add_child(btn_faba)

	var help := _label("Mover: A/D o flechas · Saltar: W, ↑ o Espacio (doble salto) · " +
			"Golpe: J · Especial: K\nEcha al rival del escenario: cuanto más % tenga, " +
			"más lejos saldrá despedido. 3 vidas.", 24, Color(0.92, 0.96, 1.0))
	help.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	help.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	help.position = Vector2(-560, -108)
	help.size = Vector2(1120, 80)
	_menu_layer.add_child(help)

	_over_layer = CanvasLayer.new()
	_over_layer.visible = false
	add_child(_over_layer)
	_over_title = _label("", 72, Color(1.0, 0.88, 0.25))
	_over_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_over_title.set_anchors_preset(Control.PRESET_CENTER)
	_over_title.position = Vector2(-550, -190)
	_over_title.size = Vector2(1100, 110)
	_over_layer.add_child(_over_title)
	var btn_rematch := _styled_button("Revancha", 36)
	btn_rematch.set_anchors_preset(Control.PRESET_CENTER)
	btn_rematch.position = Vector2(-430, 30)
	btn_rematch.size = Vector2(400, 84)
	btn_rematch.pressed.connect(func() -> void: start_match(player_char))
	_over_layer.add_child(btn_rematch)
	var btn_change := _styled_button("Cambiar luchador", 36)
	btn_change.set_anchors_preset(Control.PRESET_CENTER)
	btn_change.position = Vector2(30, 30)
	btn_change.size = Vector2(400, 84)
	btn_change.pressed.connect(_back_to_menu)
	_over_layer.add_child(btn_change)


func _build_touch_controls() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	var defs := [
		["left", "◀", Vector2(24, -150), Control.PRESET_BOTTOM_LEFT],
		["right", "▶", Vector2(150, -150), Control.PRESET_BOTTOM_LEFT],
		["jump", "SALTO", Vector2(-390, -150), Control.PRESET_BOTTOM_RIGHT],
		["attack", "GOLPE", Vector2(-262, -150), Control.PRESET_BOTTOM_RIGHT],
		["special", "ESPECIAL", Vector2(-134, -150), Control.PRESET_BOTTOM_RIGHT],
	]
	for d in defs:
		var b := _styled_button(d[1], 26)
		b.modulate = Color(1, 1, 1, 0.55)
		b.set_anchors_preset(d[3])
		b.position = d[2]
		b.size = Vector2(118, 118)
		var key: String = d[0]
		b.button_down.connect(func() -> void: _touch[key] = true)
		b.button_up.connect(func() -> void: _touch[key] = false)
		layer.add_child(b)


func _back_to_menu() -> void:
	_over_layer.visible = false
	_menu_layer.visible = true
	_create_fighters(player_char)
	state = "menu"


func start_match(p_player_char: String) -> void:
	_menu_layer.visible = false
	_over_layer.visible = false
	_create_fighters(p_player_char)
	state = "fight"
	_show_banner("¡A LUCHAR!", 1.2)


# ------------------------------------------------------------------- juego --

func _physics_process(delta: float) -> void:
	if _banner_timer > 0.0:
		_banner_timer -= delta
		if _banner_timer <= 0.0:
			_banner.text = ""
	if state != "fight":
		_update_camera(delta)
		return

	var input := _read_player_input()
	player.step(delta, input.dir, input.jump, input.attack, input.special, cpu)
	_update_ai(delta)
	cpu.step(delta, _ai_dir, _ai_jump, _ai_attack, _ai_special, player)
	_ai_jump = false
	_ai_attack = false
	_ai_special = false

	for p in projectiles.duplicate():
		if not p.step(delta):
			projectiles.erase(p)
			p.queue_free()
	for s in sparks.duplicate():
		s.life -= delta
		s.node.scale = Vector3.ONE * (1.0 + (0.28 - s.life) * 6.0)
		if s.life <= 0.0:
			sparks.erase(s)
			s.node.queue_free()

	_check_blast_zones(player)
	_check_blast_zones(cpu)
	_update_hud()
	_update_camera(delta)

	if _screenshot_mode:
		_screenshot_time += delta
		# En modo captura el jugador también se mueve un poco, para la foto.
		if _screenshot_time > 1.6:
			_screenshot_mode = false
			await RenderingServer.frame_post_draw
			var img := get_viewport().get_texture().get_image()
			img.save_png(OS.get_environment("HOME") + "/workspace/smash-captura.png")
			get_tree().quit()


func _read_player_input() -> Dictionary:
	var dir := 0.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT) or _touch.left:
		dir -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT) or _touch.right:
		dir += 1.0
	var axis := Input.get_joy_axis(0, JOY_AXIS_LEFT_X)
	if absf(axis) > 0.35:
		dir = signf(axis)
	var jump_now: bool = Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP) \
			or Input.is_key_pressed(KEY_SPACE) or _touch.jump \
			or Input.is_joy_button_pressed(0, JOY_BUTTON_A)
	var attack_now: bool = Input.is_key_pressed(KEY_J) or Input.is_key_pressed(KEY_Z) \
			or _touch.attack or Input.is_joy_button_pressed(0, JOY_BUTTON_X)
	var special_now: bool = Input.is_key_pressed(KEY_K) or Input.is_key_pressed(KEY_X) \
			or _touch.special or Input.is_joy_button_pressed(0, JOY_BUTTON_B)
	var result := {
		"dir": dir,
		"jump": jump_now and not _prev_jump,
		"attack": attack_now and not _prev_attack,
		"special": special_now and not _prev_special,
	}
	_prev_jump = jump_now
	_prev_attack = attack_now
	_prev_special = special_now
	return result


func _update_ai(delta: float) -> void:
	_ai_timer -= delta
	if _ai_timer > 0.0 or cpu.respawn_timer > 0.0:
		return
	_ai_timer = 0.16
	var dx: float = player.position.x - cpu.position.x
	var dy: float = player.position.y - cpu.position.y
	var offstage := absf(cpu.position.x) > 8.2 or cpu.position.y < -1.5

	if offstage:
		# Volver al escenario como sea.
		_ai_dir = -signf(cpu.position.x)
		if cpu.velocity.y < 1.0 and cpu.jumps_left > 0:
			_ai_jump = true
		return

	if absf(dx) > 1.45:
		_ai_dir = signf(dx)
	else:
		_ai_dir = 0.0
		cpu.facing = 1 if dx >= 0.0 else -1
		if randf() < 0.75:
			_ai_attack = true
	if dy > 1.8 and absf(dx) < 3.2 and cpu.on_ground and randf() < 0.8:
		_ai_jump = true
	elif not cpu.on_ground and dy > 2.6 and cpu.jumps_left > 0 and randf() < 0.5:
		_ai_jump = true
	if absf(dx) > 3.0 and absf(dx) < 8.0 and absf(dy) < 2.2 and randf() < 0.4:
		_ai_special = true
	if randf() < 0.05:
		_ai_jump = true # saltito de vez en cuando, que se note vivo


func _check_blast_zones(f: Node3D) -> void:
	if state != "fight" or f.respawn_timer > 0.0 or f.dead:
		return
	var out: bool = absf(f.position.x) > BLAST_X or f.position.y < BLAST_Y_LOW \
			or f.position.y > BLAST_Y_HIGH
	if not out:
		return
	f.lives -= 1
	spawn_hit_spark(Vector3(clampf(f.position.x, -13.0, 13.0),
			clampf(f.position.y, -6.0, 12.0), 0.5), f.accent)
	if f.lives <= 0:
		f.dead = true
		f.visible = false
		_end_match(cpu if f == player else player)
	else:
		f.respawn_timer = 1.1
		f.velocity = Vector3.ZERO
		# Reaparece sobre la plataforma superior tras la pausa (ver _process).
		f.set_meta("respawn_at", Time.get_ticks_msec() + 1100)
		_show_banner("¡%s pierde una vida!" % f.display_name, 1.2)
	_update_hud()


func _process(_delta: float) -> void:
	# Reapariciones programadas.
	for f in fighters:
		if f.has_meta("respawn_at") and Time.get_ticks_msec() >= int(f.get_meta("respawn_at")):
			f.remove_meta("respawn_at")
			if not f.dead:
				f.respawn(Vector3(-2.5 if f == player else 2.5, 7.5, 0))


func _end_match(winner: Node3D) -> void:
	state = "over"
	_over_title.text = "¡GANA %s!" % winner.display_name.to_upper()
	_over_layer.visible = true
	_show_banner("", 0.0)


func spawn_projectile(owner_fighter: Node3D, target: Node3D) -> void:
	var p := ProjectileScript.new()
	var kind := "boomerang" if owner_fighter.char_id == "banana" else "faba"
	p.setup(kind, owner_fighter, target)
	add_child(p)
	projectiles.append(p)


func spawn_hit_spark(pos: Vector3, color: Color) -> void:
	var node := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = 0.42
	mesh.height = 0.84
	mesh.radial_segments = 12
	mesh.rings = 8
	node.mesh = mesh
	node.position = pos
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(color.r, color.g, color.b, 0.75)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	node.material_override = m
	add_child(node)
	sparks.append({"node": node, "life": 0.28})


func _update_camera(delta: float) -> void:
	if player == null or cpu == null:
		return
	var mid: Vector3 = (player.position + cpu.position) * 0.5
	var separation: float = player.position.distance_to(cpu.position)
	var target := Vector3(
		clampf(mid.x * 0.55, -5.5, 5.5),
		clampf(2.6 + mid.y * 0.35, 2.4, 6.5),
		clampf(19.0 + separation * 0.85, 20.0, 31.0))
	camera.position = camera.position.lerp(target, minf(1.0, delta * 4.5))
	camera.look_at(Vector3(camera.position.x * 0.9, camera.position.y - 0.9, 0), Vector3.UP)
