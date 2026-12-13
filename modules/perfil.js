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
        console.log("Cargando perfil del usuario:", idUsuario);
        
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
        console.log("Reportes cargados:", reportes.length);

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

        await cargarBachesReportados(reportes);
        await cargarPoisPerfil();
    } catch (err) {
        console.error('Error al cargar perfil:', err);
        document.getElementById('user-id').textContent = 'Error al cargar';
    }
}

async function cargarBachesReportados(reportes) {
    const contenedor = document.getElementById('baches-reportados');
    if (!contenedor) {
        console.error('Contenedor #baches-reportados no encontrado en el HTML');
        return;
    }
    
    contenedor.innerHTML = '';

    if (reportes.length === 0) {
        contenedor.innerHTML = '<p class="no-data">Aún no has reportado baches</p>';
        return;
    }

    console.log("Procesando", reportes.length, "reportes de baches");

    for (const reporte of reportes.slice(0, 10)) {
        const div = document.createElement('div');
        div.className = 'bache-item';

        const coords = parsearGeometria(reporte.ubicacion);
        console.log("Coordenadas del reporte:", coords, "de", reporte.ubicacion);
        
        const votos = await db.select('votos_cantidad_baches', { id_reporte: reporte.id_reporte });
        let fechaEstimada = 'Pendiente de evaluación';
        let semaforo = 'pendiente';
        let lat = null, lon = null;

        if (coords) {
            lat = coords[0];
            lon = coords[1];
        }

        if (votos.length > 0) {
            const idBache = votos[0].id_bache;
            const { data: bacheData, error } = await db.client
                .from('baches_consolidados')
                .select('ubicacion')
                .eq('id_bache', idBache)
                .single();
            
            if (error) {
                console.error('Error al obtener bache consolidado:', error);
            }
            
            if (bacheData) {
                const coordsBache = parsearGeometria(bacheData.ubicacion);
                console.log("Coordenadas del bache consolidado:", coordsBache);
                if (coordsBache) { 
                    lat = coordsBache[0]; 
                    lon = coordsBache[1]; 
                }
            }
            
            const ipuResult = (await db.select('ipu_resultados', { id_bache: idBache }))[0];
            if (ipuResult) {
                semaforo = ipuResult.semaforo.toLowerCase();
                if (semaforo === 'rojo') fechaEstimada = '1-3 días';
                else if (semaforo === 'amarillo') fechaEstimada = '7-15 días';
                else if (semaforo === 'verde') fechaEstimada = '30+ días';
            }
        }

        // Siempre crear el botón si hay coordenadas
        const btnVerMapa = (lat && lon) 
            ? `<button class="btn-ver-mapa" data-lat="${lat}" data-lon="${lon}">🗺️ Ver en mapa</button>`
            : '<span class="no-coords">Sin ubicación</span>';

        div.innerHTML = `
            <div class="bache-info">
                <span class="bache-fecha">${new Date(reporte.fecha_reporte).toLocaleDateString('es-MX')}</span>
                <span class="bache-cantidad">${reporte.cantidad_baches_decl} bache(s)</span>
            </div>
            <div class="bache-estado">
                <span class="semaforo ${semaforo}">${semaforo.toUpperCase()}</span>
                <span class="fecha-estimada">Estimado: ${fechaEstimada}</span>
                ${btnVerMapa}
            </div>
        `;
        contenedor.appendChild(div);
    }

    // Asignar eventos a los botones "Ver en mapa"
    contenedor.querySelectorAll('.btn-ver-mapa').forEach(btn => {
        btn.onclick = () => {
            const lat = parseFloat(btn.dataset.lat);
            const lon = parseFloat(btn.dataset.lon);
            console.log("Centrando mapa en:", lat, lon);
            centrarMapaEn(lat, lon);
        };
    });
}

async function cargarPoisPerfil() {
    const contenedor = document.getElementById('pois-registrados');
    if (!contenedor) {
        console.error('Contenedor #pois-registrados no encontrado en el HTML');
        return;
    }
    
    contenedor.innerHTML = '<p class="no-data">Cargando POIs...</p>';
    console.log("Iniciando carga de POIs");

    try {
        const { data: pois, error } = await db.client
            .from('pois')
            .select('*')
            .eq('activo', true)
            .order('fecha_registro', { ascending: false })
            .limit(10);
        
        if (error) {
            console.error('Error en consulta de POIs:', error);
            contenedor.innerHTML = `<p class="no-data">Error: ${error.message}</p>`;
            return;
        }

        console.log("POIs obtenidos de la BD:", pois);

        if (!pois || pois.length === 0) {
            contenedor.innerHTML = '<p class="no-data">Aún no hay POIs registrados</p>';
            return;
        }

        contenedor.innerHTML = '';
        console.log("Procesando", pois.length, "POIs");

        pois.forEach(poi => {
            console.log("POI:", poi.nombre, "Ubicación:", poi.ubicacion);
            const coords = parsearGeometria(poi.ubicacion);
            console.log("Coordenadas parseadas:", coords);
            
            if (!coords) {
                console.warn("No se pudieron parsear las coordenadas del POI:", poi.ubicacion);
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
                console.log("Centrando mapa en POI:", lat, lon);
                centrarMapaEn(lat, lon, 17);
            };
        });
        
        console.log("POIs cargados exitosamente en el perfil");
    } catch (err) {
        console.error('Error al cargar POIs del perfil:', err);
        contenedor.innerHTML = `<p class="no-data">Error al cargar POIs: ${err.message}</p>`;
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