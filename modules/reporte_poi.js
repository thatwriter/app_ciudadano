let mapaPoi, marcadorPoi;

async function initReportePOI(config) {
    mapaPoi = L.map('map-poi').setView(config.mapa.centro_default, config.mapa.zoom_inicial);
    L.tileLayer(config.mapa.tile_layer).addTo(mapaPoi);
    
    mapaPoi.on('click', (e) => {
        if (marcadorPoi) mapaPoi.removeLayer(marcadorPoi);
        marcadorPoi = L.marker(e.latlng).addTo(mapaPoi);
    });

    document.getElementById('btn-usar-ubicacion-poi').onclick = () => {
        navigator.geolocation.getCurrentPosition((pos) => {
            const latlng = [pos.coords.latitude, pos.coords.longitude];
            mapaPoi.setView(latlng, 16);
            if (marcadorPoi) mapaPoi.removeLayer(marcadorPoi);
            marcadorPoi = L.marker(latlng).addTo(mapaPoi);
        });
    };

    document.getElementById('poi-radio').oninput = (e) => {
        document.getElementById('radio-val').textContent = e.target.value;
    };

    document.getElementById('form-poi').onsubmit = async (e) => {
        e.preventDefault();
        if (!marcadorPoi) return mostrarToast('Selecciona una ubicación en el mapa', 'error');
        
        const lat = marcadorPoi.getLatLng().lat;
        const lon = marcadorPoi.getLatLng().lng;
        const nombre = document.getElementById('poi-nombre').value;
        const categoria = document.getElementById('poi-categoria').value;
        const subcategoria = document.getElementById('poi-subcategoria').value || null;
        const radio = parseInt(document.getElementById('poi-radio').value);
        const idUsuario = localStorage.getItem('id_pseudonimo');

        console.log("=== REPORTE POI: ID de usuario ===", idUsuario);

        try {
            const poi = await db.insert('pois', {
                nombre: nombre,
                categoria: categoria,
                subcategoria: subcategoria,
                ubicacion: `SRID=4326;POINT(${lon} ${lat})`,
                radio_influencia_m: radio,
                activo: true,
                id_pseudonimo: idUsuario // Agregar el ID del usuario
            });

            console.log("=== REPORTE POI: POI creado ===", poi);

            const usuario = (await db.select('usuarios_pseudonimos', { id_pseudonimo: idUsuario }))[0];
            await db.update('usuarios_pseudonimos', { id_pseudonimo: idUsuario }, {
                puntos_totales: (usuario.puntos_totales || 0) + 15,
                ultima_actividad: new Date().toISOString()
            });

            await verificarEmblemas(idUsuario);
            
            if (typeof agregarPoiAlMapa === 'function') {
                agregarPoiAlMapa(poi);
            }
            
            mostrarToast('¡POI registrado! Ganaste 15 puntos');
            cambiarVista('view-map');
            document.getElementById('form-poi').reset();
            if (marcadorPoi) mapaPoi.removeLayer(marcadorPoi);
        } catch (err) {
            console.error('Error al registrar POI:', err);
            mostrarToast(`Error al registrar: ${err.message}`, 'error');
        }
    };
}