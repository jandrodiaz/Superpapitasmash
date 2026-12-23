extends Node3D
## Un luchador de la Patrulla Cítrica, modelado solo con primitivas 3D.
## El origen del nodo está en los pies. El movimiento es manual (plataformas
## de un solo sentido) para que el control estilo Smash sea predecible.

const GRAVITY := 32.0
const MOVE_SPEED := 7.5
const JUMP_VEL := 13.5
const DOUBLE_JUMP_VEL := 12.0
const MAX_FALL := 22.0

var char_id := "banana" # "banana", "faba" o "papita"
var display_name := "Superbanana"
var accent := Color(1.0, 0.85, 0.15)
var percent := 0.0
var lives := 3
var velocity := Vector3.ZERO
var facing := 1 # compatibilidad: signo X de facing_dir
var facing_dir := Vector3.RIGHT # dirección 3D a la que mira (horizontal)
var on_ground := false
var jumps_left := 2
var hitstun := 0.0
var attack_cooldown := 0.0
var special_cooldown := 0.0
var invuln := 0.0
var respawn_timer := 0.0
var dead := false

var platforms: Array = [] # diccionarios {center: Vector2(x,z), radius, top}
var game: Node = null # referencia a main.gd, para proyectiles y efectos

var model: Node3D
var arm_r: Node3D
var arm_l: Node3D
var body_root: Node3D
var _attack_anim := 0.0
var _special_anim := 0.0
var _walk_time := 0.0
var _flash := 0.0
var _squash := 0.0
var _was_ground := false
var _dust_timer := 0.0
var _shadow_blob: MeshInstance3D
var _cape: MeshInstance3D
var leg_r: Node3D
var leg_l: Node3D
var _roll_timer := 0.0
var _roll_dir := Vector3.RIGHT
var _roll_hit_done := false


func setup(p_char_id: String, p_platforms: Array, p_game: Node) -> void:
	char_id = p_char_id
	platforms = p_platforms
	game = p_game
	if char_id == "banana":
		display_name = "Superbanana"
		accent = Color(1.0, 0.82, 0.1)
	elif char_id == "papita":
		display_name = "Super Papita"
		accent = Color(0.14, 0.15, 0.62) # azul tinta del dibujo original
	else:
		display_name = "Fabio la Faba"
		accent = Color(0.55, 0.85, 0.35)
	_build_model()
	_build_name_label()


func reset_for_match(spawn: Vector3, p_facing: int) -> void:
	position = spawn
	facing = p_facing
	facing_dir = Vector3(float(p_facing), 0, 0)
	percent = 0.0
	lives = 3
	velocity = Vector3.ZERO
	hitstun = 0.0
	attack_cooldown = 0.0
	special_cooldown = 0.0
	invuln = 0.0
	respawn_timer = 0.0
	dead = false
	_roll_timer = 0.0
	visible = true
	jumps_left = 2
	on_ground = false


func respawn(spawn: Vector3) -> void:
	position = spawn
	percent = 0.0
	velocity = Vector3.ZERO
	hitstun = 0.0
	invuln = 2.0
	respawn_timer = 0.0
	jumps_left = 2
	on_ground = false
	_roll_timer = 0.0
	visible = true


