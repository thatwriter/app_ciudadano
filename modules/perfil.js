const descripcionesEmblemas = {
    "Primer Reporte": { descripcion: "Reporta tu primer bache o PDI", criterio: "1 reporte", icono: "🎯" },
    "Cazador de Baches": { descripcion: "Demuestra compromiso vial con múltiples reportes", criterio: "10+ reportes", icono: "🔍" },
    "Guardián Vial": { descripcion: "Tus reportes con foto han sido validados", criterio: "5+ validados", icono: "🛡️" },
    "Topógrafo Urbano": { descripcion: "Mapea puntos de interés críticos", criterio: "3+ PDIs", icono: "🗺️" }
};

async function cargarPerfil() {
    const idUsuario = localStorage.getItem('id_pseudonimo');
    console.log("=== PERFIL: ID de usuario ===", idUsuario);
    
    if (!idUsuario) {
        document.getElementById('user-id').textContent = 'No identificado';
        return;
    }

    try {
        const usuario = (await db.select('usuarios_pseudonimos', { id_pseudonimo: idUsuario }))[0];
        if (!usuario) {
            document.getElementById('user-id').textContent = 'Error al cargar usuario';
            return;
        }

        document.getElementById('user-id').textContent = idUsuario;
        document.getElementById('user-puntos').textContent = usuario.puntos_totales || 0;
        document.getElementById('user-nivel').textContent = Math.floor((usuario.puntos_totales || 0) / 100) + 1;

        console.log("=== PERFIL: Consultando reportes del usuario ===", idUsuario);
        const reportes = await db.select('reportes_ciudadanos', { id_pseudonimo: idUsuario });
        console.log("=== PERFIL: Reportes encontrados ===", reportes.length, reportes);
        
        document.getElementById('stat-reportes').textContent = reportes.length;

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
        await cargarPdisPerfil();
    } catch (err) {
        console.error('Error al cargar perfil:', err);
    }
}

