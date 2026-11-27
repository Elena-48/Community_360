const jwt = require('jsonwebtoken');

function verificarToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  
  if (!authHeader) {
    return res.status(401).json({
      success: false,
      message: 'Acceso denegado: Token de autenticación no proporcionado.'
    });
  }

  const partes = authHeader.split(' ');
  if (partes.length !== 2 || partes[0] !== 'Bearer') {
    return res.status(401).json({
      success: false,
      message: 'Formato de token inválido. Utilice el formato: Bearer <token>'
    });
  }

  const token = partes[1];
  const secret = process.env.JWT_SECRET || 'secret_key_default_360';

  try {
    const decodificado = jwt.verify(token, secret);
    req.user = decodificado;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'La sesión ha expirado. Por favor inicie sesión nuevamente.'
      });
    }
    return res.status(403).json({
      success: false,
      message: 'Token de autenticación inválido o alterado.'
    });
  }
}

module.exports = { verificarToken };
