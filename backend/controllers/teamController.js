const mongoose = require('mongoose');
const User = require('../models/User');
const LoginActivity = require('../models/LoginActivity');

const normalizeRole = (value) => String(value || '').toLowerCase().trim();

const buildDisplayName = (user) =>
  user?.name ||
  user?.fullName ||
  user?.username ||
  user?.email ||
  'Unknown';

const getSuccessfulLoginMap = async (userIds = []) => {
  if (!userIds.length) {
    return new Map();
  }

  const activities = await LoginActivity.aggregate([
    {
      $match: {
        userId: {
          $in: userIds.map((userId) => new mongoose.Types.ObjectId(String(userId))),
        },
        status: 'success',
      },
    },
    { $sort: { loginAt: -1 } },
    {
      $group: {
        _id: '$userId',
        lastLogin: { $first: '$loginAt' },
        ipAddress: { $first: '$ipAddress' },
        deviceInfo: { $first: '$deviceInfo' },
      },
    },
  ]);

  return new Map(
    activities.map((activity) => [String(activity._id), activity])
  );
};

const buildManagerUserCountMap = async () => {
  const counts = await User.aggregate([
    { $match: { role: 'user', managerId: { $ne: null } } },
    {
      $group: {
        _id: '$managerId',
        totalUsers: { $sum: 1 },
      },
    },
  ]);

  return new Map(counts.map((item) => [String(item._id), item.totalUsers]));
};

const getManagers = async (req, res, next) => {
  try {
    const managers = await User.find({ role: 'manager' })
      .select('name fullName username email role createdAt isActive')
      .sort({ createdAt: -1 })
      .lean();

    const managerCounts = await buildManagerUserCountMap();

    return res.status(200).json({
      success: true,
      managers: managers.map((manager) => ({
        _id: manager._id,
        name: buildDisplayName(manager),
        email: manager.email || '',
        role: 'manager',
        isActive: manager.isActive !== false,
        createdAt: manager.createdAt || null,
        totalUsers: managerCounts.get(String(manager._id)) || 0,
      })),
    });
  } catch (error) {
    return next(error);
  }
};

