const pool = require('../config/db');

/**
 * Obtener KPIs principales del sistema
 * GET /api/stats/kpis
 */
async function getKpis(req, res) {
  try {
    const totalUsuariosQuery = 'SELECT COUNT(*) AS total FROM usuarios;';
    const totalInteraccionesQuery = 'SELECT COUNT(*) AS total FROM interacciones;';
    const totalCuarentenaQuery = 'SELECT COUNT(*) AS total FROM interacciones_cuarentena;';
    const sentimientoQuery = 'SELECT ROUND(AVG(sentimiento), 3) AS promedio FROM interacciones;';
    const usuariosActivosQuery = "SELECT COUNT(*) AS total FROM usuarios WHERE estatus = 'activo';";
    const artistasQuery = "SELECT COUNT(*) AS total FROM usuarios WHERE es_artista = true;";

    const [
      usuariosRes,
      interaccionesRes,
      cuarentenaRes,
      sentimientoRes,
      activosRes,
      artistasRes
    ] = await Promise.all([
      pool.query(totalUsuariosQuery),
      pool.query(totalInteraccionesQuery),
      pool.query(totalCuarentenaQuery),
      pool.query(sentimientoQuery),
      pool.query(usuariosActivosQuery),
      pool.query(artistasQuery)
    ]);

    return res.status(200).json({
      success: true,
      data: {
        total_usuarios: parseInt(usuariosRes.rows[0].total, 10),
        total_interacciones: parseInt(interaccionesRes.rows[0].total, 10),
        total_cuarentena: parseInt(cuarentenaRes.rows[0].total, 10),
        sentimiento_promedio: parseFloat(sentimientoRes.rows[0].promedio) || 0,
        usuarios_activos: parseInt(activosRes.rows[0].total, 10),
        usuarios_artistas: parseInt(artistasRes.rows[0].total, 10)
      }
    });
  } catch (error) {
    console.error('Error al obtener KPIs:', error);
    return res.status(500).json({
      success: false,
      message: 'Error en la base de datos al calcular KPIs.'
    });
  }
}

/**
 * Distribución de interacciones por canal
 * GET /api/stats/canales
 */
async function getInteraccionesPorCanal(req, res) {
  try {
    const query = `
      SELECT c.nombre_canal, COUNT(i.id_interaccion) AS total_interacciones,
             ROUND(AVG(i.sentimiento), 2) AS sentimiento_promedio
      FROM canales c
      LEFT JOIN interacciones i ON c.id_canal = i.id_canal
      GROUP BY c.id_canal, c.nombre_canal
      ORDER BY total_interacciones DESC;
    `;
    const result = await pool.query(query);
    return res.status(200).json({
      success: true,
      data: result.rows.map(r => ({
        canal: r.nombre_canal,
        total: parseInt(r.total_interacciones, 10),
        sentimiento_promedio: parseFloat(r.sentimiento_promedio) || 0
      }))
    });
  } catch (error) {
    console.error('Error al obtener estadísticas por canal:', error);
    return res.status(500).json({
      success: false,
      message: 'Error en la base de datos al consultar estadísticas por canal.'
    });
  }
}

/**
 * Distribución de interacciones por tema
 * GET /api/stats/temas
 */
async function getInteraccionesPorTema(req, res) {
  try {
    const query = `
      SELECT tema, COUNT(*) AS total,
             ROUND(AVG(sentimiento), 2) AS sentimiento_promedio
      FROM interacciones
      GROUP BY tema
      ORDER BY total DESC;
    `;
    const result = await pool.query(query);
    return res.status(200).json({
      success: true,
      data: result.rows.map(r => ({
        tema: r.tema,
        total: parseInt(r.total, 10),
        sentimiento_promedio: parseFloat(r.sentimiento_promedio) || 0
      }))
    });
  } catch (error) {
    console.error('Error al obtener estadísticas por tema:', error);
    return res.status(500).json({
      success: false,
      message: 'Error en la base de datos al consultar estadísticas por tema.'
    });
  }
}

/**
 * Distribución por tipo de interacción
 * GET /api/stats/tipos
 */
async function getInteraccionesPorTipo(req, res) {
  try {
    const query = `
      SELECT tipo, COUNT(*) AS total
      FROM interacciones
      GROUP BY tipo
      ORDER BY total DESC;
    `;
    const result = await pool.query(query);
    return res.status(200).json({
      success: true,
      data: result.rows.map(r => ({
        tipo: r.tipo,
        total: parseInt(r.total, 10)
      }))
    });
  } catch (error) {
    console.error('Error al obtener estadísticas por tipo:', error);
    return res.status(500).json({
      success: false,
      message: 'Error en la base de datos al consultar estadísticas por tipo.'
    });
  }
}

/**
 * Top etiquetas más usadas
 * GET /api/stats/etiquetas
 */
async function getTopEtiquetas(req, res) {
  try {
    const query = `
      SELECT e.nombre AS etiqueta, COUNT(ie.id_interaccion) AS total
      FROM etiquetas e
      JOIN interaccion_etiquetas ie ON e.id_etiqueta = ie.id_etiqueta
      GROUP BY e.id_etiqueta, e.nombre
      ORDER BY total DESC;
    `;
    const result = await pool.query(query);
    return res.status(200).json({
      success: true,
      data: result.rows.map(r => ({
        etiqueta: r.etiqueta,
        total: parseInt(r.total, 10)
      }))
    });
  } catch (error) {
    console.error('Error al obtener top de etiquetas:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al consultar etiquetas.'
    });
  }
}

/**
 * Distribución demográfica y estatus de usuarios
 * GET /api/stats/demografia
 */
async function getDemografiaUsuarios(req, res) {
  try {
    const edadQuery = `
      SELECT rango_edad, COUNT(*) AS total 
      FROM usuarios 
      GROUP BY rango_edad 
      ORDER BY total DESC;
    `;
    const fursonaQuery = `
      SELECT especie_fursona, COUNT(*) AS total 
      FROM usuarios 
      GROUP BY especie_fursona 
      ORDER BY total DESC 
      LIMIT 6;
    `;
    const estatusQuery = `
      SELECT estatus, COUNT(*) AS total 
      FROM usuarios 
      GROUP BY estatus;
    `;

    const [edadRes, fursonaRes, estatusRes] = await Promise.all([
      pool.query(edadQuery),
      pool.query(fursonaQuery),
      pool.query(estatusQuery)
    ]);

    return res.status(200).json({
      success: true,
      data: {
        por_edad: edadRes.rows.map(r => ({ rango: r.rango_edad, total: parseInt(r.total, 10) })),
        por_especie: fursonaRes.rows.map(r => ({ especie: r.especie_fursona, total: parseInt(r.total, 10) })),
        por_estatus: estatusRes.rows.map(r => ({ estatus: r.estatus, total: parseInt(r.total, 10) }))
      }
    });
  } catch (error) {
    console.error('Error al consultar demografía:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al consultar información demográfica.'
    });
  }
}

module.exports = {
  getKpis,
  getInteraccionesPorCanal,
  getInteraccionesPorTema,
  getInteraccionesPorTipo,
  getTopEtiquetas,
  getDemografiaUsuarios
};
