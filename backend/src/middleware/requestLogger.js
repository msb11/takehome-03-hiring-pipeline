module.exports = function requestLogger(req, res, next) {
  const start = Date.now();
  const path = req.originalUrl.split('?')[0];
  res.on('finish', () => {
    if (path === '/api/health') return;
    console.log(`${req.method} ${path} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next();
};