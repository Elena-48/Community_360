const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { verificarToken } = require('../middleware/auth');

router.post('/login', authController.login);
router.get('/me', verificarToken, authController.getPerfil);
router.post('/logout', authController.logout);

module.exports = router;
