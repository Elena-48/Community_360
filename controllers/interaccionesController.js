const pool = require('../config/db');

/**
 * Listar interacciones con filtros y paginación
 * GET /api/interacciones
 */
async function getInteracciones(req, res) {
  try {
    const limit = parseInt(req.query.limit, 10) || 50;
    const offset = parseInt(req.query.offset, 10) || 0;
    const { canal, tema, tipo, search } = req.query;

    let conditions = [];
    let values = [];
    let idx = 1;

    if (canal) {
      conditions.push(`c.nombre_canal ILIKE $${idx++}`);
      values.push(canal);
    }
    if (tema) {
      conditions.push(`i.tema ILIKE $${idx++}`);
      values.push(tema);
    }
    if (tipo) {
      conditions.push(`i.tipo ILIKE $${idx++}`);
      values.push(tipo);
    }
    if (search) {
      conditions.push(`(i.texto ILIKE $${idx} OR i.id_interaccion ILIKE $${idx} OR i.id_usuario ILIKE $${idx})`);
      values.push(`%${search}%`);
      idx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const query = `
      SELECT 
        i.id_interaccion,
        i.id_usuario,
        u.alias AS alias_usuario,
        c.nombre_canal AS canal,
        i.timestamp,
        i.tipo,
        i.texto,
        i.tema,
        i.sentimiento,
        i.idioma,
        i.dispositivo,
        i.longitud_texto,
        i.reacciones_recibidas,
        COALESCE(STRING_AGG(e.nombre, ', '), '') AS etiquetas
      FROM interacciones i
      JOIN usuarios u ON i.id_usuario = u.id_usuario
      JOIN canales c ON i.id_canal = c.id_canal
      LEFT JOIN interaccion_etiquetas ie ON i.id_interaccion = ie.id_interaccion
      LEFT JOIN etiquetas e ON ie.id_etiqueta = e.id_etiqueta
      ${whereClause}
      GROUP BY i.id_interaccion, u.alias, c.nombre_canal
      ORDER BY i.timestamp DESC
      LIMIT $${idx++} OFFSET $${idx++};
    `;

    values.push(limit, offset);
    const result = await pool.query(query, values);

    // Contar total con mismos filtros
    const countQuery = `
      SELECT COUNT(*) AS total
      FROM interacciones i
      JOIN usuarios u ON i.id_usuario = u.id_usuario
      JOIN canales c ON i.id_canal = c.id_canal
      ${whereClause};
    `;
    const countRes = await pool.query(countQuery, values.slice(0, values.length - 2));

    return res.status(200).json({
      success: true,
      total: parseInt(countRes.rows[0].total, 10),
      limit,
      offset,
      data: result.rows
    });
  } catch (error) {
    console.error('Error al listar interacciones:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al consultar las interacciones en la base de datos.'
    });
  }
}

/**
 * Obtener interacción por ID
 * GET /api/interacciones/:id
 */
async function getInteraccionById(req, res) {
  const { id } = req.params;
  try {
    const query = `
      SELECT 
        i.*,
        c.nombre_canal AS canal,
        u.alias AS alias_usuario,
        COALESCE(ARRAY_AGG(e.nombre) FILTER (WHERE e.nombre IS NOT NULL), '{}') AS etiquetas
      FROM interacciones i
      JOIN usuarios u ON i.id_usuario = u.id_usuario
      JOIN canales c ON i.id_canal = c.id_canal
      LEFT JOIN interaccion_etiquetas ie ON i.id_interaccion = ie.id_interaccion
      LEFT JOIN etiquetas e ON ie.id_etiqueta = e.id_etiqueta
      WHERE i.id_interaccion = $1
      GROUP BY i.id_interaccion, c.nombre_canal, u.alias;
    `;
    const result = await pool.query(query, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: `Interacción con ID '${id}' no encontrada.`
      });
    }

    return res.status(200).json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Error al obtener interacción por ID:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al consultar la interacción solicitada.'
    });
  }
}

/**
 * Crear nueva interacción (usada desde Postman)
 * POST /api/interacciones
 */
