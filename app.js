let db;
let mapaPrincipal, marcadorTemporal;
let capaBaches, capaPois;

// Colores del semáforo según IPU
const coloresSemaforo = {
    'Verde': '#2ecc71',
    'Amarillo': '#f39c12',
    'Rojo': '#e74c3c'
};

// Colores por categoría de POI
const coloresPOI = {
    'Salud': '#e74c3c',
    'Educacion': '#3498db',
    'Emergencia': '#f39c12',
    'Abasto': '#2ecc71',
    'Alta_Concurrencia': '#9b59b6'
};

// Parser de geometría PostGIS (EWKT → [lat, lng])
function parsearGeometria(geomStr) {
    if (!geomStr) return null;
    const match = geomStr.match(/POINT\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) {
        return [parseFloat(match[2]), parseFloat(match[1])];
    }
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

// Exponer funciones para que los módulos las usen
window.agregarBacheAlMapa = function(bache, semaforo) {
    const coords = parsearGeometria(bache.ubicacion);
    if (!coords) return;
    
    const color = coloresSemaforo[semaforo] || '#95a5a6';
    const marker = L.circleMarker(coords, {
        radius: 10,
        fillColor: color,
        color: '#fff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.8
    }).addTo(capaBaches);
    
    marker.bindPopup(`<b>Bache #${bache.id_bache.substring(0, 8)}</b><br>Estado: ${semaforo}<br>Cantidad: ${bache.cantidad_baches}`);
};

window.agregarPoiAlMapa = function(poi) {
    const coords = parsearGeometria(poi.ubicacion);
    if (!coords) return;
    
    const color = coloresPOI[poi.categoria] || '#95a5a6';
    const marker = L.circleMarker(coords, {
        radius: 8,
        fillColor: color,
        color: '#fff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9
    }).addTo(capaPois);
    
    // Círculo de radio de influencia
    const radioCircle = L.circle(coords, {
        radius: poi.radio_influencia_m || 200,
        color: color,
        fillColor: color,
        fillOpacity: 0.15,
        weight: 1,
        dashArray: '5, 5'
    }).addTo(capaPois);
    
    marker.bindPopup(`<b>${poi.nombre}</b><br>Categoría: ${poi.categoria}<br>Radio: ${poi.radio_influencia_m}m`);
};

async function cargarBachesEnMapa() {
    try {
        const baches = await db.client
            .from('baches_consolidados')
            .select('*, ipu_resultados(semaforo)')
            .eq('estado', 'abierto');
        
        if (baches.data) {
            baches.data.forEach(b => {
                const semaforo = b.ipu_resultados?.[0]?.semaforo || 'Verde';
                agregarBacheAlMapa(b, semaforo);
            });
        }
    } catch (err) {
        console.warn('No se pudieron cargar baches:', err);
    }
}

async function cargarPoisEnMapa() {
    try {
        const pois = await db.select('pois', { activo: true });
        pois.forEach(p => agregarPoiAlMapa(p));
    } catch (err) {
        console.warn('No se pudieron cargar POIs:', err);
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
        let usuarioExiste = false;

        if (idPseudonimo) {
            const usuario = await db.select('usuarios_pseudonimos', { id_pseudonimo: idPseudonimo });
            if (usuario && usuario.length > 0) {
                usuarioExiste = true;
                console.log("Usuario verificado en BD:", idPseudonimo);
            } else {
                console.warn("ID en localStorage no encontrado en BD. Se limpiará y recreará.");
                localStorage.removeItem('id_pseudonimo');
                idPseudonimo = null;
            }
        }

        if (!idPseudonimo) {
            const fingerprint = navigator.userAgent + screen.width + screen.height;
            const hash = btoa(fingerprint).substring(0, 16);
            idPseudonimo = `user_${hash}`;
            localStorage.setItem('id_pseudonimo', idPseudonimo);
            
            const dispositivoHashSeguro = btoa(fingerprint + Date.now()).substring(0, 64);
            
            await db.insert('usuarios_pseudonimos', {
                id_pseudonimo: idPseudonimo,
                dispositivo_hash: dispositivoHashSeguro,
                fecha_creacion: new Date().toISOString(),
                nivel: 1,
                puntos_totales: 0,
                ultima_actividad: new Date().toISOString()
            });
            console.log("Usuario creado exitosamente en BD:", idPseudonimo);
        }

        initMapaPrincipal();
        await cargarBachesEnMapa();
        await cargarPoisEnMapa();
        await initReporteBache(config);
        await initReportePOI(config);

        document.getElementById('btn-reportar-bache').onclick = () => cambiarVista('view-reporte-bache');
        document.getElementById('btn-registrar-poi').onclick = () => cambiarVista('view-reporte-poi');
        document.getElementById('btn-mi-perfil').onclick = () => {
            cargarPerfil();
            cambiarVista('view-perfil');
        };
        document.getElementById('btn-cancelar-bache').onclick = () => cambiarVista('view-map');
        document.getElementById('btn-cancelar-poi').onclick = () => cambiarVista('view-map');
        document.getElementById('btn-volver-mapa').onclick = () => cambiarVista('view-map');
        
        console.log("Aplicación iniciada y botones vinculados correctamente.");
    } catch (err) {
        console.error("Error crítico al iniciar la app:", err);
        mostrarToast("Error al cargar. Revisa la consola (F12).", "error");
    }
}
function agregarLeyendaMapa() {
    const leyenda = L.control({ position: 'bottomright' });
    leyenda.onAdd = function() {
        const div = L.DomUtil.create('div', 'leyenda-mapa');
        div.innerHTML = `
            <div><b>Baches</b></div>
            <div><span class="leyenda-color" style="background:#e74c3c"></span> Rojo (Crítico)</div>
            <div><span class="leyenda-color" style="background:#f39c12"></span> Amarillo (Moderado)</div>
            <div><span class="leyenda-color" style="background:#2ecc71"></span> Verde (Estable)</div>
            <div style="margin-top:6px"><b>POIs</b></div>
            <div><span class="leyenda-color" style="background:#e74c3c"></span> Salud</div>
            <div><span class="leyenda-color" style="background:#3498db"></span> Educación</div>
            <div><span class="leyenda-color" style="background:#f39c12"></span> Emergencia</div>
            <div><span class="leyenda-color" style="background:#2ecc71"></span> Abasto</div>
            <div><span class="leyenda-color" style="background:#9b59b6"></span> Alta Concurrencia</div>
        `;
        return div;
    };
    leyenda.addTo(mapaPrincipal);
}

function initMapaPrincipal() {
    mapaPrincipal = L.map('map').setView(config.mapa.centro_default, config.mapa.zoom_inicial);
    L.tileLayer(config.mapa.tile_layer).addTo(mapaPrincipal);
    
    capaBaches = L.layerGroup().addTo(mapaPrincipal);
    capaPois = L.layerGroup().addTo(mapaPrincipal);
    agregarLeyendaMapa()
    
    mapaPrincipal.on('click', (e) => {
        if (marcadorTemporal) mapaPrincipal.removeLayer(marcadorTemporal);
        marcadorTemporal = L.marker(e.latlng).addTo(mapaPrincipal);
    });
}

window.onload = iniciarApp;