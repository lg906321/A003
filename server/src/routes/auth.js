const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { generateToken } = require('../utils/auth');
const User = require('../models/User');
const { getUserColor } = require('../utils/helpers');

router.post('/login', async (req, res) => {
  try {
    const { name, email } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Name is required' });
    }

    let user = null;
    if (email) {
      user = await User.findOne({ email });
    }

    if (!user) {
      const id = uuidv4();
      user = new User({
        id,
        name,
        email,
        color: getUserColor(Math.floor(Math.random() * 10)),
      });
      await user.save();
    }

    const token = generateToken(user);
    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        color: user.color,
      },
      token,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/guest', async (req, res) => {
  try {
    const { name } = req.body;
    const id = uuidv4();
    const user = {
      id,
      name: name || `Guest_${Math.floor(Math.random() * 10000)}`,
      color: getUserColor(Math.floor(Math.random() * 10)),
    };

    const token = generateToken(user);
    res.json({
      user,
      token,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
