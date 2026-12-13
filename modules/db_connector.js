class DBConnector {
    constructor(config) {
        this.client = supabase.createClient(config.supabase_url, config.supabase_anon_key);
    }

    async select(tabla, filtros = {}) {
        let query = this.client.from(tabla).select('*');
        for (const [key, value] of Object.entries(filtros)) {
            query = query.eq(key, value);
        }
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    }

    async insert(tabla, datos) {
        const { data, error } = await this.client.from(tabla).insert(datos).select();
        if (error) throw error;
        return data[0];
    }

    async update(tabla, filtro, datos) {
        let query = this.client.from(tabla).update(datos);
        for (const [key, value] of Object.entries(filtro)) {
            query = query.eq(key, value);
        }
        const { data, error } = await query.select();
        if (error) throw error;
        return data;
    }

    async rpc(nombreFuncion, parametros = {}) {
        const { data, error } = await this.client.rpc(nombreFuncion, parametros);
        if (error) throw error;
        return data;
    }

    async subirFoto(archivo, ruta) {
        const { data, error } = await this.client.storage
            .from('evidencias')
            .upload(ruta, archivo, { upsert: true });
        if (error) throw error;
        return data.path;
    }
}