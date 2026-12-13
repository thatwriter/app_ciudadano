# Intelibache - Aplicación Ciudadana

## Despliegue
1. Configura las credenciales en `config.json` con tu URL y clave anónima de Supabase.
2. Asegúrate de tener las tablas `usuarios_pseudonimos`, `reportes_ciudadanos`, `pois`, `baches_consolidados` y `logros_gamificacion` creadas en Supabase.
3. Crea un bucket de almacenamiento en Supabase llamado `evidencias` con políticas de acceso público de escritura.
4. Despliega los archivos en cualquier hosting estático (Netlify, Vercel, GitHub Pages) o ejecuta localmente:
   ```bash
   npx serve .
   # o
   python -m http.server 8080