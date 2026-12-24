extends Node3D
## Proyectiles de los ataques especiales:
## - Superbanana: cáscara boomerang que sale y vuelve.
## - Fabio la Faba: fabona lanzada en arco (¡cuidado con la fabada!).

var kind := "boomerang" # "boomerang" o "faba"
var owner_fighter: Node3D = null
var target: Node3D = null
var velocity := Vector3.ZERO
var life := 0.0
var has_hit := false
var _spin := 0.0
var _returning := false
var _trail_timer := 0.0


func setup(p_kind: String, p_owner: Node3D, p_target: Node3D) -> void:
	kind = p_kind
	owner_fighter = p_owner
	target = p_target
	var dir: Vector3 = p_owner.facing_dir
	position = p_owner.position + dir * 0.7 + Vector3(0, 1.35, 0)
	rotation.y = atan2(dir.x, dir.z)
	if kind == "boomerang":
		velocity = dir * 15.0 + Vector3(0, 1.2, 0)
		life = 1.7
		_build_boomerang()
	elif kind == "jalapeno":
		# Jalapeño picante de Mexican Bros: rápido y en arco corto.
		velocity = dir * 13.5 + Vector3(0, 5.5, 0)
		life = 1.8
		_build_jalapeno()
	elif kind == "cider":
		# Chorro de sidra escanciado: arco alto que empuja al caer.
		position = p_owner.position + dir * 0.5 + Vector3(0, 2.1, 0)
		velocity = dir * 8.0 + Vector3(0, 5.5, 0)
		life = 2.2
		_build_cider()
	else:
		velocity = dir * 7.5 + Vector3(0, 9.5, 0)
		life = 2.4
		_build_faba()


func step(delta: float) -> bool:
	## Devuelve false cuando el proyectil debe desaparecer.
	life -= delta
	if life <= 0.0:
		return false
	_spin += delta * 16.0

	if kind == "boomerang":
		if not _returning and life < 1.15:
			_returning = true
		if _returning and is_instance_valid(owner_fighter):
			var to_owner: Vector3 = (owner_fighter.position + Vector3(0, 1.2, 0)) - position
			if to_owner.length() < 0.55:
				return false
			velocity = velocity.lerp(to_owner.normalized() * 16.0, minf(1.0, delta * 5.0))
		rotation.z = _spin
	else:
		velocity.y -= (17.0 if kind == "cider" else 24.0) * delta
		rotation.z -= delta * 7.0 * signf(velocity.x if velocity.x != 0.0 else 1.0)
		if position.y < -6.0:
			return false

	position += velocity * delta
	if not has_hit and is_instance_valid(owner_fighter) and owner_fighter.game != null \
			and owner_fighter.game.has_method("try_projectile_hit_item"):
		if owner_fighter.game.try_projectile_hit_item(self, owner_fighter,
				_damage()):
			has_hit = true
			if kind != "boomerang":
				return false
	if kind == "boomerang":
		_trail_timer -= delta
		if _trail_timer <= 0.0 and is_instance_valid(owner_fighter) \
				and owner_fighter.game != null and owner_fighter.game.has_method("spawn_trail"):
			_trail_timer = 0.03
			owner_fighter.game.spawn_trail(position, Color(1.0, 0.83, 0.12), 0.42)

	if not has_hit and target != null and is_instance_valid(target):
		var center: Vector3 = target.position + Vector3(0.0, 1.05, 0.0)
		if position.distance_to(center) < (1.2 if kind == "cider" else 0.85):
			var dir := Vector3(velocity.x, 0, velocity.z)
			dir = dir.normalized() if dir.length() > 0.05 else Vector3.RIGHT
			if target.take_hit(_damage(), dir, _knock(), owner_fighter):
				has_hit = true
				if kind != "boomerang":
					return false # se estampa (fabona, jalapeño o sidra)
	return true


func _mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.6
	return m


func _add(mesh: Mesh, pos: Vector3, color: Color, rot := Vector3.ZERO,
		scl := Vector3.ONE) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.rotation = rot
	mi.scale = scl
	mi.material_override = _mat(color)
	add_child(mi)


func _sphere(r: float) -> SphereMesh:
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 16
	s.rings = 10
	return s


func _build_boomerang() -> void:
	# Cáscara de plátano curvada: tres esferas amarillas en arco.
	var yellow := Color(1.0, 0.83, 0.12)
	_add(_sphere(0.20), Vector3(-0.30, -0.16, 0), yellow, Vector3.ZERO, Vector3(1.3, 0.75, 0.6))
	_add(_sphere(0.22), Vector3(0.0, 0.10, 0), yellow, Vector3.ZERO, Vector3(1.3, 0.75, 0.6))
	_add(_sphere(0.20), Vector3(0.30, -0.16, 0), yellow, Vector3.ZERO, Vector3(1.3, 0.75, 0.6))
	_add(_sphere(0.09), Vector3(0.0, 0.10, 0.1), Color(0.4, 0.25, 0.1))


func _build_faba() -> void:
	# Fabona hermosa, con su uña oscura.
	_add(_sphere(0.34), Vector3.ZERO, Color(0.94, 0.87, 0.66), Vector3.ZERO,
			Vector3(0.95, 1.25, 0.8))
	var stripe := CapsuleMesh.new()
	stripe.radius = 0.05
	stripe.height = 0.42
	_add(stripe, Vector3(0.17, 0.0, 0.24), Color(0.42, 0.27, 0.14), Vector3(0.1, 0, -0.15))


func _damage() -> float:
	match kind:
		"boomerang": return 9.0
		"jalapeno": return 8.0
		"cider": return 6.0 # la sidra empuja más que pega
		_: return 11.0


func _knock() -> float:
	# Knockback de proyectiles acorde al general suave: empujan poco a
	# % bajo/medio y solo lanzan de verdad a % alto.
	match kind:
		"boomerang": return 0.8
		"jalapeno": return 0.75
		"cider": return 1.0 # chorro que arrastra horizontal
		_: return 1.0


func _build_jalapeno() -> void:
	# Jalapeño verde curvado con rabito.
	var green := Color(0.16, 0.62, 0.2)
	_add(_sphere(0.2), Vector3(-0.22, 0.1, 0), green, Vector3.ZERO, Vector3(1.25, 0.8, 0.8))
	_add(_sphere(0.17), Vector3(0.08, -0.02, 0), green, Vector3.ZERO, Vector3(1.25, 0.8, 0.8))
	_add(_sphere(0.12), Vector3(0.34, -0.16, 0), Color(0.85, 0.2, 0.14),
			Vector3.ZERO, Vector3(1.2, 0.75, 0.75))
	var stem := CapsuleMesh.new()
	stem.radius = 0.045
	stem.height = 0.3
	_add(stem, Vector3(-0.42, 0.24, 0), Color(0.1, 0.42, 0.14), Vector3(0, 0, 0.9))


func _build_cider() -> void:
	# Chorro de sidra: gotas amarillo pálido en fila, como al escanciar.
	var cider := Color(0.98, 0.85, 0.45)
	for i in 5:
		_add(_sphere(0.16 - float(i) * 0.012),
				Vector3(-float(i) * 0.24, float(i) * 0.1, 0), cider,
				Vector3.ZERO, Vector3(1.3, 0.85, 0.85))
	_add(_sphere(0.12), Vector3(0.12, -0.08, 0.08), Color(1, 1, 1),
			Vector3.ZERO, Vector3(1.2, 0.7, 0.7))
