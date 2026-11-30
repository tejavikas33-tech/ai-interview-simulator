import express from 'express';
import jwt from 'jsonwebtoken';
import { registerSchema, loginSchema } from '../schemas.js';
import User from '../models/User.js';
import { requireAuth, getJwtSecret } from '../middleware/auth.js';

const router = express.Router();

function generateToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, fullName: user.full_name },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const validated = registerSchema.safeParse(req.body);
    if (!validated.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validated.error.errors.map(e => e.message)
      });
    }

    const { email, password, fullName } = validated.data;
    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const createdUser = await User.create({
      email: normalizedEmail,
      password,
      fullName: fullName.trim()
    });

    const user = createdUser.toPublicProfile();
    const token = generateToken(user);

    return res.status(201).json({
      message: 'Account created successfully',
      user,
      token
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    console.error('Registration error:', err);
    return res.status(500).json({ error: 'Failed to create user account' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const validated = loginSchema.safeParse(req.body);
    if (!validated.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validated.error.errors.map(e => e.message)
      });
    }

    const { email, password } = validated.data;
    const normalizedEmail = email.trim().toLowerCase();

    const foundUser = await User.findOne({ email: normalizedEmail }).select('+password');
    if (!foundUser) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isMatch = await foundUser.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = foundUser.toPublicProfile();
    const token = generateToken(user);

    return res.json({
      message: 'Logged in successfully',
      user,
      token
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Failed to process login' });
  }
});

// POST /api/auth/demo-login
router.post('/demo-login', async (req, res) => {
  try {
    const demoEmail = 'student.demo@preppulse.ai';
    let foundUser = await User.findOne({ email: demoEmail });

    if (!foundUser) {
      foundUser = await User.create({
        email: demoEmail,
        password: 'DemoPassword123!',
        fullName: 'Alex Chen (Student)'
      });
    }

    const user = foundUser.toPublicProfile();
    const token = generateToken(user);

    return res.json({
      message: 'Logged in as Demo Student',
      user,
      token
    });
  } catch (err) {
    console.error('Demo login error:', err);
    return res.status(500).json({ error: 'Failed demo login' });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  return res.json({ user: req.user });
});

export default router;
