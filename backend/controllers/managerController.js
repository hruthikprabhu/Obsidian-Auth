const User = require('../models/User');
const Task = require('../models/Task');
const LoginActivity = require('../models/LoginActivity');
const { getManagedUserIds } = require('../utils/fileAccess');

const buildDisplayName = (user) =>
  user?.name ||
  user?.fullName ||
  user?.username ||
  user?.email ||
  'Unknown';

const buildTaskQuery = (managerId, filters = {}) => {
  const query = { assignedBy: managerId };

  if (filters.status && ['pending', 'completed', 'approved'].includes(filters.status)) {
    query.status = filters.status;
  }

  if (filters.assignedTo) {
    query.assignedTo = filters.assignedTo;
  }

  return query;
};

const getManagerStats = async (req, res, next) => {
  try {
    const managerId = req.user.id;
    const teamUserIds = await getManagedUserIds(managerId);
    const now = new Date();

    const [tasksAssigned, tasksCompleted, pendingTasks, overdueTasks] = await Promise.all([
      Task.countDocuments({ assignedBy: managerId }),
      Task.countDocuments({ assignedBy: managerId, status: 'completed' }),
      Task.countDocuments({ assignedBy: managerId, status: 'pending' }),
      Task.countDocuments({
        assignedBy: managerId,
        status: 'pending',
        dueDate: { $lt: now },
      }),
    ]);

    const stats = {
      teamMembers: teamUserIds.length,
      totalUsersUnderManager: teamUserIds.length,
      tasksAssigned,
      tasksCompleted,
      pendingTasks,
      overdueTasks,
    };

    return res.status(200).json({
      success: true,
      stats,
      ...stats,
    });
  } catch (error) {
    return next(error);
  }
};

const getTeamMembers = async (req, res, next) => {
  try {
    const managerId = req.user.id;
    const members = await User.find({
      role: 'user',
      managerId,
    })
      .select('name fullName username email role createdAt isActive')
      .sort({ createdAt: -1 })
      .lean();

    const memberIds = members.map((member) => member._id);

    const [taskCounts, loginActivities] = await Promise.all([
      memberIds.length
        ? Task.aggregate([
            {
              $match: {
                assignedTo: { $in: memberIds },
              },
            },
            {
              $group: {
                _id: '$assignedTo',
                taskCount: { $sum: 1 },
              },
            },
          ])
        : [],
      memberIds.length
        ? LoginActivity.aggregate([
            {
              $match: {
                userId: { $in: memberIds },
                status: 'success',
              },
            },
            { $sort: { loginAt: -1 } },
            {
              $group: {
                _id: '$userId',
                lastLogin: { $first: '$loginAt' },
                ipAddress: { $first: '$ipAddress' },
              },
            },
          ])
        : [],
    ]);

    const taskCountMap = new Map(
      taskCounts.map((item) => [String(item._id), item.taskCount])
    );
    const lastLoginMap = new Map(
      loginActivities.map((item) => [String(item._id), item])
    );

    const users = members.map((member) => {
      const lastLogin = lastLoginMap.get(String(member._id));

      return {
        _id: member._id,
        name: buildDisplayName(member),
        username: member.username || '',
        email: member.email || '',
        role: 'user',
        taskCount: taskCountMap.get(String(member._id)) || 0,
        lastLogin: lastLogin?.lastLogin || null,
        lastIp: lastLogin?.ipAddress || null,
        isActive: member.isActive !== false,
        createdAt: member.createdAt || null,
      };
    });

    return res.status(200).json({
      success: true,
      teamMembers: users.length,
      users,
    });
  } catch (error) {
    return next(error);
  }
};

const getActivityLogs = async (req, res, next) => {
  try {
    const managerId = req.user.id;
    const teamUserIds = await getManagedUserIds(managerId);
    const activityUserIds = [...teamUserIds, req.user._id || req.user.id];

    const activities = await LoginActivity.find({
      userId: { $in: activityUserIds },
    })
      .sort({ loginAt: -1, timestamp: -1 })
      .limit(50)
      .lean();

    const logs = activities.map((activity) => ({
      _id: activity._id,
      username: activity.name || activity.username || activity.email || 'Unknown',
      action:
        activity.status === 'success'
          ? 'LOGIN'
          : activity.status === 'blocked'
            ? 'BLOCKED ACCESS'
            : 'FAILED LOGIN',
      ipAddress: activity.ipAddress || 'N/A',
      loginStatus: activity.status || activity.loginStatus || 'unknown',
      timestamp: activity.loginAt || activity.timestamp || activity.createdAt,
    }));

    return res.status(200).json({
      success: true,
      logs,
      data: logs,
    });
  } catch (error) {
    return next(error);
  }
};

const getManagerTasks = async (req, res, next) => {
  try {
    const managerId = req.user.id;
    const query = buildTaskQuery(managerId, {
      status: String(req.query?.status || '').trim().toLowerCase(),
      assignedTo: String(req.query?.assignedTo || '').trim() || undefined,
    });

    const tasks = await Task.find(query)
      .populate('assignedTo', 'name fullName username email role')
      .populate('assignedBy', 'name fullName username email role')
      .sort({ status: 1, dueDate: 1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      tasks,
      count: tasks.length,
    });
  } catch (error) {
    return next(error);
  }
};

const createManagerTask = async (req, res, next) => {
  try {
    const managerId = req.user.id;
    const assignedTo = String(req.body?.assignedTo || '').trim();
    const title = String(req.body?.title || '').trim();
    const description = String(req.body?.description || '').trim();
    const priority = String(req.body?.priority || 'medium').trim().toLowerCase();
    const dueDateValue = String(req.body?.dueDate || '').trim();

    if (!assignedTo || !title) {
      return res.status(400).json({
        success: false,
        message: 'Assigned user and title are required',
      });
    }

    if (!['low', 'medium', 'high'].includes(priority)) {
      return res.status(400).json({
        success: false,
        message: 'Priority must be low, medium, or high',
      });
    }

    const assignee = await User.findOne({
      _id: assignedTo,
      role: 'user',
      managerId,
    }).select('name fullName username email role');

    if (!assignee) {
      return res.status(404).json({
        success: false,
        message: 'Assigned user was not found in your team',
      });
    }

    let parsedDueDate = null;
    if (dueDateValue) {
      parsedDueDate = new Date(dueDateValue);

      if (Number.isNaN(parsedDueDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'Due date is invalid',
        });
      }
    }

    const task = await Task.create({
      assignedBy: managerId,
      assignedTo: assignee._id,
      title,
      description,
      priority,
      dueDate: parsedDueDate,
      status: 'pending',
    });

    const populatedTask = await Task.findById(task._id)
      .populate('assignedTo', 'name fullName username email role')
      .populate('assignedBy', 'name fullName username email role')
      .lean();

    return res.status(201).json({
      success: true,
      message: 'Task assigned successfully',
      task: populatedTask,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createManagerTask,
  getActivityLogs,
  getManagerStats,
  getManagerTasks,
  getTeamMembers,
};
