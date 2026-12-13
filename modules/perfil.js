const descripcionesEmblemas = {
    "Primer Reporte": { descripcion: "Reporta tu primer bache o POI", criterio: "1 reporte", icono: "🎯" },
    "Cazador de Baches": { descripcion: "Demuestra compromiso vial con múltiples reportes", criterio: "10+ reportes", icono: "🔍" },
    "Guardián Vial": { descripcion: "Tus reportes con foto han sido validados", criterio: "5+ validados", icono: "🛡️" },
    "Topógrafo Urbano": { descripcion: "Mapea puntos de interés críticos", criterio: "3+ POIs", icono: "🗺️" }
};

async function cargarPerfil() {
    const idUsuario = localStorage.getItem('id_pseudonimo');
    if (!idUsuario) {
        document.getElementById('user-id').textContent = 'No identificado';
        return;
    }

    try {
        console.log("=== INICIO CARGA PERFIL ===");
        
        const usuario = (await db.select('usuarios_pseudonimos', { id_pseudonimo: idUsuario }))[0];
        if (!usuario) {
            document.getElementById('user-id').textContent = 'Error al cargar usuario';
            return;
        }

        document.getElementById('user-id').textContent = idUsuario;
        document.getElementById('user-puntos').textContent = usuario.puntos_totales || 0;
        document.getElementById('user-nivel').textContent = Math.floor((usuario.puntos_totales || 0) / 100) + 1;

        const reportes = await db.select('reportes_ciudadanos', { id_pseudonimo: idUsuario });
        document.getElementById('stat-reportes').textContent = reportes.length;
        console.log("Reportes:", reportes.length);

        // Insignias
        const logros = await db.select('logros_gamificacion', { id_pseudonimo: idUsuario });
        const emblemasObtenidos = logros.map(l => l.emblema);
        const grid = document.getElementById('emblemas-grid');
        grid.innerHTML = '';

        Object.keys(descripcionesEmblemas).forEach(nombreEmblema => {
            const info = descripcionesEmblemas[nombreEmblema];
            const obtenido = emblemasObtenidos.includes(nombreEmblema);
            const div = document.createElement('div');
            div.className = `emblema ${obtenido ? 'obtenido' : ''}`;
            div.innerHTML = `
                <div class="emblema-icono">${info.icono}</div>
                <div class="emblema-nombre">${nombreEmblema}</div>
                <div class="emblema-criterio">${info.criterio}</div>
                <div class="emblema-descripcion">${info.descripcion}</div>
            `;
            grid.appendChild(div);
        });

        // Baches
        await cargarBachesReportados(reportes);
        
        // POIs
        await cargarPoisPerfil();
        
        console.log("=== FIN CARGA PERFIL ===");
    } catch (err) {
        console.error('Error al cargar perfil:', err);
        document.getElementById('user-id').textContent = 'Error al cargar';
    }
}

