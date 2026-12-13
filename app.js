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

function generarUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

window.parsearGeometria = function(geomStr) {
    if (!geomStr) return null;
    
    let match = geomStr.match(/SRID=\d+;POINT\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) return [parseFloat(match[2]), parseFloat(match[1])];
    
    match = geomStr.match(/POINT\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) return [parseFloat(match[2]), parseFloat(match[1])];
    
    try {
        const json = JSON.parse(geomStr);
        if (json.type === 'Point' && json.coordinates && json.coordinates.length >= 2) {
            return [json.coordinates[1], json.coordinates[0]];
        }
    } catch (e) {}
    
    if (typeof geomStr === 'string' && geomStr.match(/^[0-9A-Fa-f]+$/)) {
        try {
            const bytes = new Uint8Array(geomStr.length / 2);
            for (let i = 0; i < geomStr.length; i += 2) {
                bytes[i / 2] = parseInt(geomStr.substr(i, 2), 16);
            }
            const littleEndian = bytes[0] === 1;
            const offset = 5; 
            const view = new DataView(bytes.buffer);
            const lon = view.getFloat64(offset, littleEndian);
            const lat = view.getFloat64(offset + 8, littleEndian);
            return [lat, lon];
        } catch (e) {}
    }
    return null;
};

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
        radius: 10, fillColor: color, color: '#fff', weight: 2, opacity: 1, fillOpacity: 0.8
    }).addTo(capaBaches);
    marker.bindPopup(`<b>Bache #${bache.id_bache.substring(0, 8)}</b><br>Estado: ${semaforo}`);
};

window.agregarPoiAlMapa = function(poi) {
    const coords = parsearGeometria(poi.ubicacion);
    if (!coords) return;
    const color = coloresPOI[poi.categoria] || '#95a5a6';
    const marker = L.circleMarker(coords, {
        radius: 8, fillColor: color, color: '#fff', weight: 2, opacity: 1, fillOpacity: 0.9
    }).addTo(capaPois);
    L.circle(coords, {
        radius: poi.radio_influencia_m || 200, color: color, fillColor: color, fillOpacity: 0.15, weight: 1, dashArray: '5, 5'
    }).addTo(capaPois);
    marker.bindPopup(`<b>${poi.nombre}</b><br>Categoría: ${poi.categoria}`);
};

async function cargarBachesEnMapa() {
    try {
        const { data: baches } = await db.client.from('baches_consolidados').select('*').limit(100);
        if (baches) {
            for (const bache of baches) {
                const { data: ipus } = await db.client.from('ipu_resultados').select('semaforo').eq('id_bache', bache.id_bache).limit(1);
                const semaforo = ipus && ipus.length > 0 ? ipus[0].semaforo : 'Verde';
                agregarBacheAlMapa(bache, semaforo);
            }
        }
    } catch (err) { console.error('Error cargando baches:', err); }
}

async function cargarPoisEnMapa() {
    try {
        const pois = await db.select('pois', { activo: true });
        if (pois) pois.forEach(p => agregarPoiAlMapa(p));
    } catch (err) { console.error('Error cargando POIs:', err); }
}

async function iniciarApp() {
    try {
        if (typeof config === 'undefined' || typeof supabase === 'undefined') throw new Error("Falta config.js o Supabase.");
        db = new DBConnector(config);

        // 1. Identificación segura de dispositivo (Caché local anónimo)
        let idDispositivo = localStorage.getItem('intelibache_device_id');
        if (!idDispositivo) {
            idDispositivo = generarUUID();
            localStorage.setItem('intelibache_device_id', idDispositivo);
        }

        // 2. Vincular dispositivo con pseudónimo en la BD
        let idPseudonimo = localStorage.getItem('id_pseudonimo');
        if (idPseudonimo) {
            const usuario = await db.select('usuarios_pseudonimos', { id_pseudonimo: idPseudonimo });
            if (!usuario || usuario.length === 0) {
                localStorage.removeItem('id_pseudonimo');
                idPseudonimo = null;
            }
        }

        if (!idPseudonimo) {
            idPseudonimo = `user_${idDispositivo.substring(0, 8)}`;
            localStorage.setItem('id_pseudonimo', idPseudonimo);
            
            await db.insert('usuarios_pseudonimos', {
                id_pseudonimo: idPseudonimo,
                dispositivo_hash: idDispositivo, // UUID seguro en lugar de fingerprint frágil
                fecha_creacion: new Date().toISOString(),
                nivel: 1,
                puntos_totales: 0,
                ultima_actividad: new Date().toISOString()
            });
        }

        initMapaPrincipal();
        await initReporteBache(config);
        await initReportePOI(config);
        await cargarBachesEnMapa();
        await cargarPoisEnMapa();

        document.getElementById('btn-reportar-bache').onclick = () => cambiarVista('view-reporte-bache');
        document.getElementById('btn-registrar-poi').onclick = () => cambiarVista('view-reporte-poi');
        document.getElementById('btn-mi-perfil').onclick = () => { cargarPerfil(); cambiarVista('view-perfil'); };
        document.getElementById('btn-cancelar-bache').onclick = () => cambiarVista('view-map');
        document.getElementById('btn-cancelar-poi').onclick = () => cambiarVista('view-map');
        document.getElementById('btn-volver-mapa').onclick = () => cambiarVista('view-map');
    } catch (err) {
        console.error("Error crítico:", err);
        mostrarToast("Error al cargar.", "error");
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