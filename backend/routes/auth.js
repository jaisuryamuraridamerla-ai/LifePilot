const express = require('express');
const {
  AuthError,
  getOrCreateDemoUser,
  loginUser,
  signupUser,
} = require('../services/authService');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function handleAuthError(res, err, next) {
  if (err instanceof AuthError) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  return next(err);
}

router.post('/signup', (req, res, next) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = signupUser({
      name: body.name,
      email: body.email,
      password: body.password,
    });
    return res.status(201).json(result);
  } catch (err) {
    return handleAuthError(res, err, next);
  }
});

router.post('/login', (req, res, next) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = loginUser({
      email: body.email,
      password: body.password,
    });
    return res.json(result);
  } catch (err) {
    return handleAuthError(res, err, next);
  }
});

router.post('/demo', (req, res, next) => {
  try {
    const result = getOrCreateDemoUser();
    return res.json(result);
  } catch (err) {
    return handleAuthError(res, err, next);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
