let mapaBache, marcadorBache;

async function initReporteBache(config) {
    mapaBache = L.map('map-bache').setView(config.mapa.centro_default, config.mapa.zoom_inicial);
    L.tileLayer(config.mapa.tile_layer).addTo(mapaBache);
    
    mapaBache.on('click', (e) => {
        if (marcadorBache) mapaBache.removeLayer(marcadorBache);
        marcadorBache = L.marker(e.latlng).addTo(mapaBache);
    });

    document.getElementById('btn-usar-ubicacion-bache').onclick = () => {
        navigator.geolocation.getCurrentPosition((pos) => {
            const latlng = [pos.coords.latitude, pos.coords.longitude];
            mapaBache.setView(latlng, 16);
            if (marcadorBache) mapaBache.removeLayer(marcadorBache);
            marcadorBache = L.marker(latlng).addTo(mapaBache);
        });
    };

    document.getElementById('check-foto').onchange = (e) => {
        document.getElementById('input-foto').hidden = !e.target.checked;
    };

    document.getElementById('form-bache').onsubmit = async (e) => {
        e.preventDefault();
        if (!marcadorBache) return mostrarToast('Selecciona una ubicación en el mapa', 'error');
        
        const lat = marcadorBache.getLatLng().lat;
        const lon = marcadorBache.getLatLng().lng;
        const cantidad = parseInt(document.getElementById('cantidad-baches').value);
        const fotoInput = document.getElementById('input-foto');
        const idUsuario = localStorage.getItem('id_pseudonimo');

        try {
            let fotoPath = null;
            if (fotoInput.files.length > 0) {
                const file = fotoInput.files[0];
                fotoPath = `baches/${idUsuario}_${Date.now()}.${file.name.split('.').pop()}`;
                await db.subirFoto(file, fotoPath);
            }

            const reporte = await db.insert('reportes_ciudadanos', {
                id_pseudonimo: idUsuario,
                ubicacion: `POINT(${lon} ${lat})`,
                cantidad_baches_decl: cantidad,
                foto_evidencia_path: fotoPath,
                fecha_reporte: new Date().toISOString(),
                estado: fotoPath ? 'validado' : 'pendiente'
            });

            const puntos = config.gamificacion.puntos_por_reporte + (fotoPath ? config.gamificacion.puntos_por_foto : 0);
            await db.update('usuarios_pseudonimos', { id_pseudonimo: idUsuario }, { 
                puntos_totales: supabase.rpc('incrementar_puntos', { cantidad: puntos }) // O manejo directo si RPC no existe
            });
            
            // Fallback de actualización directa si no hay RPC
            const usuario = await db.select('usuarios_pseudonimos', { id_pseudonimo: idUsuario });
            await db.update('usuarios_pseudonimos', { id_pseudonimo: idUsuario }, {
                puntos_totales: (usuario[0]?.puntos_totales || 0) + puntos
            });

            await verificarEmblemas(idUsuario);
            mostrarToast(`¡Reporte enviado! Ganaste ${puntos} puntos`);
            cambiarVista('view-map');
            document.getElementById('form-bache').reset();
            if (marcadorBache) mapaBache.removeLayer(marcadorBache);
        } catch (err) {
            mostrarToast('Error al enviar el reporte', 'error');
            console.error(err);
        }
    };
}