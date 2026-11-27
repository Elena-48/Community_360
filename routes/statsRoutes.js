const express = require('express');
const router = express.Router();
const statsController = require('../controllers/statsController');
const { verificarToken } = require('../middleware/auth');

// Todas las rutas de estadísticas protegidas por autenticación
router.get('/kpis', verificarToken, statsController.getKpis);
router.get('/canales', verificarToken, statsController.getInteraccionesPorCanal);
router.get('/temas', verificarToken, statsController.getInteraccionesPorTema);
router.get('/tipos', verificarToken, statsController.getInteraccionesPorTipo);
router.get('/etiquetas', verificarToken, statsController.getTopEtiquetas);
router.get('/demografia', verificarToken, statsController.getDemografiaUsuarios);

module.exports = router;