async function cargarBachesReportados(reportes) {
    const contenedor = document.getElementById('baches-reportados');
    if (!contenedor) {
        console.error('❌ Contenedor #baches-reportados NO existe');
        return;
    }
    
    contenedor.innerHTML = '';
    console.log("Procesando baches:", reportes.length);

    if (reportes.length === 0) {
        contenedor.innerHTML = '<p class="no-data">Aún no has reportado baches</p>';
        return;
    }

    for (const reporte of reportes.slice(0, 10)) {
        const div = document.createElement('div');
        div.className = 'bache-item';

        // Obtener coordenadas del reporte
        const coordsReporte = window.parsearGeometria(reporte.ubicacion);
        console.log("Reporte", reporte.id_reporte, "coords:", coordsReporte, "raw:", reporte.ubicacion);
        
        let lat = coordsReporte ? coordsReporte[0] : null;
        let lon = coordsReporte ? coordsReporte[1] : null;
        
        let fechaEstimada = 'Pendiente de evaluación';
        let semaforo = 'pendiente';

        // Buscar bache consolidado asociado
        const votos = await db.select('votos_cantidad_baches', { id_reporte: reporte.id_reporte });
        
        if (votos.length > 0) {
            const idBache = votos[0].id_bache;
            
            // Obtener ubicación del bache consolidado
            const { data: bacheData } = await db.client
                .from('baches_consolidados')
                .select('ubicacion')
                .eq('id_bache', idBache)
                .single();
            
            if (bacheData && bacheData.ubicacion) {
                const coordsBache = window.parsearGeometria(bacheData.ubicacion);
                console.log("Bache consolidado coords:", coordsBache);
                if (coordsBache) {
                    lat = coordsBache[0];
                    lon = coordsBache[1];
                }
            }
            
            // Obtener semáforo
            const ipuResult = (await db.select('ipu_resultados', { id_bache: idBache }))[0];
            if (ipuResult) {
                semaforo = ipuResult.semaforo.toLowerCase();
                if (semaforo === 'rojo') fechaEstimada = '1-3 días';
                else if (semaforo === 'amarillo') fechaEstimada = '7-15 días';
                else if (semaforo === 'verde') fechaEstimada = '30+ días';
            }
        }

        // Siempre crear botón si hay coordenadas
        const btnHtml = (lat !== null && lon !== null) 
            ? `<button class="btn-ver-mapa" data-lat="${lat}" data-lon="${lon}">🗺️ Ver</button>`
            : '<span class="no-coords">Sin ubicación</span>';

        div.innerHTML = `
            <div class="bache-info">
                <span class="bache-fecha">${new Date(reporte.fecha_reporte).toLocaleDateString('es-MX')}</span>
                <span class="bache-cantidad">${reporte.cantidad_baches_decl} bache(s)</span>
            </div>
            <div class="bache-estado">
                <span class="semaforo ${semaforo}">${semaforo.toUpperCase()}</span>
                <span class="fecha-estimada">${fechaEstimada}</span>
                ${btnHtml}
            </div>
        `;
        contenedor.appendChild(div);
    }

    // Asignar eventos
    contenedor.querySelectorAll('.btn-ver-mapa').forEach(btn => {
        btn.onclick = () => {
            const lat = parseFloat(btn.dataset.lat);
            const lon = parseFloat(btn.dataset.lon);
            console.log("Ver en mapa:", lat, lon);
            window.centrarMapaEn(lat, lon);
        };
    });
}

async function cargarPoisPerfil() {
    const contenedor = document.getElementById('pois-registrados');
    if (!contenedor) {
        console.error('❌ Contenedor #pois-registrados NO existe');
        return;
    }
    
    contenedor.innerHTML = '<p class="no-data">Cargando...</p>';
    console.log("=== INICIO CARGA POIS PERFIL ===");

    try {
        const { data: pois, error } = await db.client
            .from('pois')
            .select('*')
            .eq('activo', true)
            .order('fecha_registro', { ascending: false })
            .limit(10);
        
        console.log("POIs raw:", pois);
        
        if (error) {
            console.error('Error consulta POIs:', error);
            contenedor.innerHTML = `<p class="no-data">Error: ${error.message}</p>`;
            return;
        }

        if (!pois || pois.length === 0) {
            contenedor.innerHTML = '<p class="no-data">Aún no hay POIs registrados</p>';
            return;
        }

        contenedor.innerHTML = '';
        console.log("POIs a renderizar:", pois.length);

        pois.forEach((poi, index) => {
            console.log(`POI ${index}:`, poi.nombre, "ubicacion:", poi.ubicacion);
            const coords = window.parsearGeometria(poi.ubicacion);
            console.log(`POI ${index} coords parseadas:`, coords);
            
            if (!coords) {
                console.warn("No se pudieron parsear coords del POI:", poi.ubicacion);
                return;
            }
            
            const div = document.createElement('div');
            div.className = 'poi-item';
            div.innerHTML = `
                <div class="poi-info">
                    <span class="poi-nombre">${poi.nombre}</span>
                    <span class="poi-categoria">${poi.categoria}</span>
                    <span class="poi-radio">Radio: ${poi.radio_influencia_m}m</span>
                </div>
                <button class="btn-ver-mapa" data-lat="${coords[0]}" data-lon="${coords[1]}">🗺️ Ver</button>
            `;
            contenedor.appendChild(div);
        });

        // Asignar eventos
        contenedor.querySelectorAll('.btn-ver-mapa').forEach(btn => {
            btn.onclick = () => {
                const lat = parseFloat(btn.dataset.lat);
                const lon = parseFloat(btn.dataset.lon);
                console.log("Ver POI en mapa:", lat, lon);
                window.centrarMapaEn(lat, lon, 17);
            };
        });
        
        console.log("=== FIN CARGA POIS PERFIL ===");
    } catch (err) {
        console.error('Error al cargar POIs:', err);
        contenedor.innerHTML = `<p class="no-data">Error: ${err.message}</p>`;
    }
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

    for (const emblema of nuevosEmblemas) {
        await db.insert('logros_gamificacion', {
            id_pseudonimo: idUsuario, emblema: emblema,
            puntos_otorgados: 50, fecha_otorgamiento: new Date().toISOString()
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