async function cargarBachesReportados(reportes) {
    const contenedor = document.getElementById('baches-reportados');
    if (!contenedor) return;
    contenedor.innerHTML = '';

    console.log("=== PERFIL: Procesando", reportes.length, "reportes del usuario ===");

    if (reportes.length === 0) {
        contenedor.innerHTML = '<p class="no-data">Aún no has reportado baches</p>';
        return;
    }

    for (const reporte of reportes.slice(0, 10)) {
        const div = document.createElement('div');
        div.className = 'bache-item';

        const coordsReporte = window.parsearGeometria(reporte.ubicacion);
        let lat = coordsReporte ? coordsReporte[0] : null;
        let lon = coordsReporte ? coordsReporte[1] : null;
        let fechaEstimada = 'Pendiente de evaluación';
        let semaforo = 'pendiente';

        const votos = await db.select('votos_cantidad_baches', { id_reporte: reporte.id_reporte });
        if (votos.length > 0) {
            const idBache = votos[0].id_bache;
            const { data: bacheData } = await db.client.from('baches_consolidados').select('ubicacion').eq('id_bache', idBache).single();
            if (bacheData && bacheData.ubicacion) {
                const coordsBache = window.parsearGeometria(bacheData.ubicacion);
                if (coordsBache) { lat = coordsBache[0]; lon = coordsBache[1]; }
            }
            const ipuResult = (await db.select('ipu_resultados', { id_bache: idBache }))[0];
            if (ipuResult) {
                semaforo = ipuResult.semaforo.toLowerCase();
                if (semaforo === 'rojo') fechaEstimada = '1-3 días';
                else if (semaforo === 'amarillo') fechaEstimada = '7-15 días';
                else if (semaforo === 'verde') fechaEstimada = '30+ días';
            }
        }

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

    contenedor.querySelectorAll('.btn-ver-mapa').forEach(btn => {
        btn.onclick = () => window.centrarMapaEn(parseFloat(btn.dataset.lat), parseFloat(btn.dataset.lon));
    });
}

async function cargarPdisPerfil() {
    const contenedor = document.getElementById('pdis-registrados');
    if (!contenedor) return;
    contenedor.innerHTML = '<p class="no-data">Cargando...</p>';

    const idUsuario = localStorage.getItem('id_pseudonimo');
    console.log("=== PERFIL PDIS: Filtrando por usuario ===", idUsuario);

    try {
        const { data: pdis, error } = await db.client
            .from('pois')
            .select('*')
            .eq('id_pseudonimo', idUsuario)
            .eq('activo', true)
            .order('fecha_registro', { ascending: false })
            .limit(10);
        
        console.log("=== PERFIL PDIS: PDIs encontrados ===", pdis?.length || 0, pdis);
        
        if (error) {
            console.error('Error consulta PDIs:', error);
            contenedor.innerHTML = `<p class="no-data">Error: ${error.message}</p>`;
            return;
        }

        if (!pdis || pdis.length === 0) {
            contenedor.innerHTML = '<p class="no-data">Aún no has registrado PDIs</p>';
            return;
        }

        contenedor.innerHTML = '';
        pdis.forEach(pdi => {
            const coords = window.parsearGeometria(pdi.ubicacion);
            if (!coords) return;
            const div = document.createElement('div');
            div.className = 'pdi-item';
            div.innerHTML = `
                <div class="pdi-info">
                    <span class="pdi-nombre">${pdi.nombre}</span>
                    <span class="pdi-categoria">${pdi.categoria}</span>
                    <span class="pdi-radio">Radio: ${pdi.radio_influencia_m}m</span>
                </div>
                <button class="btn-ver-mapa" data-lat="${coords[0]}" data-lon="${coords[1]}">🗺️ Ver</button>
            `;
            contenedor.appendChild(div);
        });

        contenedor.querySelectorAll('.btn-ver-mapa').forEach(btn => {
            btn.onclick = () => window.centrarMapaEn(parseFloat(btn.dataset.lat), parseFloat(btn.dataset.lon), 17);
        });
    } catch (err) {
        console.error('Error al cargar PDIs:', err);
        contenedor.innerHTML = `<p class="no-data">Error al cargar PDIs</p>`;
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
        await db.insert('logros_gamificacion', { id_pseudonimo: idUsuario, emblema: emblema, puntos_otorgados: 50, fecha_otorgamiento: new Date().toISOString() });
    }

    if (nuevosEmblemas.length > 0) {
        const usuario = (await db.select('usuarios_pseudonimos', { id_pseudonimo: idUsuario }))[0];
        await db.update('usuarios_pseudonimos', { id_pseudonimo: idUsuario }, { puntos_totales: (usuario.puntos_totales || 0) + (nuevosEmblemas.length * 50) });
        mostrarToast(`¡Nuevas insignias desbloqueadas! +${nuevosEmblemas.length * 50} pts`);
    }
}

// ==========================================
// FUNCIÓN GENERADORA DE UUID ALEATORIO
// ==========================================
function generarUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

let db;
let mapaPrincipal, marcadorTemporal;
let capaBaches, capaPdis;

const coloresSemaforo = {
    'Verde': '#2ecc71',
    'Amarillo': '#f39c12',
    'Rojo': '#e74c3c'
};

const coloresPDI = {
    'Salud': '#e74c3c',
    'Educacion': '#3498db',
    'Emergencia': '#f39c12',
    'Abasto': '#2ecc71',
    'Alta_Concurrencia': '#9b59b6'
};

window.parsearGeometria = function(geomStr) {
    if (!geomStr) return null;
    
    console.log("parsearGeometria input:", geomStr);
    
    let match = geomStr.match(/SRID=\d+;POINT\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) {
        const lon = parseFloat(match[1]);
        const lat = parseFloat(match[2]);
        console.log("Parseado EWKT:", [lat, lon]);
        return [lat, lon];
    }
    
    match = geomStr.match(/POINT\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) {
        const lon = parseFloat(match[1]);
        const lat = parseFloat(match[2]);
        console.log("Parseado WKT:", [lat, lon]);
        return [lat, lon];
    }
    
    try {
        const json = JSON.parse(geomStr);
        if (json.type === 'Point' && json.coordinates && json.coordinates.length >= 2) {
            const lon = json.coordinates[0];
            const lat = json.coordinates[1];
            console.log("Parseado JSON:", [lat, lon]);
            return [lat, lon];
        }
    } catch (e) {}
    
    if (typeof geomStr === 'string' && geomStr.match(/^[0-9A-Fa-f]+$/)) {
        try {
            return parsearWKB(geomStr);
        } catch (e) {
            console.error("Error al parsear WKB:", e);
        }
    }
    
    console.error("No se pudo parsear la geometría:", geomStr);
    return null;
};

function parsearWKB(wkbHex) {
    const bytes = new Uint8Array(wkbHex.length / 2);
    for (let i = 0; i < wkbHex.length; i += 2) {
        bytes[i / 2] = parseInt(wkbHex.substr(i, 2), 16);
    }
    
    let offset = 0;
    const littleEndian = bytes[offset] === 1;
    offset += 1;
    
    const geomType = littleEndian 
        ? readUInt32LE(bytes, offset) 
        : readUInt32BE(bytes, offset);
    offset += 4;
    
    const hasSRID = (geomType & 0x20000000) !== 0;
    const baseType = geomType & 0x0FFFFFFF;
    
    if (hasSRID) offset += 4;
    
    if (baseType !== 1) {
        throw new Error(`Tipo de geometría no soportado: ${baseType}`);
    }
    
    const lon = littleEndian ? readDoubleLE(bytes, offset) : readDoubleBE(bytes, offset);
    offset += 8;
    const lat = littleEndian ? readDoubleLE(bytes, offset) : readDoubleBE(bytes, offset);
    
    console.log("Parseado WKB:", [lat, lon]);
    return [lat, lon];
}

function readUInt32LE(bytes, offset) {
    return (bytes[offset] | (bytes[offset + 1] << 8) | 
            (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function readUInt32BE(bytes, offset) {
    return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | 
            (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function readDoubleLE(bytes, offset) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
    return view.getFloat64(0, true);
}

function readDoubleBE(bytes, offset) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
    return view.getFloat64(0, false);
}

window.cambiarVista = function(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(viewId).classList.add('active');
    setTimeout(() => {
        if (viewId === 'view-reporte-bache' && typeof mapaBache !== 'undefined') mapaBache.invalidateSize();
        if (viewId === 'view-reporte-pdi' && typeof mapaPdi !== 'undefined') mapaPdi.invalidateSize();
        if (viewId === 'view-map') mapaPrincipal.invalidateSize();
    }, 100);
};

window.mostrarToast = function(mensaje, tipo = 'success') {
    const toast = document.getElementById('toast');
    toast.textContent = mensaje;
    toast.style.background = tipo === 'error' ? 'var(--red)' : 'var(--dark)';
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 3000);
};

window.centrarMapaEn = function(lat, lon, zoom = 18) {
    cambiarVista('view-map');
    setTimeout(() => {
        mapaPrincipal.setView([lat, lon], zoom);
        if (marcadorTemporal) mapaPrincipal.removeLayer(marcadorTemporal);
        marcadorTemporal = L.marker([lat, lon]).addTo(mapaPrincipal);
        marcadorTemporal.bindPopup(`Ubicación del reporte`).openPopup();
    }, 150);
};

window.agregarBacheAlMapa = function(bache, semaforo) {
    const coords = parsearGeometria(bache.ubicacion);
    if (!coords) return;
    
    const color = coloresSemaforo[semaforo] || '#95a5a6';
    const marker = L.circleMarker(coords, {
        radius: 10, fillColor: color, color: '#fff',
        weight: 2, opacity: 1, fillOpacity: 0.8
    }).addTo(capaBaches);
    
    marker.bindPopup(`<b>Bache #${bache.id_bache.substring(0, 8)}</b><br>Estado: ${semaforo}<br>Cantidad: ${bache.cantidad_baches}`);
};

window.agregarPdiAlMapa = function(pdi) {
    const coords = parsearGeometria(pdi.ubicacion);
    if (!coords) return;
    
    const color = coloresPDI[pdi.categoria] || '#95a5a6';
    const marker = L.circleMarker(coords, {
        radius: 8, fillColor: color, color: '#fff',
        weight: 2, opacity: 1, fillOpacity: 0.9
    }).addTo(capaPdis);
    
    L.circle(coords, {
        radius: pdi.radio_influencia_m || 200,
        color: color, fillColor: color, fillOpacity: 0.15,
        weight: 1, dashArray: '5, 5'
    }).addTo(capaPdis);
    
    marker.bindPopup(`<b>${pdi.nombre}</b><br>Categoría: ${pdi.categoria}<br>Radio: ${pdi.radio_influencia_m}m`);
};

async function cargarBachesEnMapa() {
    try {
        const { data: baches, error } = await db.client
            .from('baches_consolidados')
            .select('*')
            .limit(100);
        
        if (error) {
            console.error('Error al cargar baches:', error);
            return;
        }
        
        if (!baches || baches.length === 0) {
            console.log('No hay baches en la BD');
            return;
        }

        for (const bache of baches) {
            const { data: ipus } = await db.client
                .from('ipu_resultados')
                .select('semaforo')
                .eq('id_bache', bache.id_bache)
                .limit(1);
            
            const semaforo = ipus && ipus.length > 0 ? ipus[0].semaforo : 'Verde';
            agregarBacheAlMapa(bache, semaforo);
        }
        
        console.log(`Cargados ${baches.length} baches en el mapa`);
    } catch (err) {
        console.error('Error crítico al cargar baches:', err);
    }
}

async function cargarPdisEnMapa() {
    try {
        const pdis = await db.select('pois', { activo: true });
        if (!pdis || pdis.length === 0) {
            console.log('No hay PDIs en la BD');
            return;
        }
        pdis.forEach(p => agregarPdiAlMapa(p));
        console.log(`Cargados ${pdis.length} PDIs en el mapa`);
    } catch (err) {
        console.error('Error crítico al cargar PDIs:', err);
    }
}

async function iniciarApp() {
    try {
        console.log("=== INICIO DE APLICACIÓN ===");
        
        if (typeof config === 'undefined' || typeof supabase === 'undefined') {
            throw new Error("Falta config.js o Supabase.");
        }

        db = new DBConnector(config);

        let idDispositivo = localStorage.getItem('intelibache_device_id');
        console.log("ID dispositivo en localStorage:", idDispositivo);
        
        if (!idDispositivo) {
            idDispositivo = generarUUID();
            localStorage.setItem('intelibache_device_id', idDispositivo);
            console.log("✓ Nuevo UUID generado:", idDispositivo);
        } else {
            console.log("✓ UUID existente recuperado:", idDispositivo);
        }

        let idPseudonimo = localStorage.getItem('id_pseudonimo');
        console.log("ID pseudónimo en localStorage:", idPseudonimo);
        
        if (idPseudonimo) {
            const usuario = await db.select('usuarios_pseudonimos', { id_pseudonimo: idPseudonimo });
            if (usuario && usuario.length > 0) {
                console.log("✓ Usuario verificado en BD:", idPseudonimo);
            } else {
                console.warn("✗ Usuario no encontrado en BD. Se limpiará localStorage.");
                localStorage.removeItem('id_pseudonimo');
                localStorage.removeItem('intelibache_device_id');
                idPseudonimo = null;
                idDispositivo = null;
            }
        }

        if (!idPseudonimo) {
            if (!idDispositivo) {
                idDispositivo = generarUUID();
                localStorage.setItem('intelibache_device_id', idDispositivo);
            }
            
            idPseudonimo = `user_${idDispositivo.substring(0, 8)}`;
            localStorage.setItem('id_pseudonimo', idPseudonimo);
            
            console.log("Creando nuevo usuario en BD:", idPseudonimo);
            
            await db.insert('usuarios_pseudonimos', {
                id_pseudonimo: idPseudonimo,
                dispositivo_hash: idDispositivo,
                fecha_creacion: new Date().toISOString(),
                nivel: 1,
                puntos_totales: 0,
                ultima_actividad: new Date().toISOString()
            });
            
            console.log("✓ Usuario creado exitosamente:", idPseudonimo);
        }

        initMapaPrincipal();
        await initReporteBache(config);
        await initReportePDI(config);
        await cargarBachesEnMapa();
        await cargarPdisEnMapa();

        document.getElementById('btn-reportar-bache').onclick = () => cambiarVista('view-reporte-bache');
        document.getElementById('btn-registrar-pdi').onclick = () => cambiarVista('view-reporte-pdi');
        document.getElementById('btn-mi-perfil').onclick = () => { cargarPerfil(); cambiarVista('view-perfil'); };
        document.getElementById('btn-cancelar-bache').onclick = () => cambiarVista('view-map');
        document.getElementById('btn-cancelar-pdi').onclick = () => cambiarVista('view-map');
        document.getElementById('btn-volver-mapa').onclick = () => cambiarVista('view-map');
        
        console.log("=== APLICACIÓN INICIADA CORRECTAMENTE ===");
    } catch (err) {
        console.error("Error crítico:", err);
        mostrarToast("Error al cargar.", "error");
    }
}

function initMapaPrincipal() {
    mapaPrincipal = L.map('map').setView(config.mapa.centro_default, config.mapa.zoom_inicial);
    L.tileLayer(config.mapa.tile_layer).addTo(mapaPrincipal);
    
    capaBaches = L.layerGroup().addTo(mapaPrincipal);
    capaPdis = L.layerGroup().addTo(mapaPrincipal);
    
    mapaPrincipal.on('click', (e) => {
        if (marcadorTemporal) mapaPrincipal.removeLayer(marcadorTemporal);
        marcadorTemporal = L.marker(e.latlng).addTo(mapaPrincipal);
    });
    
    agregarLeyendaMapa();
}

function agregarLeyendaMapa() {
    const leyenda = L.control({ position: 'bottomright' });
    leyenda.onAdd = function() {
        const div = L.DomUtil.create('div', 'leyenda-mapa');
        div.innerHTML = `
            <div><b>Baches</b></div>
            <div><span class="leyenda-color" style="background:#e74c3c"></span> Rojo</div>
            <div><span class="leyenda-color" style="background:#f39c12"></span> Amarillo</div>
            <div><span class="leyenda-color" style="background:#2ecc71"></span> Verde</div>
            <div style="margin-top:6px"><b>PDIs</b></div>
            <div><span class="leyenda-color" style="background:#e74c3c"></span> Salud</div>
            <div><span class="leyenda-color" style="background:#3498db"></span> Educación</div>
            <div><span class="leyenda-color" style="background:#f39c12"></span> Emergencia</div>
            <div><span class="leyenda-color" style="background:#2ecc71"></span> Abasto</div>
            <div><span class="leyenda-color" style="background:#9b59b6"></span> Alta Conc.</div>
        `;
        return div;
    };
    leyenda.addTo(mapaPrincipal);
}

window.onload = iniciarApp;

let mapaPdi, marcadorPdi;

async function initReportePDI(config) {
    mapaPdi = L.map('map-pdi').setView(config.mapa.centro_default, config.mapa.zoom_inicial);
    L.tileLayer(config.mapa.tile_layer).addTo(mapaPdi);
    
    mapaPdi.on('click', (e) => {
        if (marcadorPdi) mapaPdi.removeLayer(marcadorPdi);
        marcadorPdi = L.marker(e.latlng).addTo(mapaPdi);
    });

    document.getElementById('btn-usar-ubicacion-pdi').onclick = () => {
        navigator.geolocation.getCurrentPosition((pos) => {
            const latlng = [pos.coords.latitude, pos.coords.longitude];
            mapaPdi.setView(latlng, 16);
            if (marcadorPdi) mapaPdi.removeLayer(marcadorPdi);
            marcadorPdi = L.marker(latlng).addTo(mapaPdi);
        });
    };

    document.getElementById('pdi-radio').oninput = (e) => {
        document.getElementById('radio-val').textContent = e.target.value;
    };

    document.getElementById('form-pdi').onsubmit = async (e) => {
        e.preventDefault();
        if (!marcadorPdi) return mostrarToast('Selecciona una ubicación en el mapa', 'error');
        
        const lat = marcadorPdi.getLatLng().lat;
        const lon = marcadorPdi.getLatLng().lng;
        const nombre = document.getElementById('pdi-nombre').value;
        const categoria = document.getElementById('pdi-categoria').value;
        const subcategoria = document.getElementById('pdi-subcategoria').value || null;
        const radio = parseInt(document.getElementById('pdi-radio').value);
        const idUsuario = localStorage.getItem('id_pseudonimo');

        console.log("=== REPORTE PDI: ID de usuario ===", idUsuario);

        try {
            const pdi = await db.insert('pois', {
                nombre: nombre,
                categoria: categoria,
                subcategoria: subcategoria,
                ubicacion: `SRID=4326;POINT(${lon} ${lat})`,
                radio_influencia_m: radio,
                activo: true,
                id_pseudonimo: idUsuario
            });

            console.log("=== REPORTE PDI: PDI creado ===", pdi);

            const usuario = (await db.select('usuarios_pseudonimos', { id_pseudonimo: idUsuario }))[0];
            await db.update('usuarios_pseudonimos', { id_pseudonimo: idUsuario }, {
                puntos_totales: (usuario.puntos_totales || 0) + 15,
                ultima_actividad: new Date().toISOString()
            });

            await verificarEmblemas(idUsuario);
            
            if (typeof agregarPdiAlMapa === 'function') {
                agregarPdiAlMapa(pdi);
            }
            
            mostrarToast('¡PDI registrado! Ganaste 15 puntos');
            cambiarVista('view-map');
            document.getElementById('form-pdi').reset();
            if (marcadorPdi) mapaPdi.removeLayer(marcadorPdi);
        } catch (err) {
            console.error('Error al registrar PDI:', err);
            mostrarToast(`Error al registrar: ${err.message}`, 'error');
        }
    };
}