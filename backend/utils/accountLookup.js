const Admin = require('../models/Admin');
const User = require('../models/User');

const escapeRegExp = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getIdentifierQuery = (loginIdentifier) => {
  const normalizedIdentifier = String(loginIdentifier || '').toLowerCase();
  const exactIdentifier = `^${escapeRegExp(loginIdentifier)}$`;

  return {
    $or: [
      { email: normalizedIdentifier },
      { username: { $regex: exactIdentifier, $options: 'i' } },
      { name: { $regex: exactIdentifier, $options: 'i' } },
      { fullName: { $regex: exactIdentifier, $options: 'i' } },
    ],
  };
};

const getAccountModelName = (account) => {
  if (!account) {
    return 'User';
  }

  const modelName = account.constructor?.modelName;
  return modelName === 'Admin' ? 'Admin' : 'User';
};

const findAccountById = async (role, id, select = '') => {
  if (role === 'admin') {
    const admin = await Admin.findById(id).select(select);
    if (admin) {
      return admin;
    }
  }

  return User.findById(id).select(select);
};

const findAccountByIdentifier = async (loginIdentifier, select = '') => {
  const query = getIdentifierQuery(loginIdentifier);
  const admin = await Admin.findOne(query).select(select);
  if (admin) {
    return admin;
  }

  return User.findOne(query).select(select);
};

const getAccountDisplayName = (account) =>
  account?.name ||
  account?.fullName ||
  account?.username ||
  account?.email ||
  'Unknown';

module.exports = {
  findAccountById,
  findAccountByIdentifier,
  getAccountDisplayName,
  getAccountModelName,
  getIdentifierQuery,
};
