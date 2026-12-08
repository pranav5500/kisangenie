import User from '../models/User.js';
import generateToken from '../utils/generateToken.js';
import { validationResult } from 'express-validator';
import { OAuth2Client } from 'google-auth-library';
import crypto from 'crypto';

let googleClient = null;
let googleClientConfiguredId = null;

const getGoogleClient = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return null;
  if (!googleClient || googleClientConfiguredId !== clientId) {
    googleClient = new OAuth2Client(clientId);
    googleClientConfiguredId = clientId;
  }
  return googleClient;
};

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Public
const registerUser = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { name, email, password, phone, state, district, photo } = req.body;

  try {
    const userExists = await User.findOne({ email });

    if (userExists) {
      return res.status(400).json({ message: 'User already exists' });
    }

    const user = await User.create({
      name,
      email,
      password,
      phone,
      state,
      district,
      photo,
    });

    if (user) {
      const token = generateToken(res, user._id);
      res.status(201).json({
        _id: user._id,
        name: user.name,
        email: user.email,
        state: user.state,
        district: user.district,
        role: user.role,
        photo: user.photo,
        token,
      });
    } else {
      res.status(400).json({ message: 'Invalid user data' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Auth user & get token
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { email, password } = req.body;

  try {
    const user = await User.findOne({ email });

    if (user && (await user.matchPassword(password))) {
      const token = generateToken(res, user._id);
      res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        state: user.state,
        district: user.district,
        role: user.role,
        photo: user.photo,
        token,
      });
    } else {
      res.status(401).json({ message: 'Invalid email or password' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get user profile
// @route   GET /api/auth/profile
// @access  Private
const getUserProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (user) {
      res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        state: user.state,
        district: user.district,
        preferredLanguage: user.preferredLanguage,
        farmSize: user.farmSize,
        soilType: user.soilType,
        preferredCrops: user.preferredCrops,
        photo: user.photo,
        role: user.role,
      });
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update user profile
// @route   PUT /api/auth/profile
// @access  Private
const MAX_PHOTO_BYTES = 200 * 1024; // ~200 KB

const updateUserProfile = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (req.body.photo !== undefined && req.body.photo !== null && req.body.photo !== '') {
      if (Buffer.byteLength(req.body.photo, 'utf8') > MAX_PHOTO_BYTES) {
        return res.status(400).json({ message: 'Profile photo exceeds maximum size of 200 KB' });
      }
    }

    if (req.body.email !== undefined) {
      const normalizedEmail = req.body.email.trim().toLowerCase();
      if (normalizedEmail !== user.email) {
        const emailExists = await User.findOne({ email: normalizedEmail, _id: { $ne: user._id } });
        if (emailExists) {
          return res.status(400).json({ message: 'Email is already in use' });
        }
        user.email = normalizedEmail;
      }
    }

    if (req.body.name !== undefined) user.name = req.body.name;
    if (req.body.phone !== undefined) user.phone = req.body.phone;
    if (req.body.state !== undefined) user.state = req.body.state;
    if (req.body.district !== undefined) user.district = req.body.district;
    if (req.body.preferredLanguage !== undefined) user.preferredLanguage = req.body.preferredLanguage;
    if (req.body.farmSize !== undefined) user.farmSize = req.body.farmSize;
    if (req.body.soilType !== undefined) user.soilType = req.body.soilType;
    if (req.body.preferredCrops !== undefined) user.preferredCrops = req.body.preferredCrops;
    if (req.body.photo !== undefined) user.photo = req.body.photo;

    if (req.body.password !== undefined && req.body.password !== '') {
      user.password = req.body.password;
    }

    const updatedUser = await user.save();

    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      phone: updatedUser.phone,
      state: updatedUser.state,
      district: updatedUser.district,
      preferredLanguage: updatedUser.preferredLanguage,
      farmSize: updatedUser.farmSize,
      soilType: updatedUser.soilType,
      preferredCrops: updatedUser.preferredCrops,
      photo: updatedUser.photo,
      role: updatedUser.role,
      token: req.headers.authorization?.split(' ')[1],
    });
  } catch (error) {
    res.status(500).json({ message: 'Server Error' });
  }
};

// @desc    Auth user with Google
// @route   POST /api/auth/google
// @access  Public
const googleAuth = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  if (!googleClientId) {
    console.error('Google Auth Error: GOOGLE_CLIENT_ID is not set in environment variables');
    return res.status(503).json({ message: 'Google authentication is not configured on the server' });
  }

  const { credential } = req.body;
  try {
    const client = getGoogleClient();
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: googleClientId,
    });
    const payload = ticket.getPayload();
    if (!payload || payload.email_verified !== true || !payload.email) {
      return res.status(401).json({ message: 'Google account email is not verified' });
    }
    const { email, name, picture } = payload;

    let user = await User.findOne({ email: email.toLowerCase() });

    if (!user) {
      // Create a new user with a dummy password
      const dummyPassword = crypto.randomBytes(16).toString('hex');
      user = await User.create({
        name,
        email,
        password: dummyPassword,
        photo: picture,
      });
    }

    const token = generateToken(res, user._id);
    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      state: user.state,
      district: user.district,
      role: user.role,
      photo: user.photo,
      token,
    });
  } catch (error) {
    console.error('Google Auth Error:', error);
    res.status(401).json({ message: 'Google authentication failed' });
  }
};

export { registerUser, loginUser, googleAuth, getUserProfile, updateUserProfile };