## Avanza un paso de física. move_dir: dirección 3D deseada en XZ
## (magnitud 0..1, ya relativa a la cámara). Lucha 3D, no en línea.
func step(delta: float, move_dir: Vector3, jump_pressed: bool,
		attack_pressed: bool, special_pressed: bool, opponent: Node3D) -> void:
	attack_cooldown = maxf(0.0, attack_cooldown - delta)
	special_cooldown = maxf(0.0, special_cooldown - delta)
	invuln = maxf(0.0, invuln - delta)
	_attack_anim = maxf(0.0, _attack_anim - delta)
	_special_anim = maxf(0.0, _special_anim - delta)
	_flash = maxf(0.0, _flash - delta)

	if respawn_timer > 0.0:
		respawn_timer -= delta
		visible = false
		return
	visible = true

	# Rodada-patata de Super Papita: avanza rodando y arrolla al rival.
	if _roll_timer > 0.0:
		_roll_timer -= delta
		velocity.x = _roll_dir.x * 13.5
		velocity.z = _roll_dir.z * 13.5
		if game != null and game.has_method("spawn_dust"):
			game.spawn_dust(position, 0.8)
		if opponent != null and not _roll_hit_done:
			var to_o: Vector3 = opponent.position - position
			to_o.y = 0.0
			if to_o.length() < 1.7 and absf(opponent.position.y - position.y) < 1.9:
				if opponent.take_hit(10.0, _roll_dir, 1.2):
					_roll_hit_done = true
	var controlled := hitstun <= 0.0 and _roll_timer <= 0.0
	hitstun = maxf(0.0, hitstun - delta)
	move_dir.y = 0.0
	if move_dir.length() > 1.0:
		move_dir = move_dir.normalized()

	if controlled:
		if move_dir.length() > 0.08:
			# Se encara hacia donde se mueve; al atacar, hacia el rival si está cerca.
			facing_dir = facing_dir.slerp(move_dir.normalized(), minf(1.0, delta * 16.0)).normalized()
			facing = 1 if facing_dir.x >= 0.0 else -1
		var target_v := move_dir * MOVE_SPEED
		var accel := 60.0 if on_ground else 26.0
		velocity.x = move_toward(velocity.x, target_v.x, accel * delta)
		velocity.z = move_toward(velocity.z, target_v.z, accel * delta)
		if jump_pressed and jumps_left > 0:
			velocity.y = JUMP_VEL if on_ground else DOUBLE_JUMP_VEL
			jumps_left -= 1
			on_ground = false
		if attack_pressed:
			_try_attack(opponent)
		if special_pressed:
			_try_special(opponent)
	elif on_ground:
		velocity.x = move_toward(velocity.x, 0.0, 40.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 40.0 * delta)

	velocity.y = maxf(velocity.y - GRAVITY * delta, -MAX_FALL)
	var prev_y := position.y
	position += velocity * delta

	# Aterrizaje en arena/plataformas circulares de un solo sentido (solo cayendo).
	var landed := false
	if velocity.y <= 0.0:
		for p in platforms:
			var c: Vector2 = p.center
			if Vector2(position.x, position.z).distance_to(c) <= p.radius + 0.25:
				if prev_y >= p.top - 0.02 and position.y <= p.top:
					position.y = p.top
					velocity.y = 0.0
					landed = true
					break
	if landed:
		on_ground = true
		jumps_left = 2
	elif on_ground:
		var supported := false
		for p in platforms:
			var c2: Vector2 = p.center
			if absf(position.y - p.top) < 0.05 and \
					Vector2(position.x, position.z).distance_to(c2) <= p.radius + 0.25:
				supported = true
				break
		on_ground = supported
		if not supported and jumps_left == 2:
			jumps_left = 1

	if on_ground and not _was_ground and velocity.y <= 0.0:
		_squash = 0.16
		if game != null and game.has_method("spawn_dust"):
			game.spawn_dust(position, 1.0)
	_was_ground = on_ground
	var hspeed := Vector2(velocity.x, velocity.z).length()
	if on_ground and hspeed > 4.5:
		_dust_timer -= delta
		if _dust_timer <= 0.0:
			_dust_timer = 0.16
			if game != null and game.has_method("spawn_dust"):
				game.spawn_dust(position - Vector3(velocity.x, 0, velocity.z).normalized() * 0.35, 0.55)
	_animate(delta, move_dir if controlled else Vector3.ZERO)


func _try_attack(opponent: Node3D) -> void:
	if attack_cooldown > 0.0:
		return
	attack_cooldown = 0.38
	_attack_anim = 0.22
	if opponent == null:
		return
	var to_opp: Vector3 = opponent.position - position
	var dy := to_opp.y
	to_opp.y = 0.0
	var dist := to_opp.length()
	var reach := 2.25 if char_id == "papita" else 2.0 # cabezazo de patata
	if dist < reach and absf(dy) < 1.8:
		var dir3 := to_opp.normalized() if dist > 0.05 else facing_dir
		# Golpea hacia donde mira (o a bocajarro en cualquier dirección).
		if dist < 0.85 or dir3.dot(facing_dir) > 0.25:
			facing_dir = dir3
			facing = 1 if dir3.x >= 0.0 else -1
			if char_id == "papita":
				opponent.take_hit(8.0, dir3, 1.08)
			else:
				opponent.take_hit(7.0, dir3, 1.0)


