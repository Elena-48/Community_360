/**
 * ============================================================================
 * PROYECTO: FASE 2 - LIMPIEZA DE DATOS, PROCESAMIENTO Y CARGA EN LA NUBE (ETL)
 * ============================================================================
 * Descripción: Script automatizado de extracción, transformación y carga (ETL)
 * para procesar los datasets de la comunidad virtual, aplicar reglas de negocio
 * y privacidad (GDPR/Habeas Data), generar archivos depurados de auditoría y
 * cargar los datos estructurados en PostgreSQL (Aiven Cloud).
 * ============================================================================
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const { Client } = require('pg');

// Configuración de rutas
const DIR_DATOS = path.join(__dirname, 'datos');
const DIR_DEPURADOS = path.join(__dirname, 'datos_depurados');
const PATH_USUARIOS_CSV = path.join(DIR_DATOS, 'comunidad_virtual_usuarios.csv');
const PATH_INTERACCIONES_CSV = path.join(DIR_DATOS, 'comunidad_virtual_1000_interacciones.csv');

// Crear directorio de archivos depurados si no existe
if (!fs.existsSync(DIR_DEPURADOS)) {
    fs.mkdirSync(DIR_DEPURADOS, { recursive: true });
}

// ============================================================================
// FUNCIONES AUXILIARES DE TRANSFORMACIÓN Y LIMPIEZA
// ============================================================================

/**
 * Elimina caracteres BOM (Byte Order Mark) y espacios en los encabezados
 */
function cleanKey(key) {
    return key.replace(/^\ufeff/, '').trim();
}

/**
 * Limpia y recorta todas las propiedades de un registro
 */
function cleanRow(row) {
    const cleaned = {};
    for (const k in row) {
        const val = row[k];
        cleaned[cleanKey(k)] = typeof val === 'string' ? val.trim() : val;
    }
    return cleaned;
}

/**
 * Convierte fechas en formato DD/MM/YYYY a formato ISO/PostgreSQL YYYY-MM-DD
 */
function parseDateDDMMYYYY(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const parts = dateStr.trim().split('/');
    if (parts.length === 3) {
        const day = parts[0].padStart(2, '0');
        const month = parts[1].padStart(2, '0');
        const year = parts[2];
        return `${year}-${month}-${day}`;
    }
    return dateStr;
}

/**
 * Convierte valores de texto o números a booleanos de forma estricta
 */
function parseBoolean(val) {
    if (val === null || val === undefined) return false;
    const str = String(val).trim().toLowerCase();
    return str === 'si' || str === '1' || str === 'true' || str === 's';
}

/**
 * Parsea un entero o retorna 0 / null
 */
function parseIntSafe(val, defaultVal = 0) {
    if (val === null || val === undefined || val === '') return defaultVal;
    const parsed = parseInt(val, 10);
    return isNaN(parsed) ? defaultVal : parsed;
}

/**
 * Parsea un flotante o retorna null
 */
function parseFloatSafe(val) {
    if (val === null || val === undefined || val === '') return null;
    const parsed = parseFloat(val);
    return isNaN(parsed) ? null : parsed;
}

/**
 * Convierte un arreglo de objetos en texto con formato CSV estándar
 */
function arrayToCSV(records) {
    if (!records || records.length === 0) return '';
    const headers = Object.keys(records[0]);
    const headerLine = headers.join(',');
    const lines = records.map(rec => {
        return headers.map(h => {
            let val = rec[h];
            if (val === null || val === undefined) return '';
            val = String(val);
            if (val.includes(',') || val.includes('"') || val.includes('\n')) {
                return `"${val.replace(/"/g, '""')}"`;
            }
            return val;
        }).join(',');
    });
    return [headerLine, ...lines].join('\n');
}

/**
 * Lee un archivo CSV aplicando limpieza de encabezados y valores
 */
