import express from 'express';
import { check } from 'express-validator';
import rateLimit from 'express-rate-limit';
import {
  registerUser,
  loginUser,
  googleAuth,
  getUserProfile,
  updateUserProfile,
} from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

const authLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  skipSuccessfulRequests: true,
  message: { message: 'Too many failed login attempts, please try again after 15 minutes' },
  standardHeaders: true,
  legacyHeaders: false,
});

const authRegisterLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: { message: 'Too many registration attempts, please try again after an hour' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.post(
  '/register',
  authRegisterLimiter,
  [
    check('name', 'Name is required').not().isEmpty(),
    check('email', 'Please include a valid email').isEmail(),
    check('password', 'Please enter a password with 6 or more characters').isLength({ min: 6 }),
  ],
  registerUser
);

router.post(
  '/login',
  authLoginLimiter,
  [
    check('email', 'Please include a valid email').isEmail(),
    check('password', 'Password is required').exists(),
  ],
  loginUser
);

router.post(
  '/google',
  authLoginLimiter,
  [
    check('credential', 'Google credential token is required').exists(),
  ],
  googleAuth
);

router.route('/profile')
  .get(protect, getUserProfile)
  .put(
    protect,
    [
      check('name', 'Name cannot be empty').optional().trim().notEmpty(),
      check('email', 'Please include a valid email').optional().isEmail(),
      check('password', 'Please enter a password with 6 or more characters').optional().isLength({ min: 6 }),
      check('phone', 'Phone must be a string').optional({ nullable: true }).isString(),
      check('state', 'State must be a string').optional({ nullable: true }).isString(),
      check('district', 'District must be a string').optional({ nullable: true }).isString(),
      check('preferredLanguage', 'Preferred language must be a string').optional().isString(),
      check('farmSize', 'Farm size must be a non-negative number').optional({ nullable: true }).isFloat({ min: 0 }),
      check('soilType', 'Soil type must be a string').optional({ nullable: true }).isString(),
      check('preferredCrops', 'Preferred crops must be an array').optional().isArray(),
      check('photo', 'Photo must be a string').optional({ nullable: true }).isString(),
    ],
    updateUserProfile
  );

export default router;
