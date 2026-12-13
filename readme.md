# Intelibache - Aplicación Ciudadana

## Despliegue
1. Configura las credenciales en `config.json` con tu URL y clave anónima de Supabase.
2. Asegúrate de tener la extensión PostGIS habilitada en tu proyecto de Supabase (`create extension postgis;`).
3. Crea la función RPC en Supabase para la búsqueda espacial de baches cercanos:
   ```sql
   create or replace function encontrar_bache_cercano(lon_param float, lat_param float, dist_metros float)
   returns table (id_bache uuid, ubicacion geometry) as $$
   begin
     return query
     select b.id_bache, b.ubicacion
     from public.baches_consolidados b
     where ST_DWithin(b.ubicacion::geometry, ST_MakePoint(lon_param, lat_param)::geography, dist_metros);
   end;
   $$ language plpgsql;