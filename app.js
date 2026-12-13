let db;
let config;
let mapaPrincipal, marcadorTemporal;

async function iniciarApp() {
    const configResponse = await fetch('config.json');
    config = await configResponse.json();
    db = new DBConnector(config);

    let idPseudonimo = localStorage.getItem('id_pseudonimo');
    if (!idPseudonimo) {
        const fingerprint = navigator.userAgent + screen.width + screen.height;
        const hash = btoa(fingerprint).substring(0, 16);
        idPseudonimo = `user_${hash}`;
        localStorage.setItem('id_pseudonimo', idPseudonimo);
        
        await db.insert('usuarios_pseudonimos', {
            id_pseudonimo: idPseudonimo,
            dispositivo_hash: btoa(fingerprint + Date.now()),
            fecha_creacion: new Date().toISOString(),
            nivel: 1,
            puntos_totales: 0,
            ultima_actividad: new Date().toISOString()
        });
    }

    initMapaPrincipal();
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
}

function initMapaPrincipal() {
    mapaPrincipal = L.map('map').setView(config.mapa.centro_default, config.mapa.zoom_inicial);
    L.tileLayer(config.mapa.tile_layer).addTo(mapaPrincipal);
    
    mapaPrincipal.on('click', (e) => {
        if (marcadorTemporal) mapaPrincipal.removeLayer(marcadorTemporal);
        marcadorTemporal = L.marker(e.latlng).addTo(mapaPrincipal);
    });
}

function cambiarVista(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(viewId).classList.add('active');
    
    if (viewId === 'view-reporte-bache') setTimeout(() => mapaBache.invalidateSize(), 100);
    if (viewId === 'view-reporte-poi') setTimeout(() => mapaPoi.invalidateSize(), 100);
    if (viewId === 'view-map') setTimeout(() => mapaPrincipal.invalidateSize(), 100);
}

function mostrarToast(mensaje, tipo = 'success') {
    const toast = document.getElementById('toast');
    toast.textContent = mensaje;
    toast.style.background = tipo === 'error' ? 'var(--red)' : 'var(--dark)';
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 3000);
}

window.onload = iniciarApp;