const getUsers = async (req, res, next) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const skip = (page - 1) * limit;
    const roleFilter = normalizeRole(req.query.role);

    const query = {};
    if (roleFilter && ['admin', 'manager', 'user'].includes(roleFilter)) {
      query.role = roleFilter;
    }

    const [users, total, managerCounts] = await Promise.all([
      User.find(query)
        .select('name fullName username email role managerId createdAt isActive isBlocked')
        .populate('managerId', 'name fullName username email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(query),
      buildManagerUserCountMap(),
    ]);

    const lastLoginMap = await getSuccessfulLoginMap(users.map((user) => user._id));

    return res.status(200).json({
      success: true,
      users: users.map((user) => {
        const manager = user.managerId
          ? {
              _id: user.managerId._id,
              name: buildDisplayName(user.managerId),
              email: user.managerId.email || '',
              role: normalizeRole(user.managerId.role) || 'manager',
            }
          : null;
        const lastLogin = lastLoginMap.get(String(user._id));

        return {
          _id: user._id,
          name: buildDisplayName(user),
          username: user.username || '',
          email: user.email || '',
          role: normalizeRole(user.role),
          managerId: manager?._id || null,
          manager,
          lastLogin: lastLogin?.lastLogin || null,
          lastIp: lastLogin?.ipAddress || null,
          lastDevice: lastLogin?.deviceInfo || null,
          isActive: user.isActive !== false,
          isBlocked: Boolean(user.isBlocked),
          createdAt: user.createdAt || null,
          totalUsers: normalizeRole(user.role) === 'manager'
            ? managerCounts.get(String(user._id)) || 0
            : 0,
        };
      }),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const assignManager = async (req, res, next) => {
  try {
    const userId = String(req.body?.userId || '').trim();
    const managerId = String(req.body?.managerId || '').trim();

    if (!userId || !managerId) {
      return res.status(400).json({
        success: false,
        message: 'User ID and manager ID are required',
      });
    }

    if (!mongoose.Types.ObjectId.isValid(userId) || !mongoose.Types.ObjectId.isValid(managerId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user or manager id',
      });
    }

    const [user, manager] = await Promise.all([
      User.findById(userId),
      User.findOne({ _id: managerId, role: 'manager' }),
    ]);

    if (!manager) {
      return res.status(404).json({
        success: false,
        message: 'Manager not found',
      });
    }

    if (!user || normalizeRole(user.role) !== 'user') {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    if (user.managerId && String(user.managerId) === String(manager._id)) {
      return res.status(409).json({
        success: false,
        message: 'User is already assigned to this manager',
      });
    }

    if (user.managerId) {
      return res.status(409).json({
        success: false,
        message: 'User already has a manager assigned',
      });
    }

    user.managerId = manager._id;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Manager assigned successfully',
      user: {
        _id: user._id,
        name: buildDisplayName(user),
        email: user.email || '',
        role: 'user',
        managerId: manager._id,
        manager: {
          _id: manager._id,
          name: buildDisplayName(manager),
          email: manager.email || '',
          role: 'manager',
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

const reassignManager = async (req, res, next) => {
  try {
    const userId = String(req.body?.userId || '').trim();
    const managerId = String(req.body?.newManagerId || req.body?.managerId || '').trim();

    if (!userId || !managerId) {
      return res.status(400).json({
        success: false,
        message: 'User ID and manager ID are required',
      });
    }

    const [user, manager] = await Promise.all([
      User.findOne({ _id: userId, role: 'user' }),
      User.findOne({ _id: managerId, role: 'manager' }),
    ]);

    if (!user || !manager) {
      return res.status(404).json({
        success: false,
        message: 'User or manager not found',
      });
    }

    user.managerId = manager._id;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'User reassigned successfully',
      user: {
        _id: user._id,
        name: buildDisplayName(user),
        email: user.email || '',
        managerId: manager._id,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const getTeamStructure = async (req, res, next) => {
  try {
    const [managers, users] = await Promise.all([
      User.find({ role: 'manager' })
        .select('name fullName username email role isActive createdAt')
        .sort({ createdAt: -1 })
        .lean(),
      User.find({ role: 'user' })
        .select('name fullName username email role isActive isBlocked managerId createdAt')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const lastLoginMap = await getSuccessfulLoginMap(users.map((user) => user._id));

    const teamStructure = managers.map((manager) => {
      const assignedUsers = users
        .filter((user) => String(user.managerId || '') === String(manager._id))
        .map((user) => {
          const lastLogin = lastLoginMap.get(String(user._id));

          return {
            _id: user._id,
            name: buildDisplayName(user),
            username: user.username || '',
            email: user.email || '',
            role: 'user',
            isActive: user.isActive !== false,
            isBlocked: Boolean(user.isBlocked),
            createdAt: user.createdAt || null,
            lastLogin: lastLogin?.lastLogin || null,
          };
        });

      return {
        manager: {
          _id: manager._id,
          name: buildDisplayName(manager),
          username: manager.username || '',
          email: manager.email || '',
          role: 'manager',
          isActive: manager.isActive !== false,
          createdAt: manager.createdAt || null,
        },
        assignedUsers,
        totalUsers: assignedUsers.length,
      };
    });

    const unassignedUsers = users
      .filter((user) => !user.managerId)
      .map((user) => ({
        _id: user._id,
        name: buildDisplayName(user),
        username: user.username || '',
        email: user.email || '',
        role: 'user',
        isActive: user.isActive !== false,
        isBlocked: Boolean(user.isBlocked),
        createdAt: user.createdAt || null,
      }));

    return res.status(200).json({
      success: true,
      data: {
        teamStructure,
        unassignedUsers,
        totalManagers: managers.length,
        totalUsers: users.length,
      },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  assignManager,
  getManagers,
  getTeamStructure,
  getUsers,
  reassignManager,
};
