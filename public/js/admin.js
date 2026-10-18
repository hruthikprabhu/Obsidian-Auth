(function initializeAdminPages() {
  var API = window.ObsidianAPI;
  var UI = window.ObsidianUI;
  var Auth = window.ObsidianAuth;
  var Uploads = window.ObsidianUploads;

  var adminState = {
    files: [],
    users: [],
  };
  var adminDashboardFocusBound = false;

  function goToPaymentPage(planCode, billingCycle) {
    var params = new URLSearchParams({
      planCode: planCode,
      billingCycle: billingCycle,
    });
    window.location.href = '/payment?' + params.toString();
  }

  function adminPageTemplate(page) {
    if (page === 'dashboard') {
      return [
        '<section class="metrics-grid" id="admin-dashboard-metrics"></section>',
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Subscription & storage</h3><p>Plan quota, billing, and upgrade controls for this admin account.</p></div>',
        '<div id="admin-subscription-panel"></div>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Trusted devices</h3><p>Devices currently approved for password sign-in.</p></div>',
        '<div id="admin-trusted-devices"></div>',
        '</article>',
        '</section>',
        '<section class="panel">',
        '<div class="panel__header"><h3>Payment verification</h3><p>Review submitted UPI and QR payments, then approve or reject them.</p></div>',
        '<div id="admin-payment-queue"></div>',
        '</section>',
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Recent login activity</h3><p>Latest login events across the system.</p></div>',
        '<div id="admin-recent-logs"></div>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Recent assigned tasks</h3><p>Current task delivery across all managers.</p></div>',
        '<div id="admin-recent-tasks"></div>',
        '</article>',
        '</section>',
        '<section class="panel">',
        '<div class="panel__header"><h3>Security alerts</h3><p>Flagged authentication events surfaced for operational review.</p></div>',
        '<div id="admin-alerts"></div>',
        '</section>',
        '<section class="panel">',
        '<div class="panel__header"><h3>Threat analytics</h3><p>Upload threat volume, blocked attempts, and the latest security pipeline outcomes.</p></div>',
        '<div id="admin-threat-snapshot"></div>',
        '</section>',
      ].join('');
    }

    if (page === 'users') {
      return [
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Create staff account</h3><p>Create an admin or manager account without leaving the dashboard.</p></div>',
        '<form class="form-grid" id="create-account-form">',
        '<label class="field"><span>Full name</span><input name="fullName" type="text" required /></label>',
        '<label class="field"><span>Username</span><input name="username" type="text" required /></label>',
        '<label class="field"><span>Email</span><input name="email" type="email" required /></label>',
        '<label class="field"><span>Password</span><input name="password" type="password" required /></label>',
        '<label class="field"><span>Role</span><select name="role"><option value="manager">Manager</option><option value="admin">Admin</option></select></label>',
        '<div class="field field--full"><button class="btn" type="submit">Create account</button></div>',
        '</form>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Team assignment</h3><p>Assign unassigned users or move them to another manager.</p></div>',
        '<form class="form-grid" id="assign-manager-form">',
        '<label class="field"><span>Unassigned user</span><select id="assign-user-select" name="userId"></select></label>',
        '<label class="field"><span>Manager</span><select id="assign-manager-select" name="managerId"></select></label>',
        '<div class="field field--full"><button class="btn btn--secondary" type="submit">Assign manager</button></div>',
        '</form>',
        '<form class="form-grid form-grid--compact" id="reassign-manager-form">',
        '<label class="field"><span>Existing user</span><select id="reassign-user-select" name="userId"></select></label>',
        '<label class="field"><span>New manager</span><select id="reassign-manager-select" name="managerId"></select></label>',
        '<div class="field field--full"><button class="btn btn--ghost" type="submit">Reassign manager</button></div>',
        '</form>',
        '</article>',
        '</section>',
        '<section class="panel">',
        '<div class="panel__header"><h3>Users and managers</h3><p>Review roles, block status, activity, and assignments in one place.</p></div>',
        '<div id="admin-users-table"></div>',
        '</section>',
        '<section class="panel">',
        '<div class="panel__header"><h3>Team structure</h3><p>Current manager-to-user mapping across the platform.</p></div>',
        '<div id="admin-team-structure"></div>',
        '</section>',
      ].join('');
    }

    if (page === 'logs') {
      return [
        '<section class="panel">',
        '<div class="panel__header"><h3>Activity logs</h3><p>Filter recent authentication events by status.</p></div>',
        '<form class="toolbar" id="log-filter-form">',
        '<label class="field field--inline"><span>Status</span><select name="status"><option value="all">All</option><option value="success">Success</option><option value="failed">Failed</option><option value="blocked">Blocked</option></select></label>',
        '<button class="btn btn--secondary" type="submit">Refresh logs</button>',
        '</form>',
        '<div id="admin-logs-table"></div>',
        '</section>',
      ].join('');
    }

    if (page === 'files') {
      return [
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Upload file</h3><p>Admin uploads can use visibility rules for secure distribution.</p></div>',
        '<form class="form-grid" id="admin-file-upload-form">',
        Uploads.renderFilePicker({
          label: 'Files',
          title: 'Drop files here or click to browse',
          helper: 'Admins can upload multiple secure files with previews, progress tracking, and folder selection.',
        }),
        '<label class="field"><span>S3 folder</span><select name="folder">' + Uploads.renderFolderOptions('documents') + '</select></label>',
        '<label class="field field--full"><span>Description</span><textarea name="description" rows="3" placeholder="Optional file note"></textarea></label>',
        '<label class="field"><span>Visibility</span><select name="visibility"><option value="private">Private</option><option value="manager">Managers</option><option value="user">All users</option></select></label>',
        '<label class="field"><span>Assign to user</span><select id="admin-file-assignee" name="assignedTo"></select></label>',
        '<div class="field field--full"><button class="btn" type="submit">Upload file</button></div>',
        '</form>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>File overview</h3><p>Quick counts for file governance and operational review.</p></div>',
        '<div class="metrics-grid" id="admin-file-stats"></div>',
        '</article>',
        '</section>',
        '<section class="panel">',
        '<div class="panel__header"><h3>All uploaded files</h3><p>Download, block, or remove files without exposing backend folders.</p></div>',
        '<div id="admin-files-table"></div>',
        '</section>',
      ].join('');
    }

    if (page === 'threat-analytics') {
      return '<div id="threat-analytics-root"></div>';
    }

    if (page === 'analytics') {
      return '<div id="system-analytics-root"></div>';
    }

    return [
      '<section class="metrics-grid" id="admin-health-cards"></section>',
      '<section class="panel-grid panel-grid--split">',
      '<article class="panel">',
      '<div class="panel__header"><h3>Current admin IP</h3><p>Server-side IP tracking for the signed-in admin.</p></div>',
      '<div id="admin-ip-card"></div>',
      '</article>',
      '<article class="panel">',
      '<div class="panel__header"><h3>Suspicious IPs</h3><p>Repeated failed attempts ranked by risk.</p></div>',
      '<div id="admin-suspicious-ips"></div>',
      '</article>',
      '</section>',
      '<section class="panel-grid panel-grid--split">',
      '<article class="panel">',
      '<div class="panel__header"><h3>Security alerts</h3><p>Latest failed and blocked login attempts.</p></div>',
      '<div id="admin-security-alerts"></div>',
      '</article>',
      '<article class="panel">',
      '<div class="panel__header"><h3>Blocked accounts</h3><p>Accounts currently prevented from logging in.</p></div>',
      '<div id="admin-blocked-users"></div>',
      '</article>',
      '</section>',
      '<section class="panel">',
      '<div class="panel__header"><h3>Recent monitored activity</h3><p>Live security monitoring feed from existing backend records.</p></div>',
      '<div id="admin-security-feed"></div>',
      '</section>',
    ].join('');
  }

  function renderTrustedDevicesTable(devices) {
    return UI.renderTable([
      {
        label: 'Device',
        render: function renderDevice(device) {
          return '<strong>' + UI.escapeHtml(device.deviceName || 'Unknown device') + '</strong><div class="cell-meta">' + UI.escapeHtml((device.browser || 'Unknown') + ' | ' + (device.os || 'Unknown')) + '</div>';
        },
      },
      {
        label: 'IP',
        render: function renderIp(device) {
          return UI.escapeHtml(device.ipAddress || (device.ipHistory && device.ipHistory[0] ? device.ipHistory[0].ipAddress : 'Unknown'));
        },
      },
      {
        label: 'Last active',
        render: function renderLastActive(device) {
          return UI.escapeHtml(UI.formatDateTime(device.lastActiveAt || device.lastLogin));
        },
      },
      {
        label: 'Expires',
        render: function renderExpiry(device) {
          return UI.escapeHtml(UI.formatDate(device.expiresAt));
        },
      },
      {
        label: 'Action',
        render: function renderActions(device) {
          return '<button class="btn btn--danger btn--small" data-action="revoke-device" data-id="' + UI.escapeHtml(device._id) + '">Revoke</button>';
        },
      },
    ], devices, 'Trusted devices will appear after you choose to remember one.');
  }

  function renderSubscriptionPanel(summary, history, catalog) {
    var subscription = summary || {};
    var payments = history && history.payments ? history.payments.slice(0, 3) : [];
    var purchaseOptions = [];

    (catalog && catalog.addon ? catalog.addon : []).forEach(function eachPlan(plan) {
      purchaseOptions.push({
        value: plan.code,
        label: plan.name + ' (' + UI.formatStorage(plan.storageGb) + ')',
      });
    });

    (catalog && catalog.enterprise ? catalog.enterprise : []).forEach(function eachPlan(plan) {
      purchaseOptions.push({
        value: plan.code,
        label: plan.name + ' (' + UI.formatStorage(plan.storageGb) + ')',
      });
    });

    return [
      '<div class="subscription-panel">',
      '<div class="subscription-panel__headline">',
      '<strong>' + UI.escapeHtml(subscription.currentPlanName || 'Free Admin Plan') + '</strong>',
      subscription.enterprise ? UI.badge('Enterprise', 'accent') : '',
      '</div>',
      UI.progressBar(
        subscription.usagePercent || 0,
        'Storage usage',
        UI.formatFileSize(subscription.usedBytes || 0) + ' used of ' + UI.formatStorage(subscription.storageLimitGb || 0)
      ),
      UI.renderDefinitionList([
        { label: 'Remaining storage', value: UI.formatFileSize(subscription.remainingBytes || 0) },
        { label: 'Billing cycle', value: subscription.billingCycle || 'free' },
        { label: 'Upload speed', value: subscription.uploadSpeedLabel || 'Role based' },
        { label: 'Expiry date', value: UI.formatDate(subscription.expiresAt, 'No expiry') },
        { label: 'Priority access', value: subscription.priorityAccess ? 'Enabled' : 'Standard' },
      ]),
      '<form class="form-grid form-grid--compact subscription-upgrade-form" id="admin-upgrade-form">',
      '<label class="field"><span>Upgrade</span><select name="planCode">' + UI.optionsMarkup(purchaseOptions, 'Select a storage plan') + '</select></label>',
      '<label class="field"><span>Billing</span><select name="billingCycle"><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>',
      '<div class="field field--full"><button class="btn btn--secondary" type="submit">Continue to payment</button></div>',
      '</form>',
      '<div class="subscription-history"><h4>Recent billing</h4>',
      payments.length
        ? payments.map(function mapPayment(payment) {
            return [
              '<div class="subscription-history__item">',
              '<div><strong>' + UI.escapeHtml(payment.planName || 'Plan') + '</strong>',
              payment.transactionReference ? '<div class="cell-meta">UTR / TXN: ' + UI.escapeHtml(payment.transactionReference) + '</div>' : '',
              '</div>',
              '<span>' + UI.escapeHtml(UI.formatCurrency(payment.amount || 0, payment.currency || 'INR')) + ' | ' + UI.escapeHtml(UI.formatDate(payment.submittedAt || payment.paidAt)) + ' ' + UI.badge(payment.status || 'completed') + '</span>',
              '</div>',
            ].join('');
          }).join('')
        : '<p class="cell-meta">No paid upgrades recorded yet.</p>',
      '</div>',
      '</div>',
    ].join('');
  }

  function renderStatusBadge(value) {
    return UI.badge(value || 'unknown');
  }

  function renderAdminPaymentQueue(payments) {
    return UI.renderTable([
      {
        label: 'User',
        render: function renderUser(payment) {
          var user = payment.user || {};
          return '<strong>' + UI.escapeHtml(user.name || 'Unknown user') + '</strong><div class="cell-meta">' + UI.escapeHtml((user.email || 'No email') + ' | ' + (user.role || payment.role || 'user')) + '</div>';
        },
      },
      {
        label: 'Plan',
        render: function renderPlan(payment) {
          return '<strong>' + UI.escapeHtml(payment.planName || 'Plan') + '</strong><div class="cell-meta">' + UI.escapeHtml((payment.billingCycle || 'monthly') + ' | ' + (payment.paymentMethod || 'manual')) + '</div>';
        },
      },
      {
        label: 'Amount',
        render: function renderAmount(payment) {
          return UI.escapeHtml(UI.formatCurrency(payment.amount || 0, payment.currency || 'INR')) + '<div class="cell-meta">' + UI.escapeHtml(payment.transactionReference || 'No reference') + '</div>';
        },
      },
      {
        label: 'Submitted',
        render: function renderSubmitted(payment) {
          var reviewed = payment.reviewedAt ? 'Reviewed: ' + UI.formatDateTime(payment.reviewedAt) : 'Awaiting review';
          return UI.escapeHtml(UI.formatDateTime(payment.submittedAt || payment.paidAt || payment.createdAt)) + '<div class="cell-meta">' + UI.escapeHtml(reviewed) + '</div>';
        },
      },
      {
        label: 'Status',
        render: function renderState(payment) {
          return renderStatusBadge(payment.status || 'pending');
        },
      },
      {
        label: 'Actions',
        render: function renderActions(payment) {
          if ((payment.status || 'pending') !== 'pending') {
            return '<div class="cell-meta">' + UI.escapeHtml(payment.verificationNotes || payment.rejectionReason || 'Review completed') + '</div>';
          }

          return [
            '<div class="table-action-stack">',
            '<button class="btn btn--secondary btn--small" data-action="approve-payment" data-id="' + UI.escapeHtml(payment._id) + '">Approve</button>',
            '<button class="btn btn--danger btn--small" data-action="reject-payment" data-id="' + UI.escapeHtml(payment._id) + '">Reject</button>',
            '</div>',
          ].join('');
        },
      },
    ], payments, 'Payment verification requests will appear here after users submit transaction proofs.');
  }

  function renderAdminUsersTable(users) {
    return UI.renderTable([
      {
        label: 'User',
        render: function renderUser(row) {
          return '<strong>' + UI.escapeHtml(row.name || row.email || 'Unknown') + '</strong><div class="cell-meta">' + UI.escapeHtml(row.email || '') + '</div>';
        },
      },
      {
        label: 'Role',
        render: function renderRole(row) {
          var options = UI.optionsMarkup([
            { value: 'user', label: 'User' },
            { value: 'manager', label: 'Manager' },
            { value: 'admin', label: 'Admin' },
          ], '', row.role);
          return '<div class="table-action-stack"><select class="table-select" data-role-select="' + UI.escapeHtml(row._id) + '">' + options + '</select><button class="btn btn--ghost btn--small" data-action="save-role" data-id="' + UI.escapeHtml(row._id) + '">Save role</button></div>';
        },
      },
      {
        label: 'Manager',
        render: function renderManager(row) {
          return UI.escapeHtml(row.manager && row.manager.name ? row.manager.name : 'Unassigned');
        },
      },
      {
        label: 'Activity',
        render: function renderActivity(row) {
          return UI.escapeHtml(UI.formatDateTime(row.lastLogin, 'No successful login')) + '<div class="cell-meta">' + UI.escapeHtml(row.lastIp || 'No IP tracked yet') + '</div>';
        },
      },
      {
        label: 'Status',
        render: function renderState(row) {
          var parts = [
            UI.badge(row.isActive ? 'active' : 'inactive'),
            UI.badge(row.isBlocked ? 'blocked' : 'clear'),
          ];
          return parts.join(' ');
        },
      },
      {
        label: 'Actions',
        render: function renderActions(row) {
          return [
            '<div class="table-action-stack">',
            '<button class="btn btn--secondary btn--small" data-action="toggle-status" data-id="' + UI.escapeHtml(row._id) + '">',
            row.isActive ? 'Deactivate' : 'Activate',
            '</button>',
            '<button class="btn btn--ghost btn--small" data-action="toggle-block" data-id="' + UI.escapeHtml(row._id) + '" data-blocked="' + String(Boolean(row.isBlocked)) + '">',
            row.isBlocked ? 'Unblock' : 'Block',
            '</button>',
            '<button class="btn btn--danger btn--small" data-action="delete-user" data-id="' + UI.escapeHtml(row._id) + '">Delete</button>',
            '</div>',
          ].join('');
        },
      },
    ], users, 'Create or register users to populate this table.');
  }

  function renderTeamStructure(data) {
    var structure = (data && data.teamStructure) || [];
    if (!structure.length) {
      return UI.emptyState('No team assignments yet', 'Assign a user to a manager to populate the team map.');
    }

    return '<div class="stack-list">' + structure.map(function mapEntry(entry) {
      var manager = entry.manager || {};
      var names = (entry.assignedUsers || []).map(function mapUser(user) {
        return '<span class="mini-pill">' + UI.escapeHtml(user.name || user.email || 'User') + '</span>';
      }).join('');
      return [
        '<article class="stack-card">',
        '<div class="stack-card__header">',
        '<div><h4>' + UI.escapeHtml(manager.name || 'Manager') + '</h4><p>' + UI.escapeHtml(manager.email || '') + '</p></div>',
        '<span class="stack-card__count">' + UI.escapeHtml(String(entry.totalUsers || 0)) + ' users</span>',
        '</div>',
        '<div class="mini-pill-group">' + (names || '<span class="cell-meta">No assigned users</span>') + '</div>',
        '</article>',
      ].join('');
    }).join('') + '</div>';
  }

  function renderAdminTaskTable(tasks) {
    return UI.renderTable([
      {
        label: 'Task',
        render: function renderTitle(task) {
          return '<strong>' + UI.escapeHtml(task.title || 'Untitled task') + '</strong><div class="cell-meta">' + UI.escapeHtml(task.description || 'No description') + '</div>';
        },
      },
      {
        label: 'Assigned to',
        render: function renderAssigned(task) {
          var assignee = task.assignedTo || {};
          return UI.escapeHtml(assignee.name || assignee.username || assignee.email || 'Unassigned');
        },
      },
      {
        label: 'Manager',
        render: function renderManager(task) {
          var manager = task.assignedBy || {};
          return UI.escapeHtml(manager.name || manager.username || manager.email || 'Unknown');
        },
      },
      {
        label: 'Priority',
        render: function renderPriority(task) {
          return UI.badge(task.priority || 'medium');
        },
      },
      {
        label: 'Status',
        render: function renderStatus(task) {
          return UI.badge(task.status || 'pending');
        },
      },
      {
        label: 'Due',
        render: function renderDue(task) {
          return UI.escapeHtml(UI.formatDate(task.dueDate, 'No due date'));
        },
      },
    ], tasks, 'Tasks created by managers will appear here.');
  }

  function renderAdminFileTable(files) {
    return UI.renderTable([
      {
        label: 'File',
        render: function renderFile(file) {
          return '<strong>' + UI.escapeHtml(file.fileName || 'Untitled') + '</strong><div class="cell-meta">' + UI.escapeHtml(file.description || 'No description') + '</div>';
        },
      },
      {
        label: 'Owner',
        render: function renderOwner(file) {
          return UI.escapeHtml(file.uploaderName || (file.uploadedBy && file.uploadedBy.name) || 'Unknown');
        },
      },
      {
        label: 'Visibility',
        render: function renderVisibility(file) {
          return UI.badge(file.visibility || 'private');
        },
      },
      {
        label: 'Type',
        render: function renderType(file) {
          return UI.escapeHtml((file.fileType || 'FILE') + ' | ' + UI.formatFileSize(file.fileSize || file.size));
        },
      },
      {
        label: 'State',
        render: function renderState(file) {
          var flags = [UI.badge(file.isBlocked ? 'blocked' : 'active')];
          flags.push(UI.badge(file.riskLevel || 'SAFE', file.riskLevel === 'HIGH RISK' ? 'danger' : file.riskLevel === 'MEDIUM RISK' ? 'warning' : 'success'));
          if (file.isSuspicious) {
            flags.push(UI.badge('flagged', 'warning'));
          }
          if (file.scanStatus) {
            flags.push(UI.badge(file.scanStatus));
          }
          return flags.join(' ');
        },
      },
      {
        label: 'Actions',
        render: function renderActions(file) {
          return [
            '<div class="table-action-stack">',
            file.isPreviewable ? '<button class="btn btn--secondary btn--small" data-action="preview-file" data-id="' + UI.escapeHtml(file._id) + '">Preview</button>' : '',
            '<button class="btn btn--ghost btn--small" data-action="download-file" data-id="' + UI.escapeHtml(file._id) + '">Download</button>',
            '<button class="btn btn--secondary btn--small" data-action="replace-file" data-id="' + UI.escapeHtml(file._id) + '">Replace</button>',
            '<button class="btn btn--secondary btn--small" data-action="toggle-file" data-id="' + UI.escapeHtml(file._id) + '">',
            file.isBlocked ? 'Unblock' : 'Block',
            '</button>',
            '<button class="btn btn--danger btn--small" data-action="delete-file" data-id="' + UI.escapeHtml(file._id) + '">Delete</button>',
            '</div>',
          ].join('');
        },
      },
    ], files, 'No files have been uploaded yet.');
  }

  function renderLogTable(logs) {
    return UI.renderTable([
      {
        label: 'User',
        render: function renderUser(log) {
          return '<strong>' + UI.escapeHtml(log.username || 'Unknown') + '</strong><div class="cell-meta">' + UI.escapeHtml(log.email || '') + '</div>';
        },
      },
      {
        label: 'Status',
        render: function renderStatus(log) {
          return renderStatusBadge(log.loginStatus || log.status || 'unknown');
        },
      },
      {
        label: 'IP',
        render: function renderIp(log) {
          return UI.escapeHtml(log.ipAddress || 'N/A');
        },
      },
      {
        label: 'Device',
        render: function renderDevice(log) {
          return UI.escapeHtml(log.device || log.browser || 'Unknown');
        },
      },
      {
        label: 'Time',
        render: function renderTime(log) {
          return UI.escapeHtml(UI.formatDateTime(log.timestamp || log.loginAt));
        },
      },
    ], logs, 'Login activity will appear here once authentication is used.');
  }

  function renderThreatSnapshot(analytics) {
    var data = analytics || {};
    var summary = data.summary || {};
    var topThreats = (data.recentThreats || []).slice(0, 5);

    return [
      '<div class="metrics-grid metrics-grid--compact">',
      UI.metricCard('Blocked uploads', UI.safeNumber(summary.totalThreatsBlocked || 0), 'Uploads stopped before S3', 'danger'),
      UI.metricCard('Malware detections', UI.safeNumber(summary.malwareDetections || 0), 'ClamAV or duplicate hash matches', 'warning'),
      UI.metricCard('Upload attempts', UI.safeNumber(summary.uploadAttempts || 0), 'Safe and blocked attempts combined', 'primary'),
      UI.metricCard('Dangerous files', UI.safeNumber(summary.dangerousFileAttempts || 0), 'Executables and hidden payloads', 'accent'),
      '</div>',
      '<div class="cell-meta threat-inline-note">Live snapshot refreshes on each dashboard load. Open the full analytics console for charts, alert triage, and the real-time feed.</div>',
      '<div class="stack-list">',
      topThreats.length
        ? topThreats.map(function mapThreat(threat) {
            return '<article class="stack-card stack-card--threat"><div class="stack-card__header"><div><h4>' + UI.escapeHtml(threat.originalName || threat.fileName || 'Upload event') + '</h4><p>' + UI.escapeHtml(threat.detectionReason || 'No reason recorded') + '</p></div><div>' + UI.badge(threat.riskLevel || 'SAFE', threat.riskLevel === 'HIGH RISK' ? 'danger' : threat.riskLevel === 'MEDIUM RISK' ? 'warning' : 'success') + '</div></div></article>';
          }).join('')
        : UI.emptyState('No upload threats yet', 'Recent upload scan activity will appear here once files move through the secure pipeline.'),
      '</div>',
      '<div class="panel-inline-actions"><a class="btn btn--ghost" href="/admin/threat-analytics.html">Open threat analytics</a></div>',
    ].join('');
  }

  async function loadAdminDashboard() {
    var results = await Promise.all([
      API.apiFetch('/admin/stats'),
      API.apiFetch('/admin/role-counts'),
      API.apiFetch('/admin/all-tasks'),
      API.apiFetch('/admin/recent-logs'),
      API.apiFetch('/admin/files'),
      API.apiFetch('/admin/security-alerts'),
      API.apiFetch('/subscriptions/me'),
      API.apiFetch('/subscriptions/history'),
      API.apiFetch('/subscriptions/catalog', { redirectOnAuthFailure: false }),
      API.apiFetch('/auth/trusted-devices'),
      API.apiFetch('/admin/threat-analytics'),
      API.apiFetch('/admin/payments?status=pending,completed,rejected&limit=20'),
    ]);

    var stats = results[0] && results[0].stats ? results[0].stats : {};
    var counts = results[1] && results[1].counts ? results[1].counts : {};
    var tasks = results[2] && results[2].data ? results[2].data : [];
    var logs = results[3] && (results[3].logs || results[3].data) ? (results[3].logs || results[3].data) : [];
    var files = results[4] && results[4].files ? results[4].files : [];
    var alerts = results[5] && results[5].data ? results[5].data : [];
    var subscription = results[6] && results[6].subscription ? results[6].subscription : {};
    var history = results[7] && results[7].history ? results[7].history : {};
    var catalog = results[8] && results[8].catalog ? results[8].catalog : {};
    var trustedDevices = results[9] && results[9].devices ? results[9].devices : [];
    var threatAnalytics = results[10] && results[10].analytics ? results[10].analytics : {};
    var paymentQueue = results[11] && results[11].payments ? results[11].payments : [];

    UI.setPlanBadge(subscription.enterpriseBadge || '');

    UI.setHtml('#admin-dashboard-metrics', [
      UI.metricCard('Total users', UI.safeNumber(stats.totalUsers || counts.user || 0), 'Registered standard users', 'primary'),
      UI.metricCard('Managers', UI.safeNumber(stats.totalManagers || counts.manager || 0), 'Active manager accounts', 'secondary'),
      UI.metricCard('Admins', UI.safeNumber(stats.totalAdmins || counts.admin || 0), 'Administrative accounts', 'accent'),
      UI.metricCard('Tasks', UI.safeNumber(tasks.length), 'Assignments tracked across managers'),
      UI.metricCard('Files', UI.safeNumber(files.length), 'Stored documents available via API'),
      UI.metricCard('Active sessions', UI.safeNumber(stats.activeSessions || 0), 'Successful logins in the last 24 hours'),
      UI.metricCard('Failed logins', UI.safeNumber(stats.failedLogins || 0), 'Failed attempts recorded by the backend'),
      UI.metricCard('Blocked logins', UI.safeNumber(stats.blockedLogins || 0), 'Blocked access attempts'),
    ].join(''));

    UI.setHtml('#admin-recent-logs', renderLogTable(logs.slice(0, 10)));
    UI.setHtml('#admin-subscription-panel', renderSubscriptionPanel(subscription, history, catalog));
    UI.setHtml('#admin-trusted-devices', renderTrustedDevicesTable(trustedDevices));
    UI.setHtml('#admin-payment-queue', renderAdminPaymentQueue(paymentQueue));
    UI.setHtml('#admin-recent-tasks', renderAdminTaskTable(tasks.slice(0, 8)));
    UI.setHtml('#admin-alerts', renderLogTable(alerts.slice(0, 10)));
    UI.setHtml('#admin-threat-snapshot', renderThreatSnapshot(threatAnalytics));
    bindAdminDashboardActions();
  }

  function bindAdminDashboardActions() {
    var trustedDevicesRoot = UI.qs('#admin-trusted-devices');
    var paymentQueueRoot = UI.qs('#admin-payment-queue');
    var upgradeForm = UI.qs('#admin-upgrade-form');

    if (trustedDevicesRoot && trustedDevicesRoot.dataset.bound !== 'true') {
      trustedDevicesRoot.dataset.bound = 'true';
      trustedDevicesRoot.addEventListener('click', async function handleTrustedDeviceAction(event) {
        var button = event.target.closest('[data-action="revoke-device"]');
        if (!button) {
          return;
        }

        try {
          await API.apiFetch('/auth/trusted-devices/' + encodeURIComponent(button.dataset.id), {
            method: 'DELETE',
          });
          UI.showToast('Trusted device revoked.', 'success');
          await loadAdminDashboard();
        } catch (error) {
          UI.showToast(error.message || 'Unable to revoke this device.', 'danger');
        }
      });
    }

    if (paymentQueueRoot && paymentQueueRoot.dataset.bound !== 'true') {
      paymentQueueRoot.dataset.bound = 'true';
      paymentQueueRoot.addEventListener('click', async function handlePaymentReview(event) {
        var button = event.target.closest('[data-action="approve-payment"], [data-action="reject-payment"]');
        var action;
        var defaultNotes;
        var notes;
        var result;

        if (!button) {
          return;
        }

        action = button.dataset.action === 'reject-payment' ? 'reject' : 'approve';
        defaultNotes = action === 'reject'
          ? 'Payment proof could not be verified.'
          : 'Payment verified manually.';
        notes = window.prompt(
          action === 'reject'
            ? 'Add a rejection reason for this payment request.'
            : 'Optional approval note for this payment request.',
          defaultNotes
        );

        if (action === 'reject' && notes === null) {
          return;
        }

        notes = String(notes == null ? defaultNotes : notes).trim();
        if (action === 'reject' && !notes) {
          UI.showToast('Add a rejection reason before rejecting this payment.', 'warning');
          return;
        }

        UI.setButtonBusy(button, true, action === 'reject' ? 'Rejecting...' : 'Approving...');
        try {
          result = await API.apiFetch('/admin/payments/' + encodeURIComponent(button.dataset.id) + '/' + action, {
            method: 'PATCH',
            body: {
              notes: notes || defaultNotes,
            },
          });
          if (action === 'approve') {
            UI.showToast(
              result && result.emailSent === false
                ? 'Payment approved and subscription activated, but the upgrade email was not confirmed.'
                : 'Payment approved and subscription activated successfully.',
              result && result.emailSent === false ? 'warning' : 'success'
            );
          } else {
            UI.showToast('Payment request rejected.', 'success');
          }
          await loadAdminDashboard();
        } catch (error) {
          UI.showToast(error.message || 'Unable to review this payment request.', 'danger');
        } finally {
          UI.setButtonBusy(button, false);
        }
      });
    }

    if (upgradeForm && upgradeForm.dataset.bound !== 'true') {
      upgradeForm.dataset.bound = 'true';
      upgradeForm.addEventListener('submit', function handleUpgrade(event) {
        event.preventDefault();
        if (!upgradeForm.planCode.value) {
          UI.showToast('Select a storage plan before upgrading.', 'warning');
          return;
        }

        goToPaymentPage(upgradeForm.planCode.value, upgradeForm.billingCycle.value);
      });
    }
  }

  function bindAdminDashboardRefreshOnFocus() {
    if (adminDashboardFocusBound) {
      return;
    }

    adminDashboardFocusBound = true;
    window.addEventListener('focus', function refreshAdminDashboardOnFocus() {
      loadAdminDashboard().catch(function noop() {});
    });
  }

  function bindUsersTableActions() {
    var tableRoot = UI.qs('#admin-users-table');
    if (!tableRoot) {
      return;
    }

    tableRoot.addEventListener('click', async function handleAction(event) {
      var button = event.target.closest('[data-action]');
      if (!button) {
        return;
      }

      var action = button.dataset.action;
      var id = button.dataset.id;

      try {
        if (action === 'save-role') {
          var roleSelect = UI.qs('[data-role-select="' + id + '"]', tableRoot);
          await API.apiFetch('/admin/users/' + id + '/role', {
            method: 'PATCH',
            body: { role: roleSelect ? roleSelect.value : 'user' },
          });
          UI.showToast('User role updated.', 'success');
        }

        if (action === 'toggle-status') {
          await API.apiFetch('/admin/users/' + id + '/toggle-status', {
            method: 'PATCH',
          });
          UI.showToast('User status updated.', 'success');
        }

        if (action === 'toggle-block') {
          await API.apiFetch('/auth/admin/users/' + id + '/toggle-block', {
            method: 'POST',
            body: { isBlocked: button.dataset.blocked !== 'true' },
          });
          UI.showToast('User block status updated.', 'success');
        }

        if (action === 'delete-user') {
          await API.apiFetch('/admin/users/' + id, {
            method: 'DELETE',
          });
          UI.showToast('User deleted.', 'success');
        }

        await loadUsersPage();
      } catch (error) {
        UI.showToast(error.message || 'Unable to update user.', 'danger');
      }
    });
  }

  async function loadUsersPage() {
    var responses = await Promise.all([
      API.apiFetch('/admin/users?limit=100'),
      API.apiFetch('/admin/managers'),
      API.apiFetch('/admin/team-structure'),
    ]);

    var users = responses[0] && responses[0].users ? responses[0].users : [];
    var managers = responses[1] && responses[1].managers ? responses[1].managers : [];
    var teamData = responses[2] && responses[2].data ? responses[2].data : {};
    var unassignedUsers = teamData.unassignedUsers || [];
    var standardUsers = users.filter(function filterUsers(user) {
      return user.role === 'user';
    });

    adminState.users = users;

    UI.populateSelect('#assign-user-select', unassignedUsers.map(function mapUser(user) {
      return { value: user._id, label: user.name + ' (' + user.email + ')' };
    }), 'Select unassigned user');

    UI.populateSelect('#assign-manager-select', managers.map(function mapManager(manager) {
      return { value: manager._id, label: manager.name + ' (' + manager.email + ')' };
    }), 'Select manager');

    UI.populateSelect('#reassign-user-select', standardUsers.map(function mapUser(user) {
      return { value: user._id, label: user.name + ' (' + (user.manager && user.manager.name ? user.manager.name : 'no manager') + ')' };
    }), 'Select user');

    UI.populateSelect('#reassign-manager-select', managers.map(function mapManager(manager) {
      return { value: manager._id, label: manager.name + ' (' + manager.email + ')' };
    }), 'Select manager');

    UI.setHtml('#admin-users-table', renderAdminUsersTable(users));
    UI.setHtml('#admin-team-structure', renderTeamStructure(teamData));
  }

  function bindUsersForms() {
    var createForm = UI.qs('#create-account-form');
    var assignForm = UI.qs('#assign-manager-form');
    var reassignForm = UI.qs('#reassign-manager-form');

    if (createForm && createForm.dataset.bound !== 'true') {
      createForm.dataset.bound = 'true';
      createForm.addEventListener('submit', async function submitCreate(event) {
        event.preventDefault();
        var button = createForm.querySelector('button[type="submit"]');
        UI.setButtonBusy(button, true, 'Creating...');
        try {
          await API.apiFetch('/admin/create-account', {
            method: 'POST',
            body: {
              fullName: createForm.fullName.value.trim(),
              username: createForm.username.value.trim(),
              email: createForm.email.value.trim(),
              password: createForm.password.value,
              role: createForm.role.value,
            },
          });
          createForm.reset();
          UI.showToast('Staff account created successfully.', 'success');
          await loadUsersPage();
        } catch (error) {
          UI.showToast(error.message || 'Unable to create account.', 'danger');
        } finally {
          UI.setButtonBusy(button, false);
        }
      });
    }

    if (assignForm && assignForm.dataset.bound !== 'true') {
      assignForm.dataset.bound = 'true';
      assignForm.addEventListener('submit', async function submitAssign(event) {
        event.preventDefault();
        var button = assignForm.querySelector('button[type="submit"]');
        UI.setButtonBusy(button, true, 'Assigning...');
        try {
          await API.apiFetch('/admin/assign-member', {
            method: 'POST',
            body: {
              userId: assignForm.userId.value,
              managerId: assignForm.managerId.value,
            },
          });
          UI.showToast('Manager assigned successfully.', 'success');
          await loadUsersPage();
        } catch (error) {
          UI.showToast(error.message || 'Unable to assign manager.', 'danger');
        } finally {
          UI.setButtonBusy(button, false);
        }
      });
    }

    if (reassignForm && reassignForm.dataset.bound !== 'true') {
      reassignForm.dataset.bound = 'true';
      reassignForm.addEventListener('submit', async function submitReassign(event) {
        event.preventDefault();
        var button = reassignForm.querySelector('button[type="submit"]');
        UI.setButtonBusy(button, true, 'Reassigning...');
        try {
          await API.apiFetch('/admin/reassign-member', {
            method: 'PATCH',
            body: {
              userId: reassignForm.userId.value,
              managerId: reassignForm.managerId.value,
            },
          });
          UI.showToast('User reassigned successfully.', 'success');
          await loadUsersPage();
        } catch (error) {
          UI.showToast(error.message || 'Unable to reassign manager.', 'danger');
        } finally {
          UI.setButtonBusy(button, false);
        }
      });
    }
  }

  async function loadLogsPage(status) {
    var filter = status || 'all';
    var response = await API.apiFetch('/admin/activity-logs?status=' + encodeURIComponent(filter));
    var logs = response && response.data ? response.data : [];
    UI.setHtml('#admin-logs-table', renderLogTable(logs));
  }

  function bindLogsPage() {
    var form = UI.qs('#log-filter-form');
    if (!form || form.dataset.bound === 'true') {
      return;
    }

    form.dataset.bound = 'true';
    form.addEventListener('submit', function submitFilter(event) {
      event.preventDefault();
      loadLogsPage(form.status.value).catch(function handleError(error) {
        UI.showToast(error.message || 'Unable to refresh logs.', 'danger');
      });
    });
  }

  async function loadFilesPage() {
    var responses = await Promise.all([
      API.apiFetch('/admin/files'),
      API.apiFetch('/admin/users?limit=100'),
    ]);

    var overview = responses[0] || {};
    var usersResponse = responses[1] || {};
    var files = overview.files || [];
    var stats = overview.stats || {};
    var users = usersResponse.users || [];

    adminState.files = files;

    UI.populateSelect('#admin-file-assignee', users.map(function mapUser(user) {
      return { value: user._id, label: user.name + ' (' + user.role + ')' };
    }), 'Optional assignee');

    UI.setHtml('#admin-file-stats', [
      UI.metricCard('Total files', UI.safeNumber(stats.totalFiles || files.length), 'All stored documents', 'primary'),
      UI.metricCard('Flagged files', UI.safeNumber(stats.suspiciousFiles || 0), 'Marked as suspicious by filters', 'warning'),
      UI.metricCard('Blocked files', UI.safeNumber(stats.blockedFiles || 0), 'Currently disabled for download', 'danger'),
      UI.metricCard('Visible documents', UI.safeNumber(files.length), 'Records returned to the admin view'),
    ].join(''));

    UI.setHtml('#admin-files-table', renderAdminFileTable(files));
  }

  function bindFilesPage() {
    var uploadForm = UI.qs('#admin-file-upload-form');
    var filesTable = UI.qs('#admin-files-table');
    var uploader = uploadForm ? Uploads.attachFileDropzone(uploadForm) : null;

    if (uploadForm && uploadForm.dataset.bound !== 'true') {
      uploadForm.dataset.bound = 'true';
      uploadForm.addEventListener('submit', async function submitUpload(event) {
        event.preventDefault();
        var button = uploadForm.querySelector('button[type="submit"]');
        var selectedFiles = uploader ? uploader.getFiles() : [];

        if (!selectedFiles.length) {
          UI.showToast('Choose at least one file to upload.', 'warning');
          return;
        }

        var formData = new FormData();
        Uploads.appendFiles(formData, selectedFiles);
        formData.append('description', uploadForm.description.value.trim());
        formData.append('folder', uploadForm.folder.value);
        formData.append('visibility', uploadForm.visibility.value);
        if (uploadForm.assignedTo.value) {
          formData.append('assignedTo', uploadForm.assignedTo.value);
        }

        UI.setButtonBusy(button, true, 'Uploading...');
        try {
          await Uploads.uploadWithProgress({
            path: '/files',
            method: 'POST',
            formData: formData,
            onProgress: function onProgress(percent, message) {
              if (uploader) {
                uploader.setProgress(percent, message || 'Uploading files...');
              }
            },
          });
          uploadForm.reset();
          if (uploader) {
            uploader.clear();
          }
          UI.showToast('File uploaded successfully.', 'success');
          await loadFilesPage();
        } catch (error) {
          if (uploader) {
            uploader.setProgress(100, error.message || 'Upload blocked by security policy.');
          }
          UI.showToast(error.message || 'Unable to upload file.', 'danger');
        } finally {
          UI.setButtonBusy(button, false);
        }
      });
    }

    if (filesTable && filesTable.dataset.bound !== 'true') {
      filesTable.dataset.bound = 'true';
      filesTable.addEventListener('click', async function handleFileAction(event) {
        var button = event.target.closest('[data-action]');
        if (!button) {
          return;
        }

        var action = button.dataset.action;
        var id = button.dataset.id;

        try {
          if (action === 'preview-file') {
            window.open('/api/files/' + encodeURIComponent(id) + '/preview', '_blank', 'noopener');
            return;
          }

          if (action === 'download-file') {
            window.location.href = '/api/files/' + encodeURIComponent(id) + '/download';
            return;
          }

          if (action === 'replace-file') {
            Uploads.pickSingleFile({
              accept: Uploads.FILE_ACCEPT,
              onSelect: async function onSelect(file) {
                if (!file) {
                  return;
                }

                var formData = new FormData();
                formData.append('file', file);

                try {
                  await Uploads.uploadWithProgress({
                    path: '/files/' + id,
                    method: 'PATCH',
                    formData: formData,
                  });
                  UI.showToast('File replaced successfully.', 'success');
                  await loadFilesPage();
                } catch (error) {
                  UI.showToast(error.message || 'Unable to replace file.', 'danger');
                }
              },
            });
            return;
          }

          if (action === 'toggle-file') {
            await API.apiFetch('/admin/files/' + id + '/toggle-block', {
              method: 'PATCH',
            });
            UI.showToast('File status updated.', 'success');
          }

          if (action === 'delete-file') {
            await API.apiFetch('/admin/files/' + id, {
              method: 'DELETE',
            });
            UI.showToast('File deleted.', 'success');
          }

          await loadFilesPage();
        } catch (error) {
          UI.showToast(error.message || 'Unable to update file.', 'danger');
        }
      });
    }
  }

  async function loadSecurityPage() {
    var responses = await Promise.all([
      API.apiFetch('/admin/security-monitoring'),
      API.apiFetch('/admin/system-health'),
      API.apiFetch('/admin/blocked-users?limit=20'),
      API.apiFetch('/admin/suspicious-ips'),
      API.apiFetch('/admin/security-alerts'),
      API.apiFetch('/admin/my-ip'),
    ]);

    var monitoring = responses[0] && responses[0].data ? responses[0].data : {};
    var health = responses[1] || {};
    var blocked = responses[2] && responses[2].users ? responses[2].users : [];
    var suspicious = responses[3] && responses[3].data ? responses[3].data : [];
    var alerts = responses[4] && responses[4].data ? responses[4].data : [];
    var ipData = responses[5] || {};

    UI.setHtml('#admin-health-cards', [
      UI.metricCard('Auth service', health.authService || 'healthy', 'Authentication subsystem status', 'primary'),
      UI.metricCard('Database', health.database || 'warning', 'MongoDB connection state', 'secondary'),
      UI.metricCard('API gateway', health.apiGateway || 'healthy', 'Route availability status', 'accent'),
      UI.metricCard('Security scanner', health.securityScanner || 'healthy', 'Security monitor state', 'warning'),
    ].join(''));

    UI.setHtml('#admin-ip-card', UI.renderDefinitionList([
      { label: 'IP address', value: ipData.ipAddress || 'Unavailable' },
      { label: 'Location', value: ipData.location || 'Unknown' },
      { label: 'Checked at', value: UI.formatDateTime(ipData.timestamp) },
    ]));

    UI.setHtml('#admin-suspicious-ips', UI.renderTable([
      { label: 'IP address', key: 'ipAddress' },
      {
        label: 'Attempts',
        render: function renderAttempts(item) {
          return UI.escapeHtml(String(item.attemptCount || item.failedAttempts || 0));
        },
      },
      {
        label: 'Risk',
        render: function renderRisk(item) {
          return UI.badge(item.riskLevel || 'warning');
        },
      },
    ], suspicious, 'Suspicious IPs will appear after repeated failed logins.'));

    UI.setHtml('#admin-security-alerts', renderLogTable(alerts));
    UI.setHtml('#admin-blocked-users', UI.renderTable([
      {
        label: 'User',
        render: function renderUser(user) {
          return '<strong>' + UI.escapeHtml(user.name || user.email || 'Unknown') + '</strong><div class="cell-meta">' + UI.escapeHtml(user.email || '') + '</div>';
        },
      },
      {
        label: 'Role',
        render: function renderRole(user) {
          return UI.badge(user.role || 'user');
        },
      },
      {
        label: 'Created',
        render: function renderCreated(user) {
          return UI.escapeHtml(UI.formatDate(user.createdAt));
        },
      },
    ], blocked, 'No blocked users at the moment.'));

    UI.setHtml('#admin-security-feed', renderLogTable((monitoring.recentActivity || []).slice(0, 20)));
  }

  async function initAdminPage() {
    var body = document.body;
    if (!body || body.dataset.role !== 'admin') {
      return;
    }

    var page = body.dataset.page || 'dashboard';
    var title = body.dataset.title || 'Admin';
    var user = await Auth.requireAuth(['admin']);
    if (!user) {
      return;
    }

    UI.renderProtectedShell({
      role: 'admin',
      page: page,
      title: title,
      user: user,
      content: adminPageTemplate(page),
      subtitle: 'Administrative visibility across users, files, tasks, activity, and security.',
    });
    Uploads.bindProfileImageUploader();
    Auth.bindLogoutButtons(document);

    try {
      if (page === 'dashboard') {
        await loadAdminDashboard();
        bindAdminDashboardRefreshOnFocus();
      }

      if (page === 'users') {
        bindUsersForms();
        bindUsersTableActions();
        await loadUsersPage();
      }

      if (page === 'logs') {
        bindLogsPage();
        await loadLogsPage('all');
      }

      if (page === 'files') {
        bindFilesPage();
        await loadFilesPage();
      }

      if (page === 'security') {
        await loadSecurityPage();
      }

      if (page === 'threat-analytics' && window.ObsidianThreatAnalytics && typeof window.ObsidianThreatAnalytics.mount === 'function') {
        await window.ObsidianThreatAnalytics.mount({
          page: page,
          role: 'admin',
        });
      }

      if (page === 'analytics' && window.ObsidianSystemAnalytics && typeof window.ObsidianSystemAnalytics.mount === 'function') {
        await window.ObsidianSystemAnalytics.mount({
          page: page,
          role: 'admin',
        });
      }
    } catch (error) {
      UI.showToast(error.message || 'Unable to load the admin page.', 'danger');
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initAdminPage);
  }
}());
