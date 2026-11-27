require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const path = require('path');
const { Server } = require('socket.io');

const authRoutes = require('./routes/authRoutes');
const statsRoutes = require('./routes/statsRoutes');
const interaccionesRoutes = require('./routes/interaccionesRoutes');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  }
});

// Guardar instancia de io en la app de Express para usarla en los controladores
app.set('io', io);

// Eventos de conexión de WebSockets
io.on('connection', (socket) => {
  console.log(`[WebSocket] Cliente conectado ID: ${socket.id}`);

  socket.on('disconnect', () => {
    console.log(`[WebSocket] Cliente desconectado ID: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 3000;

// Middlewares globales
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Servir archivos estáticos del frontend
app.use(express.static(path.join(__dirname, 'public')));

// Ruta de estado / health check
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ONLINE',
    service: 'Community 360 REST API & WebSockets',
    timestamp: new Date().toISOString()
  });
});

// Rutas de la API
app.use('/api/auth', authRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/interacciones', interaccionesRoutes);

// Manejo de rutas inexistentes (404) compatible con Express 5
app.use((req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({
      success: false,
      message: `Ruta de API '${req.originalUrl}' no encontrada.`
    });
  }
  res.status(404).sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Manejo global de errores (500)
app.use((err, req, res, next) => {
  console.error('Error no controlado en la aplicación:', err);
  res.status(500).json({
    success: false,
    message: 'Ocurrió un error inesperado en el servidor.'
  });
});

// Iniciar servidor HTTP con soporte de WebSockets
server.listen(PORT, () => {
  console.log('================================================================');
  console.log(` SERVIDOR COMMUNITY 360 ACTIVO EN: http://localhost:${PORT}`);
  console.log('================================================================');
  console.log(` ✓ WebSockets (Socket.io): HABILITADO Y ACTIVO`);
  console.log(` ✓ Endpoints de Autenticación: http://localhost:${PORT}/api/auth`);
  console.log(` ✓ Endpoints de Estadísticas:  http://localhost:${PORT}/api/stats`);
  console.log(` ✓ Endpoints de Interacciones: http://localhost:${PORT}/api/interacciones`);
  console.log(` ✓ Pantalla de Inicio (Login): http://localhost:${PORT}`);
  console.log('================================================================\n');
});

module.exports = { app, server, io };
