let db;
let mapaPrincipal, marcadorTemporal;
let capaBaches, capaPois;

const coloresSemaforo = {
    'Verde': '#2ecc71',
    'Amarillo': '#f39c12',
    'Rojo': '#e74c3c'
};

const coloresPOI = {
    'Salud': '#e74c3c',
    'Educacion': '#3498db',
    'Emergencia': '#f39c12',
    'Abasto': '#2ecc71',
    'Alta_Concurrencia': '#9b59b6'
};

function parsearGeometria(geomStr) {
    if (!geomStr) {
        console.warn("parsearGeometria: geomStr es null o undefined");
        return null;
    }
    
    console.log("parsearGeometria input:", geomStr);
    
    // Formato EWKT: SRID=4326;POINT(lon lat)
    let match = geomStr.match(/SRID=\d+;POINT\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) {
        const lon = parseFloat(match[1]);
        const lat = parseFloat(match[2]);
        console.log("Parseado EWKT:", [lat, lon]);
        return [lat, lon];
    }
    
    // Formato WKT simple: POINT(lon lat)
    match = geomStr.match(/POINT\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) {
        const lon = parseFloat(match[1]);
        const lat = parseFloat(match[2]);
        console.log("Parseado WKT:", [lat, lon]);
        return [lat, lon];
    }
    
    // Formato JSON de PostGIS: {"type":"Point","coordinates":[lon,lat]}
    try {
        const json = JSON.parse(geomStr);
        if (json.type === 'Point' && json.coordinates && json.coordinates.length >= 2) {
            const lon = json.coordinates[0];
            const lat = json.coordinates[1];
            console.log("Parseado JSON:", [lat, lon]);
            return [lat, lon];
        }
    } catch (e) {
        // No es JSON, continuar
    }
    
    console.error("No se pudo parsear la geometría:", geomStr);
    return null;
}

window.cambiarVista = function(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(viewId).classList.add('active');
    setTimeout(() => {
        if (viewId === 'view-reporte-bache' && typeof mapaBache !== 'undefined') mapaBache.invalidateSize();
        if (viewId === 'view-reporte-poi' && typeof mapaPoi !== 'undefined') mapaPoi.invalidateSize();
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

// Función global para centrar el mapa en una ubicación desde el perfil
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

window.agregarPoiAlMapa = function(poi) {
    const coords = parsearGeometria(poi.ubicacion);
    if (!coords) return;
    
    const color = coloresPOI[poi.categoria] || '#95a5a6';
    const marker = L.circleMarker(coords, {
        radius: 8, fillColor: color, color: '#fff',
        weight: 2, opacity: 1, fillOpacity: 0.9
    }).addTo(capaPois);
    
    L.circle(coords, {
        radius: poi.radio_influencia_m || 200,
        color: color, fillColor: color, fillOpacity: 0.15,
        weight: 1, dashArray: '5, 5'
    }).addTo(capaPois);
    
    marker.bindPopup(`<b>${poi.nombre}</b><br>Categoría: ${poi.categoria}<br>Radio: ${poi.radio_influencia_m}m`);
};

async function cargarBachesEnMapa() {
    try {
        // Consulta simple sin join complejo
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

        // Obtener IPU de cada bache por separado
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

async function cargarPoisEnMapa() {
    try {
        const pois = await db.select('pois', { activo: true });
        if (!pois || pois.length === 0) {
            console.log('No hay POIs en la BD');
            return;
        }
        pois.forEach(p => agregarPoiAlMapa(p));
        console.log(`Cargados ${pois.length} POIs en el mapa`);
    } catch (err) {
        console.error('Error crítico al cargar POIs:', err);
    }
}

async function iniciarApp() {
    try {
        console.log("Iniciando aplicación...");
        
        if (typeof config === 'undefined' || typeof supabase === 'undefined') {
            throw new Error("Falta config.js o la librería de Supabase no cargó.");
        }

        db = new DBConnector(config);

        let idPseudonimo = localStorage.getItem('id_pseudonimo');
        console.log("ID en localStorage:", idPseudonimo);

        if (idPseudonimo) {
            console.log("Verificando si el usuario existe en la BD...");
            try {
                const usuario = await db.select('usuarios_pseudonimos', { id_pseudonimo: idPseudonimo });
                console.log("Resultado de la consulta:", usuario);
                
                if (usuario && usuario.length > 0) {
                    console.log("✓ Usuario verificado en BD:", idPseudonimo);
                } else {
                    console.warn("✗ ID en localStorage no encontrado en BD. Se limpiará y recreará.");
                    localStorage.removeItem('id_pseudonimo');
                    idPseudonimo = null;
                }
            } catch (err) {
                console.error("Error al verificar usuario:", err);
                // Si falla la verificación, asumimos que no existe y lo recreamos
                localStorage.removeItem('id_pseudonimo');
                idPseudonimo = null;
            }
        }

        if (!idPseudonimo) {
            console.log("Creando nuevo usuario...");
            const fingerprint = navigator.userAgent + screen.width + screen.height;
            const hash = btoa(fingerprint).substring(0, 16);
            idPseudonimo = `user_${hash}`;
            localStorage.setItem('id_pseudonimo', idPseudonimo);
            
            try {
                await db.insert('usuarios_pseudonimos', {
                    id_pseudonimo: idPseudonimo,
                    dispositivo_hash: btoa(fingerprint + Date.now()).substring(0, 64),
                    fecha_creacion: new Date().toISOString(),
                    nivel: 1,
                    puntos_totales: 0,
                    ultima_actividad: new Date().toISOString()
                });
                console.log("✓ Usuario creado exitosamente en BD:", idPseudonimo);
            } catch (err) {
                console.error("Error al crear usuario:", err);
                if (err.code === '23505') { // Código de violación de unicidad
                    console.warn("El usuario ya existe. Continuando...");
                } else {
                    throw err;
                }
            }
        }

        initMapaPrincipal();
        await initReporteBache(config);
        await initReportePOI(config);
        
        await cargarBachesEnMapa();
        await cargarPoisEnMapa();

        document.getElementById('btn-reportar-bache').onclick = () => cambiarVista('view-reporte-bache');
        document.getElementById('btn-registrar-poi').onclick = () => cambiarVista('view-reporte-poi');
        document.getElementById('btn-mi-perfil').onclick = () => {
            cargarPerfil();
            cambiarVista('view-perfil');
        };
        document.getElementById('btn-cancelar-bache').onclick = () => cambiarVista('view-map');
        document.getElementById('btn-cancelar-poi').onclick = () => cambiarVista('view-map');
        document.getElementById('btn-volver-mapa').onclick = () => cambiarVista('view-map');
        
        console.log("✓ Aplicación iniciada correctamente.");
    } catch (err) {
        console.error("Error crítico al iniciar la app:", err);
        mostrarToast("Error al cargar. Revisa la consola (F12).", "error");
    }
}

function initMapaPrincipal() {
    mapaPrincipal = L.map('map').setView(config.mapa.centro_default, config.mapa.zoom_inicial);
    L.tileLayer(config.mapa.tile_layer).addTo(mapaPrincipal);
    
    capaBaches = L.layerGroup().addTo(mapaPrincipal);
    capaPois = L.layerGroup().addTo(mapaPrincipal);
    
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
            <div style="margin-top:6px"><b>POIs</b></div>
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