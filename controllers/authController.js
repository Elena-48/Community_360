const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

/**
 * Iniciar sesión de usuario administrador
 * POST /api/auth/login
 */
async function login(req, res) {
  const { username, password } = req.body;

  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return res.status(400).json({
      success: false,
      message: 'Debe ingresar el nombre de usuario y la contraseña.'
    });
  }

  const cleanUsername = username.trim();
  if (!/^[a-zA-Z0-9._-]{3,50}$/.test(cleanUsername)) {
    return res.status(400).json({
      success: false,
      message: 'Formato de usuario inválido. Use entre 3 y 50 caracteres alfanuméricos, ".", "_" o "-".'
    });
  }

  if (password.length < 6 || password.length > 100) {
    return res.status(400).json({
      success: false,
      message: 'La contraseña debe tener entre 6 y 100 caracteres.'
    });
  }

  try {
    const result = await pool.query(
      'SELECT id_admin, username, password_hash, rol FROM admin_usuarios WHERE username = $1;',
      [cleanUsername]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Credenciales inválidas: Usuario no encontrado.'
      });
    }

    const admin = result.rows[0];
    const passwordValida = await bcrypt.compare(password, admin.password_hash);

    if (!passwordValida) {
      return res.status(401).json({
        success: false,
        message: 'Credenciales inválidas: Contraseña incorrecta.'
      });
    }

    const payload = {
      id_admin: admin.id_admin,
      username: admin.username,
      rol: admin.rol
    };

    const secret = process.env.JWT_SECRET || 'secret_key_default_360';
    const token = jwt.sign(payload, secret, { expiresIn: '8h' });

    return res.status(200).json({
      success: true,
      message: 'Inicio de sesión exitoso.',
      token,
      user: {
        id_admin: admin.id_admin,
        username: admin.username,
        rol: admin.rol
      }
    });
  } catch (error) {
    console.error('Error en login:', error);
    return res.status(500).json({
      success: false,
      message: 'Error interno en el servidor al autenticar usuario.'
    });
  }
}

/**
 * Obtener perfil del usuario autenticado
 * GET /api/auth/me
 */
async function getPerfil(req, res) {
  try {
    return res.status(200).json({
      success: true,
      user: req.user
    });
  } catch (error) {
    console.error('Error al obtener perfil:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al recuperar información del usuario.'
    });
  }
}

/**
 * Cierre de sesión
 * POST /api/auth/logout
 */
async function logout(req, res) {
  return res.status(200).json({
    success: true,
    message: 'Sesión cerrada exitosamente.'
  });
}

module.exports = {
  login,
  getPerfil,
  logout
};
