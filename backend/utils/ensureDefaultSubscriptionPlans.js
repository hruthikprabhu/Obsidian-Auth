const Admin = require('../models/Admin');
const User = require('../models/User');
const {
  migrateLegacyAccountsToDefaultPlans,
  seedDefaultSubscriptionPlans,
} = require('../services/subscriptionService');

const ensureDefaultSubscriptionPlans = async () => {
  await seedDefaultSubscriptionPlans();

  const [users, admins] = await Promise.all([
    User.find()
      .select('_id role createdAt')
      .lean(),
    Admin.find()
      .select('_id role createdAt')
      .lean(),
  ]);

  await migrateLegacyAccountsToDefaultPlans({
    accounts: [
      ...users.map((account) => ({ ...account, userModel: 'User' })),
      ...admins.map((account) => ({ ...account, userModel: 'Admin' })),
    ],
  });
};

module.exports = ensureDefaultSubscriptionPlans;