func _try_special(opponent: Node3D) -> void:
	if special_cooldown > 0.0 or game == null:
		return
	if char_id == "papita":
		# ¡Rodada patata! Se encoge y rueda hacia donde mira arrollando.
		special_cooldown = 1.5
		_special_anim = 0.62
		_roll_timer = 0.62
		_roll_hit_done = false
		_roll_dir = facing_dir
		if opponent != null:
			var to_o: Vector3 = opponent.position - position
			to_o.y = 0.0
			if to_o.length() > 0.05 and to_o.length() < 7.0:
				_roll_dir = to_o.normalized()
				facing_dir = _roll_dir
				facing = 1 if _roll_dir.x >= 0.0 else -1
		velocity.y = maxf(velocity.y, 2.2) # pequeño bote al arrancar a rodar
		return
	special_cooldown = 1.15
	_special_anim = 0.35
	game.spawn_projectile(self, opponent)


## Recibe un golpe: sube el porcentaje y sale despedido tanto más lejos
## cuanto mayor sea el porcentaje acumulado. Devuelve true si impactó.
func take_hit(damage: float, dir: Vector3, knock_scale: float) -> bool:
	if invuln > 0.0 or respawn_timer > 0.0 or dead:
		return false
	percent += damage
	var kb := (5.0 + percent * 0.17) * knock_scale
	var d := dir
	d.y = 0.0
	d = d.normalized() if d.length() > 0.05 else Vector3.RIGHT
	velocity.x = d.x * kb
	velocity.z = d.z * kb
	velocity.y = (4.5 + percent * 0.115) * knock_scale
	hitstun = minf(0.22 + percent * 0.0045, 0.85)
	_roll_timer = 0.0
	on_ground = false
	jumps_left = mini(jumps_left, 1)
	_flash = 0.18
	if game != null:
		game.spawn_hit_spark(position + Vector3(0.0, 1.1, 0.0), accent)
	return true


func _animate(delta: float, move_dir: Vector3) -> void:
	if model == null:
		return
	# Orientación 3D: el modelo mira hacia +Z, así que giramos a facing_dir.
	var target_rot := atan2(facing_dir.x, facing_dir.z)
	model.rotation.y = lerp_angle(model.rotation.y, target_rot, minf(1.0, delta * 14.0))

	var hspeed := Vector2(velocity.x, velocity.z).length()
	var moving := on_ground and hspeed > 0.6
	if moving:
		_walk_time += delta * 11.0
	var bob := absf(sin(_walk_time)) * 0.1 if moving else sin(Time.get_ticks_msec() * 0.003) * 0.035
	body_root.position.y = bob
	body_root.position.z = 0.0
	_squash = maxf(0.0, _squash - delta)
	var squash_k := sin(clampf(_squash / 0.16, 0.0, 1.0) * PI) * 0.22
	var stretch := clampf(absf(velocity.y) * 0.008, 0.0, 0.14) if not on_ground else 0.0
	body_root.scale = Vector3(1.0 + squash_k - stretch * 0.5, 1.0 - squash_k + stretch, 1.0 + squash_k * 0.6)
	body_root.rotation.x = lerpf(body_root.rotation.x, clampf(hspeed * 0.02, 0.0, 0.18), minf(1.0, delta * 10.0))
	if char_id == "papita" and _attack_anim > 0.0:
		# Cabezazo: todo el cuerpo de patata se lanza hacia delante.
		var ht := 1.0 - _attack_anim / 0.22
		body_root.rotation.x = sin(ht * PI) * 0.5
		body_root.position.z = sin(ht * PI) * 0.35
	if _roll_timer > 0.0:
		# Rodando como una patata: giro completo y cuerpo encogido.
		var rt := 1.0 - _roll_timer / 0.62
		body_root.rotation.x = -rt * TAU * 1.6
		body_root.position.y = -0.25 + absf(sin(rt * PI * 3.0)) * 0.12
		body_root.scale = Vector3(0.92, 0.92, 0.92)
	elif char_id == "papita":
		body_root.rotation.z = sin(_walk_time) * 0.06 if moving else 0.0
	if leg_r != null and leg_l != null:
		var leg_swing := sin(_walk_time) * 0.85 if moving else 0.0
		if not on_ground and hitstun <= 0.0:
			leg_swing = 0.45
		if _roll_timer > 0.0:
			leg_swing = 1.2
		leg_r.rotation.x = leg_swing
		leg_l.rotation.x = -leg_swing
	if _cape != null:
		_cape.rotation.x = 0.16 + sin(Time.get_ticks_msec() * 0.006) * 0.12 + clampf(hspeed * 0.03, 0.0, 0.35)
	if _shadow_blob != null:
		var ground_y := -50.0
		for p in platforms:
			var c: Vector2 = p.center
			if Vector2(position.x, position.z).distance_to(c) <= p.radius + 0.25 and p.top <= position.y + 0.05:
				ground_y = maxf(ground_y, p.top)
		if ground_y > -49.0:
			_shadow_blob.visible = true
			_shadow_blob.position = Vector3(0, ground_y - position.y + 0.03, 0)
			var h := clampf(position.y - ground_y, 0.0, 6.0)
			var sc := clampf(1.0 - h * 0.09, 0.45, 1.0)
			_shadow_blob.scale = Vector3(sc, 0.12, sc)
		else:
			_shadow_blob.visible = false

	# Brazos: balanceo al andar, puñetazo al atacar, lanzamiento en el especial.
	var swing := sin(_walk_time) * 0.7 if moving else 0.12
	var arm_r_rot := swing
	var arm_l_rot := -swing
	if _attack_anim > 0.0:
		var t := 1.0 - _attack_anim / 0.22
		arm_r_rot = -sin(t * PI) * 1.9 # puñetazo hacia delante
	if _special_anim > 0.0:
		var t2 := 1.0 - _special_anim / 0.35
		arm_r_rot = -sin(t2 * PI) * 2.6 # lanzamiento por encima de la cabeza
		arm_l_rot = sin(t2 * PI) * 0.8
	if not on_ground and hitstun <= 0.0:
		arm_r_rot = -0.7
		arm_l_rot = 0.7
	if hitstun > 0.0:
		arm_r_rot = -2.4
		arm_l_rot = 2.4
	arm_r.rotation.x = arm_r_rot
	arm_l.rotation.x = arm_l_rot

	# Parpadeo de invulnerabilidad y "pop" al recibir un golpe.
	if invuln > 0.0:
		model.visible = int(Time.get_ticks_msec() / 110) % 2 == 0
	else:
		model.visible = true
	var pop := 1.3 + _flash * 0.9
	model.scale = Vector3.ONE * pop


