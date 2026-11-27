const express = require('express');
const router = express.Router();
const interaccionesController = require('../controllers/interaccionesController');
const { verificarToken } = require('../middleware/auth');

// CRUD de interacciones protegido con JWT
router.get('/', verificarToken, interaccionesController.getInteracciones);
router.get('/:id', verificarToken, interaccionesController.getInteraccionById);
router.post('/', verificarToken, interaccionesController.crearInteraccion);
router.put('/:id', verificarToken, interaccionesController.actualizarInteraccion);
router.delete('/:id', verificarToken, interaccionesController.eliminarInteraccion);

module.exports = router;
