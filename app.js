let db;
let mapaPrincipal, marcadorTemporal;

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

async function iniciarApp() {
    try {
        console.log("Iniciando aplicación...");
        
        if (typeof config === 'undefined' || typeof supabase === 'undefined') {
            throw new Error("Falta config.js o la librería de Supabase no cargó.");
        }

        db = new DBConnector(config);

        let idPseudonimo = localStorage.getItem('id_pseudonimo');
        let usuarioExiste = false;

        // 1. VERIFICAR SI EL USUARIO REALMENTE EXISTE EN LA BASE DE DATOS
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

        // 2. CREAR USUARIO SI NO EXISTE O FALLÓ ANTERIORMENTE
        if (!idPseudonimo) {
            const fingerprint = navigator.userAgent + screen.width + screen.height;
            // Hash corto y seguro para el ID (21 caracteres en total)
            const hash = btoa(fingerprint).substring(0, 16);
            idPseudonimo = `user_${hash}`;
            localStorage.setItem('id_pseudonimo', idPseudonimo);
            
            // Hash acortado a 64 caracteres para respetar el límite VARCHAR(128) de la BD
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

function initMapaPrincipal() {
    mapaPrincipal = L.map('map').setView(config.mapa.centro_default, config.mapa.zoom_inicial);
    L.tileLayer(config.mapa.tile_layer).addTo(mapaPrincipal);
    
    mapaPrincipal.on('click', (e) => {
        if (marcadorTemporal) mapaPrincipal.removeLayer(marcadorTemporal);
        marcadorTemporal = L.marker(e.latlng).addTo(mapaPrincipal);
    });
}

window.onload = iniciarApp;