# ---------------------------------------------------------------- modelos --

func _mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.65
	return m


func _add(parent: Node3D, mesh: Mesh, pos: Vector3, color: Color,
		rot := Vector3.ZERO, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.rotation = rot
	mi.scale = scl
	mi.material_override = _mat(color)
	parent.add_child(mi)
	return mi


func _sphere(r: float) -> SphereMesh:
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 20
	s.rings = 14
	return s


func _box(size: Vector3) -> BoxMesh:
	var b := BoxMesh.new()
	b.size = size
	return b


func _capsule(r: float, h: float) -> CapsuleMesh:
	var c := CapsuleMesh.new()
	c.radius = r
	c.height = h
	c.radial_segments = 14
	return c


func _cylinder(r_top: float, r_bottom: float, h: float) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.top_radius = r_top
	c.bottom_radius = r_bottom
	c.height = h
	c.radial_segments = 18
	return c


func _torus(inner: float, outer: float) -> TorusMesh:
	var t := TorusMesh.new()
	t.inner_radius = inner
	t.outer_radius = outer
	t.rings = 24
	t.ring_segments = 10
	return t


func _build_name_label() -> void:
	var label := Label3D.new()
	label.text = display_name
	label.font_size = 72
	label.pixel_size = 0.0085
	label.position = Vector3(0.0, 2.55, 0.0)
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.modulate = Color.WHITE
	label.outline_size = 14
	label.outline_modulate = Color(0.08, 0.08, 0.2, 0.9)
	add_child(label)


func _build_model() -> void:
	_shadow_blob = MeshInstance3D.new()
	var blob_mesh := SphereMesh.new()
	blob_mesh.radius = 0.62
	blob_mesh.height = 1.24
	blob_mesh.radial_segments = 20
	blob_mesh.rings = 10
	_shadow_blob.mesh = blob_mesh
	var blob_mat := StandardMaterial3D.new()
	blob_mat.albedo_color = Color(0.05, 0.12, 0.05, 0.42)
	blob_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	blob_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_shadow_blob.material_override = blob_mat
	_shadow_blob.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_shadow_blob)
	model = Node3D.new()
	add_child(model)
	body_root = Node3D.new()
	model.add_child(body_root)
	if char_id == "banana":
		_build_banana(body_root)
	elif char_id == "papita":
		_build_papita(body_root)
	else:
		_build_faba(body_root)


