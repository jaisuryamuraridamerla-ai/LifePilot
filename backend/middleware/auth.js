const { getUserById, verifySessionToken } = require('../services/authService');

function extractBearerToken(req) {
  const header = req.headers?.authorization || '';
  if (typeof header !== 'string') {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in.',
    });
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    return res.status(401).json({
      error: 'Invalid or expired session token. Please sign in again.',
    });
  }

  const user = getUserById(payload.sub);
  if (!user) {
    return res.status(401).json({
      error: 'Account not found. Please sign in again.',
    });
  }

  req.userId = user.id;
  req.user = user;
  return next();
}

module.exports = {
  requireAuth,
  extractBearerToken,
};