function readCSV(filePath) {
    return new Promise((resolve, reject) => {
        const rows = [];
        fs.createReadStream(filePath)
            .pipe(csv({ mapHeaders: ({ header }) => cleanKey(header) }))
            .on('data', (data) => rows.push(cleanRow(data)))
            .on('end', () => resolve(rows))
            .on('error', (err) => reject(err));
    });
}

// ============================================================================
// PROCESO PRINCIPAL (ETL)
// ============================================================================

async function runETL() {
    console.log('================================================================');
    console.log(' INICIANDO PROCESO ETL');
    console.log('================================================================\n');

    // --------------------------------------------------------------------------
    // ETAPA 1: EXTRACCIÓN Y LECTURA DE ARCHIVOS ORIGINALES
    // --------------------------------------------------------------------------
    console.log('--- [ETAPA 1] Extracción y Lectura de Archivos Originales ---');
    if (!fs.existsSync(PATH_USUARIOS_CSV)) {
        throw new Error(`No se encontró el archivo de usuarios en: ${PATH_USUARIOS_CSV}`);
    }
    if (!fs.existsSync(PATH_INTERACCIONES_CSV)) {
        throw new Error(`No se encontró el archivo de interacciones en: ${PATH_INTERACCIONES_CSV}`);
    }

    const rawUsuarios = await readCSV(PATH_USUARIOS_CSV);
    const rawInteracciones = await readCSV(PATH_INTERACCIONES_CSV);
    console.log(`✓ Registros brutos leídos en usuarios: ${rawUsuarios.length}`);
    console.log(`✓ Registros brutos leídos en interacciones: ${rawInteracciones.length}\n`);

    // --------------------------------------------------------------------------
    // ETAPA 2: ELIMINACIÓN DE DUPLICADOS (ACTIVIDAD 1 DEL PDF)
    // --------------------------------------------------------------------------
    console.log('--- [ETAPA 2] Detección y Eliminación de Duplicados ---');
    const userIds = new Set();
    const userAliases = new Set();
    const cleanUsuariosList = [];
    let userDuplicates = 0;

    for (const u of rawUsuarios) {
        if (!u.id_usuario || userIds.has(u.id_usuario) || (u.alias && userAliases.has(u.alias))) {
            userDuplicates++;
            continue;
        }
        userIds.add(u.id_usuario);
        if (u.alias) userAliases.add(u.alias);
        cleanUsuariosList.push(u);
    }
    console.log(`✓ Duplicados eliminados en usuarios: ${userDuplicates}`);
    console.log(`✓ Usuarios únicos procesables: ${cleanUsuariosList.length}`);

    const interIds = new Set();
    const cleanInterList = [];
    let interDuplicates = 0;

    for (const i of rawInteracciones) {
        if (!i.id_interaccion || interIds.has(i.id_interaccion)) {
            interDuplicates++;
            continue;
        }
        interIds.add(i.id_interaccion);
        cleanInterList.push(i);
    }
    console.log(`✓ Duplicados eliminados en interacciones: ${interDuplicates}`);
    console.log(`✓ Interacciones únicas procesables: ${cleanInterList.length}\n`);

    // --------------------------------------------------------------------------
    // ETAPA 3 & 4: NORMALIZACIÓN, REGLAS DE PRIVACIDAD Y VALIDACIÓN DE TIPOS
    // --------------------------------------------------------------------------
    console.log('--- [ETAPA 3 & 4] Normalización, Privacidad y Validación de Datos ---');

    // Mapa de usuarios con su consentimiento para validar interacciones
    const consentUserMap = new Map();
    const processedUsuarios = [];
    const processedUbicaciones = [];
    let usersWithoutConsentCount = 0;

    for (const u of cleanUsuariosList) {
        const consent = parseBoolean(u.consentimiento_datos);
        consentUserMap.set(u.id_usuario, consent);

        if (!consent) {
            usersWithoutConsentCount++;
        }

        // Objeto entidad: usuarios
        processedUsuarios.push({
            id_usuario: u.id_usuario,
            alias: u.alias,
            fecha_ingreso: parseDateDDMMYYYY(u.fecha_ingreso),
            rango_edad: u.rango_edad || 'No especificado',
            especie_fursona: u.especie_fursona || 'Desconocido',
            interes_principal: u.interes_principal || 'General',
            plataforma_principal: u.plataforma_principal || 'Web',
            es_artista: parseBoolean(u.es_artista),
            mensajes_30d: parseIntSafe(u.mensajes_30d, 0),
            reacciones_30d: parseIntSafe(u.reacciones_30d, 0),
            eventos_asistidos: parseIntSafe(u.eventos_asistidos, 0),
            comisiones_compradas: parseIntSafe(u.comisiones_compradas, 0),
            sentimiento_promedio: parseFloatSafe(u.sentimiento_promedio) || 0.0,
            ultima_actividad: parseDateDDMMYYYY(u.ultima_actividad),
            estatus: u.estatus || 'activo',
            consentimiento_datos: consent
        });

        // Objeto entidad: ubicaciones_usuario
        // Regla 6: Eliminación de ciudad, coordenadas y demás info geográfica si consentimiento = 'no'
        processedUbicaciones.push({
            id_usuario: u.id_usuario,
            pais: consent ? (u.pais || null) : null,
            estado: consent ? (u.estado || null) : null,
            ciudad: consent ? (u.ciudad || null) : null,
            latitud: consent ? parseFloatSafe(u.latitud) : null,
            longitud: consent ? parseFloatSafe(u.longitud) : null,
            zona_horaria: consent ? (u.zona_horaria || null) : null
        });
    }

    console.log(`✓ Usuarios con consentimiento = 'no' depurados de datos geográficos: ${usersWithoutConsentCount}`);

    // Catálogos base: canales y etiquetas
    const uniqueCanales = new Set();
    const uniqueEtiquetas = new Set();

    cleanInterList.forEach(i => {
        if (i.canal) uniqueCanales.add(i.canal.trim());
        if (i.etiquetas) {
            i.etiquetas.split('|').forEach(t => {
                const cleanTag = t.trim();
                if (cleanTag) uniqueEtiquetas.add(cleanTag);
            });
        }
    });

    const canalesList = Array.from(uniqueCanales).map(nombre_canal => ({ nombre_canal }));
    const etiquetasList = Array.from(uniqueEtiquetas).map(nombre => ({ nombre }));
    console.log(`✓ Catálogo Canales detectados (${canalesList.length}): ${canalesList.map(c => c.nombre_canal).join(', ')}`);
    console.log(`✓ Catálogo Etiquetas detectadas (${etiquetasList.length}): ${etiquetasList.map(e => e.nombre).join(', ')}\n`);

    // --------------------------------------------------------------------------
    // ETAPA 5: INTEGRIDAD REFERENCIAL Y AISLAMIENTO A CUARENTENA
    // --------------------------------------------------------------------------
    console.log('--- [ETAPA 5] Verificación de Integridad Referencial y Cuarentena ---');
    const validInteracciones = [];
    const cuarentenaInteracciones = [];
    const interaccionEtiquetasRelations = [];

    for (const i of cleanInterList) {
        const isOrphan = !consentUserMap.has(i.id_usuario);
        const hasInvalidTimestamp = !i.timestamp || isNaN(Date.parse(i.timestamp));
        const hasInvalidSentimiento = i.sentimiento === '' || isNaN(parseFloat(i.sentimiento));
        const hasInvalidLongitud = i.longitud_texto === '' || isNaN(parseInt(i.longitud_texto, 10));
        const hasInvalidReacciones = i.reacciones_recibidas === '' || isNaN(parseInt(i.reacciones_recibidas, 10));

        const quarantineReasons = [];
        if (isOrphan) quarantineReasons.push(`Usuario inexistente (${i.id_usuario})`);
        if (hasInvalidTimestamp) quarantineReasons.push('Timestamp inválido');
        if (hasInvalidSentimiento) quarantineReasons.push('Sentimiento no numérico');
        if (hasInvalidLongitud) quarantineReasons.push('Longitud texto no numérica');
        if (hasInvalidReacciones) quarantineReasons.push('Reacciones recibidas no numérica');

        if (quarantineReasons.length > 0) {
            // Mandar a interacciones_cuarentena
            cuarentenaInteracciones.push({
                id_interaccion: i.id_interaccion,
                id_usuario_origen: i.id_usuario,
                timestamp: hasInvalidTimestamp ? null : new Date(i.timestamp).toISOString(),
                canal: i.canal || null,
                tipo: i.tipo || null,
                texto: i.texto || null,
                tema: i.tema || null,
                sentimiento: parseFloatSafe(i.sentimiento),
                idioma: i.idioma || null,
                dispositivo: i.dispositivo || null,
                longitud_texto: parseIntSafe(i.longitud_texto, null),
                reacciones_recibidas: parseIntSafe(i.reacciones_recibidas, null),
                etiquetas_raw: i.etiquetas || null,
                motivo_aislamiento: quarantineReasons.join('; '),
                fecha_cuarentena: new Date().toISOString()
            });
        } else {
            // Interacción válida
            const userConsent = consentUserMap.get(i.id_usuario);
            validInteracciones.push({
                id_interaccion: i.id_interaccion,
                id_usuario: i.id_usuario,
                canal_nombre: i.canal, // Se mapeará a id_canal en la BD
                timestamp: new Date(i.timestamp).toISOString(),
                tipo: i.tipo,
                texto: i.texto && i.texto.trim() !== '' ? i.texto : null, // Normalización de vacíos
                tema: i.tema,
                sentimiento: parseFloatSafe(i.sentimiento),
                idioma: i.idioma,
                pais: userConsent ? (i.pais || null) : null,
                estado: userConsent ? (i.estado || null) : null,
                ciudad: userConsent ? (i.ciudad || null) : null,
                dispositivo: i.dispositivo,
                longitud_texto: parseIntSafe(i.longitud_texto, 0),
                reacciones_recibidas: parseIntSafe(i.reacciones_recibidas, 0),
                raw_etiquetas: i.etiquetas || ''
            });

            // Relaciones interaccion_etiquetas
            if (i.etiquetas) {
                i.etiquetas.split('|').forEach(t => {
                    const tag = t.trim();
                    if (tag) {
                        interaccionEtiquetasRelations.push({
                            id_interaccion: i.id_interaccion,
                            etiqueta_nombre: tag
                        });
                    }
                });
            }
        }
    }

    console.log(`✓ Interacciones válidas preparadas: ${validInteracciones.length}`);
    console.log(`✓ Registros huérfanos/corruptos aislados a cuarentena: ${cuarentenaInteracciones.length}`);
    console.log(`✓ Relaciones interacción-etiquetas a crear: ${interaccionEtiquetasRelations.length}\n`);

    // --------------------------------------------------------------------------
    // ETAPA 6: GENERACIÓN Y EXPORTACIÓN DE ARCHIVOS DEPURADOS (AUDITORÍA LOCAL)
    // --------------------------------------------------------------------------
    console.log('--- [ETAPA 6] Generación de Archivos Depurados para Auditoría ---');
    fs.writeFileSync(path.join(DIR_DEPURADOS, 'usuarios_depurados.csv'), arrayToCSV(processedUsuarios));
    fs.writeFileSync(path.join(DIR_DEPURADOS, 'ubicaciones_usuario_depuradas.csv'), arrayToCSV(processedUbicaciones));
    fs.writeFileSync(path.join(DIR_DEPURADOS, 'canales.csv'), arrayToCSV(canalesList));
    fs.writeFileSync(path.join(DIR_DEPURADOS, 'etiquetas.csv'), arrayToCSV(etiquetasList));
    fs.writeFileSync(path.join(DIR_DEPURADOS, 'interacciones_validas.csv'), arrayToCSV(validInteracciones));
    fs.writeFileSync(path.join(DIR_DEPURADOS, 'interacciones_cuarentena.csv'), arrayToCSV(cuarentenaInteracciones));
    fs.writeFileSync(path.join(DIR_DEPURADOS, 'interaccion_etiquetas.csv'), arrayToCSV(interaccionEtiquetasRelations));

    console.log(`✓ Archivos generados con éxito en la carpeta: ${DIR_DEPURADOS}`);
    console.log(`   - usuarios_depurados.csv (${processedUsuarios.length} filas)`);
    console.log(`   - ubicaciones_usuario_depuradas.csv (${processedUbicaciones.length} filas)`);
    console.log(`   - canales.csv (${canalesList.length} filas)`);
    console.log(`   - etiquetas.csv (${etiquetasList.length} filas)`);
    console.log(`   - interacciones_validas.csv (${validInteracciones.length} filas)`);
    console.log(`   - interacciones_cuarentena.csv (${cuarentenaInteracciones.length} filas)`);
    console.log(`   - interaccion_etiquetas.csv (${interaccionEtiquetasRelations.length} filas)\n`);

    // --------------------------------------------------------------------------
    // ETAPA 7: CARGA A LA BASE DE DATOS EN LA NUBE (POSTGRESQL EN AIVEN)
    // --------------------------------------------------------------------------
    console.log('--- [ETAPA 7] Conexión y Carga en Base de Datos PostgreSQL ---');
    if (!process.env.DATABASE_URL) {
        throw new Error('No se encontró la variable DATABASE_URL en el archivo .env');
    }

    // Limpiar parámetros de SSL en la URL para permitir certificados autofirmados de Aiven
    const connectionString = process.env.DATABASE_URL.split('?')[0];

    const client = new Client({
        connectionString,
        ssl: { rejectUnauthorized: false }
    });

    let isConnected = false;
    try {
        await client.connect();
        isConnected = true;
        console.log('✓ Conexión establecida exitosamente con PostgreSQL en Aiven.');

        // Iniciar transacción global
        await client.query('BEGIN');

        // 1. Catálogo de Canales
        console.log('-> Insertando catálogo de canales...');
        const canalIdMap = new Map();
        for (const c of canalesList) {
            const res = await client.query(`
        INSERT INTO canales (nombre_canal)
        VALUES ($1)
        ON CONFLICT (nombre_canal) DO UPDATE SET nombre_canal = EXCLUDED.nombre_canal
        RETURNING id_canal, nombre_canal;
      `, [c.nombre_canal]);
            canalIdMap.set(res.rows[0].nombre_canal, res.rows[0].id_canal);
        }
        console.log(`   ✓ ${canalIdMap.size} canales cargados/mapeados.`);

        // 2. Catálogo de Etiquetas
        console.log('-> Insertando catálogo de etiquetas...');
        const etiquetaIdMap = new Map();
        for (const e of etiquetasList) {
            const res = await client.query(`
        INSERT INTO etiquetas (nombre)
        VALUES ($1)
        ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre
        RETURNING id_etiqueta, nombre;
      `, [e.nombre]);
            etiquetaIdMap.set(res.rows[0].nombre, res.rows[0].id_etiqueta);
        }
        console.log(`   ✓ ${etiquetaIdMap.size} etiquetas cargadas/mapeadas.`);

        // 3. Usuarios
        console.log('-> Insertando usuarios...');
        for (const u of processedUsuarios) {
            await client.query(`
        INSERT INTO usuarios (
          id_usuario, alias, fecha_ingreso, rango_edad, especie_fursona,
          interes_principal, plataforma_principal, es_artista, mensajes_30d,
          reacciones_30d, eventos_asistidos, comisiones_compradas,
          sentimiento_promedio, ultima_actividad, estatus, consentimiento_datos
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16
        )
        ON CONFLICT (id_usuario) DO UPDATE SET
          alias = EXCLUDED.alias,
          ultima_actividad = EXCLUDED.ultima_actividad,
          estatus = EXCLUDED.estatus;
      `, [
                u.id_usuario, u.alias, u.fecha_ingreso, u.rango_edad, u.especie_fursona,
                u.interes_principal, u.plataforma_principal, u.es_artista, u.mensajes_30d,
                u.reacciones_30d, u.eventos_asistidos, u.comisiones_compradas,
                u.sentimiento_promedio, u.ultima_actividad, u.estatus, u.consentimiento_datos
            ]);
        }
        console.log(`   ✓ ${processedUsuarios.length} usuarios insertados/actualizados.`);

        // 4. Ubicaciones de Usuario
        console.log('-> Insertando ubicaciones de usuarios (con reglas de privacidad aplicadas)...');
        for (const ub of processedUbicaciones) {
            await client.query(`
        INSERT INTO ubicaciones_usuario (
          id_usuario, pais, estado, ciudad, latitud, longitud, zona_horaria
        ) VALUES ($1, $2, $3, $4, $5, $6, $7);
      `, [
                ub.id_usuario, ub.pais, ub.estado, ub.ciudad, ub.latitud, ub.longitud, ub.zona_horaria
            ]);
        }
        console.log(`   ✓ ${processedUbicaciones.length} ubicaciones de usuarios insertadas.`);

        // 5. Interacciones Válidas
        console.log('-> Insertando interacciones válidas...');
        for (const i of validInteracciones) {
            const id_canal = canalIdMap.get(i.canal_nombre);
            await client.query(`
        INSERT INTO interacciones (
          id_interaccion, id_usuario, id_canal, timestamp, tipo, texto, tema,
          sentimiento, idioma, pais, estado, ciudad, dispositivo, longitud_texto, reacciones_recibidas
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15
        )
        ON CONFLICT (id_interaccion) DO NOTHING;
      `, [
                i.id_interaccion, i.id_usuario, id_canal, i.timestamp, i.tipo, i.texto,
                i.tema, i.sentimiento, i.idioma, i.pais, i.estado, i.ciudad,
                i.dispositivo, i.longitud_texto, i.reacciones_recibidas
            ]);
        }
        console.log(`   ✓ ${validInteracciones.length} interacciones válidas insertadas.`);

        // 6. Interacciones Cuarentena
        console.log('-> Insertando registros en interacciones_cuarentena...');
        for (const q of cuarentenaInteracciones) {
            await client.query(`
        INSERT INTO interacciones_cuarentena (
          id_interaccion, id_usuario_origen, timestamp, canal, tipo, texto, tema,
          sentimiento, idioma, dispositivo, longitud_texto, reacciones_recibidas,
          etiquetas_raw, motivo_aislamiento, fecha_cuarentena
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15
        );
      `, [
                q.id_interaccion, q.id_usuario_origen, q.timestamp, q.canal, q.tipo,
                q.texto, q.tema, q.sentimiento, q.idioma, q.dispositivo,
                q.longitud_texto, q.reacciones_recibidas, q.etiquetas_raw,
                q.motivo_aislamiento, q.fecha_cuarentena
            ]);
        }
        console.log(`   ✓ ${cuarentenaInteracciones.length} registros aislados en cuarentena.`);

        // 7. Relación Interacción - Etiquetas
        console.log('-> Insertando relaciones en interaccion_etiquetas...');
        let relInserted = 0;
        for (const rel of interaccionEtiquetasRelations) {
            const id_etiqueta = etiquetaIdMap.get(rel.etiqueta_nombre);
            if (id_etiqueta) {
                await client.query(`
          INSERT INTO interaccion_etiquetas (id_interaccion, id_etiqueta)
          VALUES ($1, $2)
          ON CONFLICT (id_interaccion, id_etiqueta) DO NOTHING;
        `, [rel.id_interaccion, id_etiqueta]);
                relInserted++;
            }
        }
        console.log(`   ✓ ${relInserted} relaciones interacción-etiqueta insertadas.`);

        // 8. Usuario Administrador (admin_usuarios)
        console.log('-> Verificando usuario administrador base en admin_usuarios...');
        const adminCheck = await client.query('SELECT COUNT(*) FROM admin_usuarios;');
        if (parseInt(adminCheck.rows[0].count, 10) === 0) {
            // Hash seguro por defecto para 'Admin2026!'
            const defaultHash = '$2b$10$WpA3D4vWqRk4zF7v3nJdceF.fP7gT3hM9kY1qJ5lX6sN7rT4eU5v2';
            await client.query(`
        INSERT INTO admin_usuarios (username, password_hash, rol)
        VALUES ($1, $2, $3)
        ON CONFLICT (username) DO NOTHING;
      `, ['admin_comunidad', defaultHash, 'administrador']);
            console.log('   ✓ Usuario administrador base creado (username: admin_comunidad, rol: administrador).');
        } else {
            console.log('   ✓ Tabla admin_usuarios ya cuenta con registros.');
        }

        // Confirmar transacción
        await client.query('COMMIT');
        console.log('\n✓ Transacción confirmada en la base de datos (COMMIT ejecutado exitosamente).');

        // --------------------------------------------------------------------------
        // ETAPA 8: AUDITORÍA FINAL Y VERIFICACIÓN DE CONTEOS
        // --------------------------------------------------------------------------
        console.log('\n================================================================');
        console.log(' RESUMEN FINAL DE CONTEOS EN BASE DE DATOS (AIVEN)');
        console.log('================================================================');
        const tables = [
            'canales',
            'etiquetas',
            'usuarios',
            'ubicaciones_usuario',
            'interacciones',
            'interacciones_cuarentena',
            'interaccion_etiquetas',
            'admin_usuarios'
        ];

        for (const tbl of tables) {
            const countRes = await client.query(`SELECT COUNT(*) FROM ${tbl};`);
            console.log(` - Tabla ${tbl.padEnd(25)}: ${countRes.rows[0].count} filas`);
        }

        // Consulta de verificación de cumplimiento de privacidad
        const privacyCheck = await client.query(`
      SELECT COUNT(*) 
      FROM ubicaciones_usuario u
      JOIN usuarios s ON u.id_usuario = s.id_usuario
      WHERE s.consentimiento_datos = FALSE 
        AND (u.ciudad IS NOT NULL OR u.latitud IS NOT NULL OR u.longitud IS NOT NULL);
    `);
        const violations = parseInt(privacyCheck.rows[0].count, 10);
        console.log(`\n✓ Verificación de Privacidad (GDPR/Habeas Data):`);
        console.log(`  Registros de usuarios sin consentimiento con datos geográficos expuestos: ${violations}`);
        if (violations === 0) {
            console.log('  -> EXCELENTE: 100% de cumplimiento en anonimización geográfica.');
        } else {
            console.warn('  -> ALERTA: Se detectaron registros no anonimizados.');
        }

        console.log('\n================================================================');
        console.log(' PROCESO ETL COMPLETADO EXITOSAMENTE');
        console.log('================================================================');

    } catch (dbErr) {
        console.error('\n✖ Error durante la operación en base de datos:', dbErr.message);
        if (isConnected) {
            try {
                console.log('Ejecutando ROLLBACK...');
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Error al ejecutar ROLLBACK:', rbErr.message);
            }
        }
        throw dbErr;
    } finally {
        if (isConnected) {
            await client.end();
        }
    }
}

// Ejecutar
runETL().catch(err => {
    console.error('\n✖ Falla en el script ETL:', err.message);
    process.exit(1);
});