func _build_arms(parent: Node3D, sleeve: Color, glove: Color, y: float, spread: float) -> void:
	arm_r = Node3D.new()
	arm_r.position = Vector3(spread, y, 0.0)
	parent.add_child(arm_r)
	_add(arm_r, _capsule(0.11, 0.55), Vector3(0.08, -0.26, 0.0), sleeve, Vector3(0, 0, -0.25))
	_add(arm_r, _sphere(0.16), Vector3(0.16, -0.55, 0.0), glove)
	arm_l = Node3D.new()
	arm_l.position = Vector3(-spread, y, 0.0)
	parent.add_child(arm_l)
	_add(arm_l, _capsule(0.11, 0.55), Vector3(-0.08, -0.26, 0.0), sleeve, Vector3(0, 0, 0.25))
	_add(arm_l, _sphere(0.16), Vector3(-0.16, -0.55, 0.0), glove)


func _build_face(parent: Node3D, eye_y: float, eye_z: float, spread: float) -> void:
	for s in [-1.0, 1.0]:
		_add(parent, _sphere(0.105), Vector3(s * spread, eye_y, eye_z), Color.WHITE)
		_add(parent, _sphere(0.055), Vector3(s * spread, eye_y, eye_z + 0.075), Color(0.08, 0.08, 0.14))
		var glint := _add(parent, _sphere(0.022), Vector3(s * spread + 0.025, eye_y + 0.035, eye_z + 0.125), Color.WHITE)
		glint.material_override.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		glint.material_override.emission_enabled = true
		glint.material_override.emission = Color.WHITE
		glint.material_override.emission_energy_multiplier = 1.5
		# Mejillas rosadas.
		_add(parent, _sphere(0.085), Vector3(s * (spread + 0.17), eye_y - 0.17, eye_z - 0.02),
				Color(1.0, 0.62, 0.6), Vector3.ZERO, Vector3(1, 0.7, 0.45))


func _build_banana(parent: Node3D) -> void:
	var yellow := Color(1.0, 0.83, 0.12)
	var yellow_dark := Color(0.93, 0.7, 0.08)
	var red := Color(0.85, 0.14, 0.16)
	var blue := Color(0.13, 0.3, 0.85)

	# Capa roja de superhéroe.
	_cape = _add(parent, _box(Vector3(0.78, 1.25, 0.07)), Vector3(-0.08, 0.95, -0.36), red,
			Vector3(0.16, 0, 0.05))
	# Cuerpo: plátano curvado hecho con esferas en arco.
	var points := [
		Vector3(-0.30, 0.38, 0), Vector3(-0.22, 0.72, 0), Vector3(-0.08, 1.05, 0),
		Vector3(0.10, 1.36, 0), Vector3(0.30, 1.62, 0),
	]
	var radii := [0.24, 0.33, 0.37, 0.34, 0.25]
	for i in points.size():
		_add(parent, _sphere(radii[i]), points[i], yellow, Vector3.ZERO, Vector3(1, 1.18, 0.92))
	# Arista del plátano y punta marrón.
	_add(parent, _capsule(0.07, 1.15), Vector3(-0.02, 1.0, 0.30), yellow_dark, Vector3(0, 0, -0.32))
	_add(parent, _cylinder(0.03, 0.09, 0.3), Vector3(0.44, 1.86, 0), Color(0.4, 0.25, 0.1),
			Vector3(0, 0, -0.7))
	# Antifaz rojo y cara.
	_add(parent, _box(Vector3(0.58, 0.2, 0.1)), Vector3(0.12, 1.42, 0.27), red, Vector3(0, 0, 0.1))
	_build_face(parent, 1.42, 0.33, 0.15)
	_add(parent, _torus(0.07, 0.13), Vector3(0.12, 1.22, 0.34), Color(0.45, 0.2, 0.1), Vector3(0.3, 0, PI))
	# Emblema azul en el pecho y cinturón.
	_add(parent, _sphere(0.17), Vector3(0.02, 1.02, 0.32), blue, Vector3.ZERO, Vector3(1, 1, 0.4))
	_add(parent, _torus(0.26, 0.37), Vector3(-0.14, 0.62, 0), blue, Vector3(PI / 2.0, 0, 0.15))
	# Brazos con guantes blancos y botas rojas.
	_build_arms(parent, yellow, Color.WHITE, 1.22, 0.42)
	for s in [-1.0, 1.0]:
		_add(parent, _capsule(0.1, 0.34), Vector3(s * 0.18 - 0.12, 0.22, 0), blue)
		_add(parent, _box(Vector3(0.24, 0.15, 0.38)), Vector3(s * 0.18 - 0.12, 0.08, 0.07), red)


