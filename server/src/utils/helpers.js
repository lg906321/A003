const { v4: uuidv4 } = require('uuid');

const colors = [
  '#4285f4', '#ea4335', '#34a853', '#fbbc05',
  '#8e44ad', '#e91e63', '#00bcd4', '#ff5722',
  '#795548', '#607d8b'
];

const generateUserId = () => uuidv4();

const getUserColor = (index) => colors[index % colors.length];

module.exports = { generateUserId, getUserColor, colors };
