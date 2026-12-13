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
        
        const latRaw = marcadorBache.getLatLng().lat;
        const lonRaw = marcadorBache.getLatLng().lng;
        const lat = parseFloat(latRaw.toFixed(4));
        const lon = parseFloat(lonRaw.toFixed(4));
        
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
                ubicacion: `SRID=4326;POINT(${lon} ${lat})`,
                cantidad_baches_decl: cantidad,
                foto_evidencia_path: fotoPath,
                estado: fotoPath ? 'validado' : 'pendiente'
            });

            const bachesCercanos = await db.rpc('encontrar_bache_cercano', { 
                lon_param: lon, 
                lat_param: lat, 
                dist_metros: 50 
            });

            let idBache, bacheCreado;
            if (bachesCercanos && bachesCercanos.length > 0) {
                idBache = bachesCercanos[0].id_bache;
                await db.insert('votos_cantidad_baches', {
                    id_bache: idBache,
                    id_reporte: reporte.id_reporte,
                    cantidad_declarada: cantidad
                });
                bacheCreado = { id_bache: idBache, ubicacion: bachesCercanos[0].ubicacion, cantidad_baches: cantidad };
            } else {
                const nuevoBache = await db.insert('baches_consolidados', {
                    ubicacion: `SRID=4326;POINT(${lon} ${lat})`,
                    cantidad_baches: cantidad,
                    fuente_predominante: 'Ciudadano',
                    estado: 'abierto'
                });
                idBache = nuevoBache.id_bache;
                bacheCreado = nuevoBache;
            }

            const usuario = (await db.select('usuarios_pseudonimos', { id_pseudonimo: idUsuario }))[0];
            const puntos = config.gamificacion.puntos_por_reporte + (fotoPath ? config.gamificacion.puntos_por_foto : 0);
            
            await db.update('usuarios_pseudonimos', { id_pseudonimo: idUsuario }, {
                puntos_totales: (usuario.puntos_totales || 0) + puntos,
                ultima_actividad: new Date().toISOString()
            });

            await verificarEmblemas(idUsuario);
            
            // Agregar el bache al mapa principal
            if (typeof agregarBacheAlMapa === 'function') {
                agregarBacheAlMapa(bacheCreado, 'Verde');
            }
            
            mostrarToast(`¡Reporte enviado! Ganaste ${puntos} puntos`);
            cambiarVista('view-map');
            document.getElementById('form-bache').reset();
            if (marcadorBache) mapaBache.removeLayer(marcadorBache);
        } catch (err) {
            console.error('Error al enviar reporte:', err);
            mostrarToast(`Error al enviar: ${err.message}`, 'error');
        }
    };
}