func _build_faba(parent: Node3D) -> void:
	var cream := Color(0.94, 0.87, 0.66)
	var cream_dark := Color(0.82, 0.72, 0.48)
	var green := Color(0.3, 0.68, 0.28)
	var red := Color(0.78, 0.16, 0.14)
	var brown := Color(0.42, 0.27, 0.14)

	# Cuerpo: haba grande y redondeada.
	_add(parent, _sphere(0.58), Vector3(0, 1.02, 0), cream, Vector3(0, 0, 0.08),
			Vector3(0.95, 1.28, 0.78))
	# La "uña" oscura típica de la faba, en un lateral del frente.
	_add(parent, _capsule(0.07, 0.62), Vector3(0.30, 1.05, 0.40), brown, Vector3(0.15, 0, -0.18))
	_add(parent, _capsule(0.05, 0.9), Vector3(-0.38, 1.0, 0.30), cream_dark, Vector3(0, 0, 0.22))
	# Brote verde en la coronilla.
	_add(parent, _cylinder(0.035, 0.05, 0.3), Vector3(-0.05, 1.86, 0), green, Vector3(0, 0, 0.25))
	_add(parent, _sphere(0.2), Vector3(-0.26, 2.02, 0), green, Vector3(0, 0, 0.7),
			Vector3(1.25, 0.45, 0.6))
	_add(parent, _sphere(0.17), Vector3(0.14, 2.06, 0), Color(0.42, 0.8, 0.34),
			Vector3(0, 0, -0.6), Vector3(1.25, 0.45, 0.6))
	# Montera picona asturiana, ladeada.
	_add(parent, _sphere(0.34), Vector3(0.34, 1.72, -0.05), Color(0.12, 0.12, 0.16),
			Vector3(0, 0, -0.35), Vector3(1, 0.62, 1))
	_add(parent, _cylinder(0.02, 0.13, 0.42), Vector3(0.58, 1.88, -0.05),
			Color(0.12, 0.12, 0.16), Vector3(0, 0, -1.15))
	# Cara con bigotón.
	_build_face(parent, 1.38, 0.44, 0.19)
	_add(parent, _sphere(0.09), Vector3(0, 1.24, 0.48), Color(0.95, 0.72, 0.55))
	for s in [-1.0, 1.0]:
		_add(parent, _sphere(0.16), Vector3(s * 0.17, 1.12, 0.44), Color(0.25, 0.16, 0.1),
				Vector3(0, 0, s * -0.45), Vector3(1.35, 0.5, 0.55))
	# Pañuelo rojo al cuello y faja.
	_add(parent, _torus(0.30, 0.44), Vector3(0, 0.72, 0), red, Vector3(PI / 2.0, 0, 0))
	_add(parent, _box(Vector3(0.2, 0.42, 0.06)), Vector3(0.24, 0.48, 0.38), red, Vector3(0.1, 0, -0.2))
	# Brazos con mangas verdes y madreñas (zuecos) marrones.
	_build_arms(parent, green, cream, 1.18, 0.52)
	for s in [-1.0, 1.0]:
		_add(parent, _capsule(0.1, 0.3), Vector3(s * 0.22, 0.24, 0), Color(0.25, 0.2, 0.35))
		_add(parent, _box(Vector3(0.26, 0.16, 0.44)), Vector3(s * 0.22, 0.09, 0.08), brown)
		_add(parent, _box(Vector3(0.26, 0.1, 0.12)), Vector3(s * 0.22, 0.03, -0.1), brown)


