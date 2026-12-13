async function cargarPerfil() {
    const idUsuario = localStorage.getItem('id_pseudonimo');
    if (!idUsuario) return;

    const usuario = (await db.select('usuarios_pseudonimos', { id_pseudonimo: idUsuario }))[0];
    document.getElementById('user-id').textContent = idUsuario;
    document.getElementById('user-puntos').textContent = usuario?.puntos_totales || 0;
    document.getElementById('user-nivel').textContent = Math.floor((usuario?.puntos_totales || 0) / 100) + 1;

    const reportes = await db.select('reportes_ciudadanos', { id_pseudonimo: idUsuario });
    document.getElementById('stat-reportes').textContent = reportes.length;

    const logros = await db.select('logros_gamificacion', { id_pseudonimo: idUsuario });
    const emblemasObtenidos = logros.map(l => l.emblema);
    const grid = document.getElementById('emblemas-grid');
    grid.innerHTML = '';

    const emblemasDisponibles = ["Primer Reporte", "Cazador de Baches", "Guardián Vial", "Topógrafo Urbano"];
    emblemasDisponibles.forEach(emb => {
        const div = document.createElement('div');
        div.className = `emblema ${emblemasObtenidos.includes(emb) ? 'obtenido' : ''}`;
        div.textContent = emb;
        grid.appendChild(div);
    });
}

async function verificarEmblemas(idUsuario) {
    const reportes = await db.select('reportes_ciudadanos', { id_pseudonimo: idUsuario });
    const validados = await db.select('reportes_ciudadanos', { id_pseudonimo: idUsuario, estado: 'validado' });
    const logrosExistentes = await db.select('logros_gamificacion', { id_pseudonimo: idUsuario });
    const emblemasActuales = logrosExistentes.map(l => l.emblema);

    const nuevosEmblemas = [];
    if (reportes.length >= 1 && !emblemasActuales.includes("Primer Reporte")) nuevosEmblemas.push("Primer Reporte");
    if (reportes.length >= 10 && !emblemasActuales.includes("Cazador de Baches")) nuevosEmblemas.push("Cazador de Baches");
    if (validados.length >= 5 && !emblemasActuales.includes("Guardián Vial")) nuevosEmblemas.push("Guardián Vial");
    
    // Nota: La tabla 'pois' no contiene id_pseudonimo en el esquema proporcionado. 
    // Se omite la validación de "Topógrafo Urbano" por usuario específico para mantener la integridad del esquema.

    for (const emblema of nuevosEmblemas) {
        await db.insert('logros_gamificacion', {
            id_pseudonimo: idUsuario,
            emblema: emblema,
            puntos_otorgados: 50,
            fecha_otorgamiento: new Date().toISOString()
        });
    }

    if (nuevosEmblemas.length > 0) {
        const usuario = (await db.select('usuarios_pseudonimos', { id_pseudonimo: idUsuario }))[0];
        await db.update('usuarios_pseudonimos', { id_pseudonimo: idUsuario }, {
            puntos_totales: (usuario.puntos_totales || 0) + (nuevosEmblemas.length * 50)
        });
        mostrarToast(`¡Nuevas insignias desbloqueadas! +${nuevosEmblemas.length * 50} pts`);
    }
}