async function crearInteraccion(req, res) {
  const {
    id_interaccion,
    id_usuario,
    canal, // nombre del canal (ej: Facebook, Discord)
    tipo,
    texto,
    tema,
    sentimiento,
    idioma = 'es',
    dispositivo = 'Web',
    reacciones_recibidas = 0,
    etiquetas = []
  } = req.body;

  // 1. Validaciones de presencia y longitud
  if (!id_interaccion || !id_usuario || !canal || !tipo || !tema) {
    return res.status(400).json({
      success: false,
      message: 'Campos obligatorios faltantes: id_interaccion, id_usuario, canal, tipo, tema.'
    });
  }

  if (id_interaccion.trim().length > 10) {
    return res.status(400).json({
      success: false,
      message: 'El id_interaccion no debe exceder 10 caracteres (formato VARCHAR(10) del esquema relacional).'
    });
  }

  // 2. Validación de tipos
  const sentVal = parseFloat(sentimiento);
  if (isNaN(sentVal)) {
    return res.status(400).json({
      success: false,
      message: 'El campo sentimiento debe ser un número decimal válido (ej. 0.50).'
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 3. Validar existencia del usuario (Integridad Referencial)
    const userCheck = await client.query('SELECT id_usuario, alias FROM usuarios WHERE id_usuario = $1;', [id_usuario.trim()]);
    if (userCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Integridad referencial violada: El id_usuario '${id_usuario}' no existe en la base de datos.`
      });
    }

    // 4. Resolver o crear el canal
    let id_canal;
    const canalRes = await client.query('SELECT id_canal FROM canales WHERE nombre_canal = $1;', [canal.trim()]);
    if (canalRes.rows.length > 0) {
      id_canal = canalRes.rows[0].id_canal;
    } else {
      const newCanal = await client.query(
        'INSERT INTO canales (nombre_canal) VALUES ($1) RETURNING id_canal;',
        [canal.trim()]
      );
      id_canal = newCanal.rows[0].id_canal;
    }

    // 5. Normalizar texto y calcular longitud
    const textoFinal = texto && texto.trim() !== '' ? texto.trim() : null;
    const longitud_texto = textoFinal ? textoFinal.length : 0;
    const timestamp = new Date().toISOString();

    // 6. Insertar en interacciones
    const insertQuery = `
      INSERT INTO interacciones (
        id_interaccion, id_usuario, id_canal, timestamp, tipo, texto, tema,
        sentimiento, idioma, dispositivo, longitud_texto, reacciones_recibidas
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *;
    `;
    const insertRes = await client.query(insertQuery, [
      id_interaccion.trim(),
      id_usuario.trim(),
      id_canal,
      timestamp,
      tipo.trim(),
      textoFinal,
      tema.trim(),
      sentVal,
      idioma.trim(),
      dispositivo.trim(),
      longitud_texto,
      parseInt(reacciones_recibidas, 10) || 0
    ]);

    // 7. Asociar etiquetas si existen
    const etiquetasProcesadas = Array.isArray(etiquetas)
      ? etiquetas
      : (typeof etiquetas === 'string' ? etiquetas.split('|') : []);

    for (const tag of etiquetasProcesadas) {
      const cleanTag = String(tag).trim();
      if (!cleanTag) continue;

      const tagRes = await client.query(`
        INSERT INTO etiquetas (nombre) VALUES ($1)
        ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre
        RETURNING id_etiqueta;
      `, [cleanTag]);

      const id_etiqueta = tagRes.rows[0].id_etiqueta;
      await client.query(`
        INSERT INTO interaccion_etiquetas (id_interaccion, id_etiqueta)
        VALUES ($1, $2)
        ON CONFLICT DO NOTHING;
      `, [id_interaccion.trim(), id_etiqueta]);
    }

    await client.query('COMMIT');

    const nuevaInteraccion = {
      ...insertRes.rows[0],
      alias_usuario: userCheck.rows[0].alias,
      canal: canal.trim(),
      etiquetas: Array.isArray(etiquetasProcesadas) ? etiquetasProcesadas.join(', ') : etiquetasProcesadas
    };

    // Emitir por WebSocket si está disponible en la app (Fase 5)
    if (req.app.get('io')) {
      req.app.get('io').emit('interaccion_creada', nuevaInteraccion);
    }

    return res.status(201).json({
      success: true,
      message: 'Interacción creada exitosamente.',
      data: nuevaInteraccion
    });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') {
      return res.status(409).json({
        success: false,
        message: `Ya existe una interacción con el ID '${id_interaccion}'.`
      });
    }
    console.error('Error al crear interacción:', error);
    return res.status(500).json({
      success: false,
      message: 'Error interno en la base de datos al registrar interacción.'
    });
  } finally {
    client.release();
  }
}

/**
 * Modificar interacción existente (desde Postman)
 * PUT /api/interacciones/:id
 */
async function actualizarInteraccion(req, res) {
  const { id } = req.params;
  const { texto, tema, tipo, sentimiento, dispositivo, reacciones_recibidas } = req.body;

  try {
    const existing = await pool.query('SELECT * FROM interacciones WHERE id_interaccion = $1;', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: `No se encontró la interacción con ID '${id}'.`
      });
    }

    const current = existing.rows[0];
    const nuevoTexto = texto !== undefined ? (texto && texto.trim() !== '' ? texto.trim() : null) : current.texto;
    const nuevaLongitud = nuevoTexto ? nuevoTexto.length : 0;
    const nuevoSentimiento = sentimiento !== undefined ? parseFloat(sentimiento) : current.sentimiento;
    const nuevoTema = tema !== undefined ? tema.trim() : current.tema;
    const nuevoTipo = tipo !== undefined ? tipo.trim() : current.tipo;
    const nuevoDispositivo = dispositivo !== undefined ? dispositivo.trim() : current.dispositivo;
    const nuevasReacciones = reacciones_recibidas !== undefined ? parseInt(reacciones_recibidas, 10) : current.reacciones_recibidas;

    const updateQuery = `
      UPDATE interacciones
      SET texto = $1, longitud_texto = $2, sentimiento = $3, tema = $4,
          tipo = $5, dispositivo = $6, reacciones_recibidas = $7
      WHERE id_interaccion = $8
      RETURNING *;
    `;

    const updateRes = await pool.query(updateQuery, [
      nuevoTexto,
      nuevaLongitud,
      nuevoSentimiento,
      nuevoTema,
      nuevoTipo,
      nuevoDispositivo,
      nuevasReacciones,
      id
    ]);

    // Emitir evento por WebSocket si está configurado (Fase 5)
    if (req.app.get('io')) {
      req.app.get('io').emit('interaccion_actualizada', updateRes.rows[0]);
    }

    return res.status(200).json({
      success: true,
      message: `Interacción '${id}' actualizada exitosamente.`,
      data: updateRes.rows[0]
    });
  } catch (error) {
    console.error('Error al actualizar interacción:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al actualizar interacción en la base de datos.'
    });
  }
}

/**
 * Eliminar interacción (desde Postman)
 * DELETE /api/interacciones/:id
 */
async function eliminarInteraccion(req, res) {
  const { id } = req.params;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const check = await client.query('SELECT id_interaccion FROM interacciones WHERE id_interaccion = $1;', [id]);
    if (check.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: `Interacción con ID '${id}' no encontrada para eliminación.`
      });
    }

    // 1. Eliminar relaciones en interaccion_etiquetas
    await client.query('DELETE FROM interaccion_etiquetas WHERE id_interaccion = $1;', [id]);

    // 2. Eliminar interacción
    await client.query('DELETE FROM interacciones WHERE id_interaccion = $1;', [id]);

    await client.query('COMMIT');

    // Emitir evento por WebSocket si está configurado (Fase 5)
    if (req.app.get('io')) {
      req.app.get('io').emit('interaccion_eliminada', { id_interaccion: id });
    }

    return res.status(200).json({
      success: true,
      message: `Interacción '${id}' y sus relaciones asociadas fueron eliminadas exitosamente.`
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al eliminar interacción:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al eliminar la interacción de la base de datos.'
    });
  } finally {
    client.release();
  }
}

module.exports = {
  getInteracciones,
  getInteraccionById,
  crearInteraccion,
  actualizarInteraccion,
  eliminarInteraccion
};