func _build_papita(parent: Node3D) -> void:
	# Super Papita tal cual su modelo de Superpapita Mansion (makePapita),
	# SIN aspiradora ni mochila: eso era del otro juego.
	# Original: cuerpo-caja 1.1x1.3x0.8 color patata #e9c47c a y=1.3,
	# gorra/visera #c99a4e ladeada, ojos grandes, lengua rosa, insignia
	# dorada con la P azul tinta y extremidades de palillo #23279e.
	var potato := Color(0.914, 0.769, 0.486) # #e9c47c
	var potato_dark := Color(0.788, 0.604, 0.306) # #c99a4e
	var pen := Color(0.137, 0.153, 0.620) # #23279e, azul tinta
	var gold := Color(1.0, 0.827, 0.420) # #ffd36b

	# Cuerpo de patata: caja como en el original, con ojos de patata
	# (manchitas) sutiles para que se lea patata y no caja de cartón.
	_add(parent, _box(Vector3(1.1, 1.3, 0.8)), Vector3(0, 1.3, 0), potato)
	for spot in [Vector3(-0.38, 0.82, 0.41), Vector3(0.42, 1.72, 0.41),
			Vector3(-0.56, 1.45, 0.1), Vector3(0.56, 0.95, -0.12),
			Vector3(0.2, 0.72, -0.41)]:
		_add(parent, _sphere(0.07), spot, potato_dark, Vector3.ZERO, Vector3(1, 0.75, 0.35))
	# Gorra/visera marrón ladeada, desplazada a un lado como en el original.
	_add(parent, _box(Vector3(0.95, 0.42, 0.72)), Vector3(0.22, 2.06, 0), potato_dark,
			Vector3(0, 0, -0.12))
	# Ojos grandes del original (blanco r=0.14, pupila azul muy oscuro)
	# y lengua rosa asomando.
	for s in [-1.0, 1.0]:
		_add(parent, _sphere(0.14), Vector3(s * 0.25, 1.62, 0.41), Color.WHITE)
		_add(parent, _sphere(0.065), Vector3(s * 0.25, 1.62, 0.52), Color(0.063, 0.063, 0.188))
		var glint := _add(parent, _sphere(0.024), Vector3(s * 0.25 + 0.03, 1.66, 0.575), Color.WHITE)
		glint.material_override.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		glint.material_override.emission_enabled = true
		glint.material_override.emission = Color.WHITE
		glint.material_override.emission_energy_multiplier = 1.5
	_add(parent, _box(Vector3(0.15, 0.26, 0.05)), Vector3(0.16, 1.29, 0.42),
			Color(1.0, 0.435, 0.569)) # #ff6f91
	# Insignia dorada con la P azul tinta en la barriga.
	_add(parent, _cylinder(0.27, 0.27, 0.05), Vector3(0, 0.98, 0.41), gold, Vector3(PI / 2.0, 0, 0))
	_add(parent, _torus(0.23, 0.285), Vector3(0, 0.98, 0.43), pen)
	var p_label := Label3D.new()
	p_label.text = "P"
	p_label.font_size = 96
	p_label.pixel_size = 0.0042
	p_label.position = Vector3(0, 0.98, 0.455)
	p_label.modulate = pen
	parent.add_child(p_label)
	# Brazos y piernas de palillo azul tinta, con manos/pies de bola,
	# en las posiciones del rig original.
	arm_r = Node3D.new()
	arm_r.position = Vector3(0.62, 1.7, 0)
	parent.add_child(arm_r)
	_add(arm_r, _cylinder(0.05, 0.05, 0.7), Vector3(0, -0.35, 0), pen)
	_add(arm_r, _sphere(0.125), Vector3(0, -0.7, 0), pen)
	arm_r.rotation.z = 0.5
	arm_l = Node3D.new()
	arm_l.position = Vector3(-0.62, 1.7, 0)
	parent.add_child(arm_l)
	_add(arm_l, _cylinder(0.05, 0.05, 0.7), Vector3(0, -0.35, 0), pen)
	_add(arm_l, _sphere(0.125), Vector3(0, -0.7, 0), pen)
	arm_l.rotation.z = -0.5
	leg_r = Node3D.new()
	leg_r.position = Vector3(0.28, 0.85, 0)
	parent.add_child(leg_r)
	_add(leg_r, _cylinder(0.05, 0.05, 0.7), Vector3(0, -0.35, 0), pen)
	_add(leg_r, _sphere(0.15), Vector3(0, -0.7, 0.04), pen, Vector3.ZERO, Vector3(1, 0.8, 1.25))
	leg_l = Node3D.new()
	leg_l.position = Vector3(-0.28, 0.85, 0)
	parent.add_child(leg_l)
	_add(leg_l, _cylinder(0.05, 0.05, 0.7), Vector3(0, -0.35, 0), pen)
	_add(leg_l, _sphere(0.15), Vector3(0, -0.7, 0.04), pen, Vector3.ZERO, Vector3(1, 0.8, 1.25))
