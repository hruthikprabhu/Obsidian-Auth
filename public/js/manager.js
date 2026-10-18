(function initializeManagerPages() {
  var API = window.ObsidianAPI;
  var UI = window.ObsidianUI;
  var Auth = window.ObsidianAuth;
  var Uploads = window.ObsidianUploads;
  var managerDashboardFocusBound = false;
  var managerThreatStream = null;

  function goToPaymentPage(planCode, billingCycle) {
    var params = new URLSearchParams({
      planCode: planCode,
      billingCycle: billingCycle,
    });
    window.location.href = '/payment?' + params.toString();
  }

  function managerPageTemplate(page) {
    if (page === 'dashboard') {
      return [
        '<section class="metrics-grid" id="manager-dashboard-metrics"></section>',
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Subscription & storage</h3><p>Quota visibility, billing details, and upgrade controls.</p></div>',
        '<div id="manager-subscription-panel"></div>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Trusted devices</h3><p>Devices approved for direct password sign-in.</p></div>',
        '<div id="manager-trusted-devices"></div>',
        '</article>',
        '</section>',
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Recent activity</h3><p>Login activity across your team and your own account.</p></div>',
        '<div id="manager-activity-table"></div>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Team snapshot</h3><p>Assigned team members and their latest access details.</p></div>',
        '<div id="manager-team-table"></div>',
        '</article>',
        '</section>',
        '<section class="panel">',
        '<div class="panel__header"><h3>File visibility</h3><p>Shared files you can reach through the permission system.</p></div>',
        '<div id="manager-file-summary"></div>',
        '</section>',
      ].join('');
    }

    if (page === 'tasks') {
      return [
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Assign task</h3><p>Create and assign work to a user in your team.</p></div>',
        '<form class="form-grid" id="manager-task-form">',
        '<label class="field"><span>Team member</span><select id="manager-task-assignee" name="assignedTo"></select></label>',
        '<label class="field"><span>Priority</span><select name="priority"><option value="medium">Medium</option><option value="high">High</option><option value="low">Low</option></select></label>',
        '<label class="field field--full"><span>Task title</span><input name="title" type="text" required /></label>',
        '<label class="field field--full"><span>Description</span><textarea name="description" rows="3" placeholder="Optional task context"></textarea></label>',
        '<label class="field"><span>Due date</span><input name="dueDate" type="date" /></label>',
        '<div class="field field--full"><button class="btn" type="submit">Assign task</button></div>',
        '</form>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Task overview</h3><p>Live counts based on the manager task API.</p></div>',
        '<div class="metrics-grid" id="manager-task-stats"></div>',
        '</article>',
        '</section>',
        '<section class="panel">',
        '<div class="panel__header"><h3>Assigned tasks</h3><p>Pending and completed work items created by this manager.</p></div>',
        '<div id="manager-tasks-table"></div>',
        '</section>',
      ].join('');
    }

    if (page === 'team') {
      return [
        '<section class="metrics-grid" id="manager-team-metrics"></section>',
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Team members</h3><p>Current roster with login and task information.</p></div>',
        '<div id="manager-team-members"></div>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Your current IP</h3><p>Server-side IP tracking for the manager role.</p></div>',
        '<div id="manager-ip-card"></div>',
        '</article>',
        '</section>',
        '<section class="panel">',
        '<div class="panel__header"><h3>Recent team activity</h3><p>Audit-friendly login history from the backend.</p></div>',
        '<div id="manager-team-activity"></div>',
        '</section>',
      ].join('');
    }

    return [
      '<section class="panel-grid panel-grid--split">',
      '<article class="panel">',
      '<div class="panel__header"><h3>Upload file</h3><p>Upload a file for yourself or your managed workspace.</p></div>',
      '<form class="form-grid" id="manager-file-form">',
      Uploads.renderFilePicker({
        label: 'Files',
        title: 'Drop files here or click to browse',
        helper: 'Managers can upload multiple secure files with progress tracking and previews.',
      }),
      '<label class="field"><span>S3 folder</span><select name="folder">' + Uploads.renderFolderOptions('documents') + '</select></label>',
      '<label class="field field--full"><span>Description</span><textarea name="description" rows="3" placeholder="Optional file note"></textarea></label>',
      '<div class="field field--full"><button class="btn" type="submit">Upload file</button></div>',
      '</form>',
      '</article>',
      '<article class="panel">',
      '<div class="panel__header"><h3>File counts</h3><p>Your uploads and team-accessible files at a glance.</p></div>',
      '<div class="metrics-grid" id="manager-file-metrics"></div>',
      '</article>',
      '</section>',
      '<section class="panel">',
      '<div class="panel__header"><h3>Accessible files</h3><p>Files available to you through role and team permissions.</p></div>',
      '<div id="manager-files-table"></div>',
      '</section>',
      '<section class="panel-grid panel-grid--split">',
      '<article class="panel">',
      '<div class="panel__header"><h3>Team upload risk</h3><p>Blocked uploads, malware hits, and suspicious link activity for your workspace.</p></div>',
      '<div id="manager-threat-summary"></div>',
      '</article>',
      '<article class="panel">',
      '<div class="panel__header"><h3>Recent threat events</h3><p>Latest blocked uploads and scan outcomes from your team.</p></div>',
      '<div id="manager-threat-history"></div>',
      '</article>',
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
      '<strong>' + UI.escapeHtml(subscription.currentPlanName || 'Free Manager Plan') + '</strong>',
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
      '<form class="form-grid form-grid--compact subscription-upgrade-form" id="manager-upgrade-form">',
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

  function renderActivityTable(logs) {
    return UI.renderTable([
      {
        label: 'User',
        render: function renderUser(log) {
          return '<strong>' + UI.escapeHtml(log.username || 'Unknown') + '</strong>';
        },
      },
      {
        label: 'Action',
        render: function renderAction(log) {
          return UI.badge(log.action || log.loginStatus || 'unknown');
        },
      },
      {
        label: 'IP',
        key: 'ipAddress',
      },
      {
        label: 'Time',
        render: function renderTime(log) {
          return UI.escapeHtml(UI.formatDateTime(log.timestamp));
        },
      },
    ], logs, 'Activity will appear after team members log in.');
  }

  function renderTeamTable(users) {
    return UI.renderTable([
      {
        label: 'Member',
        render: function renderMember(user) {
          return '<strong>' + UI.escapeHtml(user.name || user.email || 'Unknown') + '</strong><div class="cell-meta">' + UI.escapeHtml(user.email || '') + '</div>';
        },
      },
      {
        label: 'Tasks',
        render: function renderTasks(user) {
          return UI.escapeHtml(String(UI.safeNumber(user.taskCount || 0)));
        },
      },
      {
        label: 'Latest login',
        render: function renderLogin(user) {
          return UI.escapeHtml(UI.formatDateTime(user.lastLogin, 'No successful login')) + '<div class="cell-meta">' + UI.escapeHtml(user.lastIp || 'No IP available') + '</div>';
        },
      },
      {
        label: 'Status',
        render: function renderStatus(user) {
          return UI.badge(user.isActive ? 'active' : 'inactive');
        },
      },
    ], users, 'Assign users to this manager from the admin console to populate the team.');
  }

  function renderTaskTable(tasks) {
    return UI.renderTable([
      {
        label: 'Task',
        render: function renderTitle(task) {
          return '<strong>' + UI.escapeHtml(task.title || 'Untitled task') + '</strong><div class="cell-meta">' + UI.escapeHtml(task.description || 'No description') + '</div>';
        },
      },
      {
        label: 'Assigned to',
        render: function renderAssignee(task) {
          var assignee = task.assignedTo || {};
          return UI.escapeHtml(assignee.name || assignee.email || 'Unknown');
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
    ], tasks, 'Create a task to populate this list.');
  }

  function renderFileTable(files) {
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
          return UI.escapeHtml(file.uploaderName || 'Unknown');
        },
      },
      {
        label: 'Visibility',
        render: function renderVisibility(file) {
          return UI.badge(file.visibility || 'private');
        },
      },
      {
        label: 'Size',
        render: function renderSize(file) {
          return UI.escapeHtml(UI.formatFileSize(file.fileSize || file.size));
        },
      },
      {
        label: 'Security',
        render: function renderSecurity(file) {
          return [
            UI.badge(file.riskLevel || 'SAFE', file.riskLevel === 'HIGH RISK' ? 'danger' : file.riskLevel === 'MEDIUM RISK' ? 'warning' : 'success'),
            UI.badge(file.scanStatus || 'passed'),
          ].join(' ');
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
            '<button class="btn btn--danger btn--small" data-action="delete-file" data-id="' + UI.escapeHtml(file._id) + '">Delete</button>',
            '</div>',
          ].join('');
        },
      },
    ], files, 'Upload a file or wait for shared files to appear.');
  }

  function renderThreatSummary(analytics) {
    var summary = analytics && analytics.summary ? analytics.summary : {};
    return [
      '<div class="metrics-grid metrics-grid--compact">',
      UI.metricCard('Blocked', UI.safeNumber(summary.totalThreatsBlocked || 0), 'Uploads blocked before S3', 'danger'),
      UI.metricCard('Malware', UI.safeNumber(summary.malwareDetections || 0), 'Detections from ClamAV or hash matches', 'warning'),
      UI.metricCard('Links', UI.safeNumber(summary.suspiciousLinks || 0), 'Suspicious link findings', 'accent'),
      UI.metricCard('Attempts', UI.safeNumber(summary.uploadAttempts || 0), 'All scanned upload attempts', 'primary'),
      '</div>',
    ].join('');
  }

  function renderThreatHistoryTable(threats) {
    return UI.renderTable([
      {
        label: 'Actor',
        render: function renderActor(threat) {
          return '<strong>' + UI.escapeHtml(threat.userName || threat.userEmail || threat.userId || 'Unknown') + '</strong><div class="cell-meta">' + UI.escapeHtml(threat.userRole || 'user') + '</div>';
        },
      },
      {
        label: 'File',
        render: function renderFile(threat) {
          return '<strong>' + UI.escapeHtml(threat.originalName || threat.fileName || 'Upload event') + '</strong><div class="cell-meta">' + UI.escapeHtml(threat.detectionReason || 'No reason recorded') + '</div>';
        },
      },
      {
        label: 'Risk',
        render: function renderRisk(threat) {
          return UI.badge(threat.riskLevel || 'SAFE', threat.riskLevel === 'HIGH RISK' ? 'danger' : threat.riskLevel === 'MEDIUM RISK' ? 'warning' : 'success');
        },
      },
      {
        label: 'Score',
        render: function renderScore(threat) {
          return UI.escapeHtml(String(UI.safeNumber(threat.threatScore || 0)));
        },
      },
      {
        label: 'Time',
        render: function renderTime(threat) {
          return UI.escapeHtml(UI.formatDateTime(threat.createdAt));
        },
      },
    ], threats, 'Threat events will appear after uploads are scanned.');
  }

  async function loadManagerDashboard() {
    var responses = await Promise.all([
      API.apiFetch('/manager/stats'),
      API.apiFetch('/manager/team-members'),
      API.apiFetch('/manager/activity-logs'),
      API.apiFetch('/files/counts'),
      API.apiFetch('/files'),
      API.apiFetch('/subscriptions/me'),
      API.apiFetch('/subscriptions/history'),
      API.apiFetch('/subscriptions/catalog', { redirectOnAuthFailure: false }),
      API.apiFetch('/auth/trusted-devices'),
    ]);

    var stats = responses[0] && responses[0].stats ? responses[0].stats : responses[0] || {};
    var members = responses[1] && responses[1].users ? responses[1].users : [];
    var logs = responses[2] && (responses[2].logs || responses[2].data) ? (responses[2].logs || responses[2].data) : [];
    var counts = responses[3] && responses[3].counts ? responses[3].counts : {};
    var files = responses[4] && responses[4].files ? responses[4].files : [];
    var subscription = responses[5] && responses[5].subscription ? responses[5].subscription : {};
    var history = responses[6] && responses[6].history ? responses[6].history : {};
    var catalog = responses[7] && responses[7].catalog ? responses[7].catalog : {};
    var trustedDevices = responses[8] && responses[8].devices ? responses[8].devices : [];

    UI.setPlanBadge(subscription.enterpriseBadge || '');

    UI.setHtml('#manager-dashboard-metrics', [
      UI.metricCard('Team members', UI.safeNumber(stats.teamMembers || members.length), 'Users currently assigned to you', 'primary'),
      UI.metricCard('Tasks assigned', UI.safeNumber(stats.tasksAssigned || 0), 'Tasks created through the manager API'),
      UI.metricCard('Tasks completed', UI.safeNumber(stats.tasksCompleted || 0), 'Completed by users', 'accent'),
      UI.metricCard('Pending tasks', UI.safeNumber(stats.pendingTasks || 0), 'Still awaiting completion', 'warning'),
      UI.metricCard('Overdue tasks', UI.safeNumber(stats.overdueTasks || 0), 'Pending tasks past their due date', 'danger'),
      UI.metricCard('My files', UI.safeNumber(counts.myFiles || 0), 'Files uploaded from this account'),
      UI.metricCard('Shared files', UI.safeNumber(counts.otherUsersFiles || 0), 'Files shared through team permissions'),
      UI.metricCard('Accessible files', UI.safeNumber(files.length), 'Total files visible to this manager'),
    ].join(''));

    UI.setHtml('#manager-activity-table', renderActivityTable(logs.slice(0, 12)));
    UI.setHtml('#manager-team-table', renderTeamTable(members.slice(0, 8)));
    UI.setHtml('#manager-subscription-panel', renderSubscriptionPanel(subscription, history, catalog));
    UI.setHtml('#manager-trusted-devices', renderTrustedDevicesTable(trustedDevices));
    UI.setHtml('#manager-file-summary', renderFileTable(files.slice(0, 8)));
    bindManagerDashboardActions();
  }

  function bindManagerDashboardActions() {
    var trustedDevicesRoot = UI.qs('#manager-trusted-devices');
    var upgradeForm = UI.qs('#manager-upgrade-form');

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
          await loadManagerDashboard();
        } catch (error) {
          UI.showToast(error.message || 'Unable to revoke this device.', 'danger');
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

  function bindManagerDashboardRefreshOnFocus() {
    if (managerDashboardFocusBound) {
      return;
    }

    managerDashboardFocusBound = true;
    window.addEventListener('focus', function refreshManagerDashboardOnFocus() {
      loadManagerDashboard().catch(function noop() {});
    });
  }

  async function loadManagerTasks() {
    var responses = await Promise.all([
      API.apiFetch('/manager/team-members'),
      API.apiFetch('/manager/tasks'),
      API.apiFetch('/manager/stats'),
    ]);

    var members = responses[0] && responses[0].users ? responses[0].users : [];
    var tasks = responses[1] && responses[1].tasks ? responses[1].tasks : [];
    var stats = responses[2] && responses[2].stats ? responses[2].stats : responses[2] || {};

    UI.populateSelect('#manager-task-assignee', members.map(function mapMember(member) {
      return { value: member._id, label: member.name + ' (' + member.email + ')' };
    }), 'Select a team member');

    UI.setHtml('#manager-task-stats', [
      UI.metricCard('Total tasks', UI.safeNumber(stats.tasksAssigned || tasks.length), 'Assignments created by this manager', 'primary'),
      UI.metricCard('Completed', UI.safeNumber(stats.tasksCompleted || 0), 'Completed tasks', 'accent'),
      UI.metricCard('Pending', UI.safeNumber(stats.pendingTasks || 0), 'Open work items', 'warning'),
      UI.metricCard('Overdue', UI.safeNumber(stats.overdueTasks || 0), 'Pending tasks past due', 'danger'),
    ].join(''));

    UI.setHtml('#manager-tasks-table', renderTaskTable(tasks));
  }

  function bindManagerTaskForm() {
    var form = UI.qs('#manager-task-form');
    if (!form || form.dataset.bound === 'true') {
      return;
    }

    form.dataset.bound = 'true';
    form.addEventListener('submit', async function submitTask(event) {
      event.preventDefault();
      var button = form.querySelector('button[type="submit"]');
      UI.setButtonBusy(button, true, 'Assigning...');

      try {
        await API.apiFetch('/manager/tasks', {
          method: 'POST',
          body: {
            assignedTo: form.assignedTo.value,
            title: form.title.value.trim(),
            description: form.description.value.trim(),
            priority: form.priority.value,
            dueDate: form.dueDate.value,
          },
        });
        form.reset();
        UI.showToast('Task assigned successfully.', 'success');
        await loadManagerTasks();
      } catch (error) {
        UI.showToast(error.message || 'Unable to assign task.', 'danger');
      } finally {
        UI.setButtonBusy(button, false);
      }
    });
  }

  async function loadManagerTeam() {
    var responses = await Promise.all([
      API.apiFetch('/manager/team-members'),
      API.apiFetch('/manager/activity-logs'),
      API.apiFetch('/manager/stats'),
      API.apiFetch('/manager/my-ip'),
    ]);

    var members = responses[0] && responses[0].users ? responses[0].users : [];
    var logs = responses[1] && (responses[1].logs || responses[1].data) ? (responses[1].logs || responses[1].data) : [];
    var stats = responses[2] && responses[2].stats ? responses[2].stats : responses[2] || {};
    var ipData = responses[3] || {};

    UI.setHtml('#manager-team-metrics', [
      UI.metricCard('Team members', UI.safeNumber(stats.teamMembers || members.length), 'Current managed users', 'primary'),
      UI.metricCard('Total tasks', UI.safeNumber(stats.tasksAssigned || 0), 'Assignments created by this manager'),
      UI.metricCard('Completed tasks', UI.safeNumber(stats.tasksCompleted || 0), 'Tasks marked complete by users', 'accent'),
      UI.metricCard('Pending tasks', UI.safeNumber(stats.pendingTasks || 0), 'Tasks awaiting completion', 'warning'),
    ].join(''));

    UI.setHtml('#manager-team-members', renderTeamTable(members));
    UI.setHtml('#manager-ip-card', UI.renderDefinitionList([
      { label: 'IP address', value: ipData.ipAddress || 'Unavailable' },
      { label: 'Location', value: ipData.location || 'Unknown' },
      { label: 'Checked at', value: UI.formatDateTime(ipData.timestamp) },
    ]));
    UI.setHtml('#manager-team-activity', renderActivityTable(logs));
  }

  async function loadManagerFiles() {
    var responses = await Promise.all([
      API.apiFetch('/files/counts'),
      API.apiFetch('/files'),
      API.apiFetch('/manager/threat-analytics'),
    ]);

    var counts = responses[0] && responses[0].counts ? responses[0].counts : {};
    var files = responses[1] && responses[1].files ? responses[1].files : [];
    var threatAnalytics = responses[2] && responses[2].analytics ? responses[2].analytics : {};

    UI.setHtml('#manager-file-metrics', [
      UI.metricCard('My uploads', UI.safeNumber(counts.myFiles || 0), 'Files uploaded by this manager', 'primary'),
      UI.metricCard('Shared files', UI.safeNumber(counts.otherUsersFiles || 0), 'Files available through team rules', 'secondary'),
      UI.metricCard('Accessible files', UI.safeNumber(files.length), 'Total file records visible here', 'accent'),
      UI.metricCard('Blocked files', files.filter(function filterBlocked(file) { return file.isBlocked; }).length, 'Files currently unavailable', 'danger'),
    ].join(''));

    UI.setHtml('#manager-files-table', renderFileTable(files));
    UI.setHtml('#manager-threat-summary', renderThreatSummary(threatAnalytics));
    UI.setHtml('#manager-threat-history', renderThreatHistoryTable((threatAnalytics.recentThreats || []).slice(0, 8)));
  }

  function bindManagerThreatStream() {
    if (managerThreatStream || typeof EventSource === 'undefined') {
      return;
    }

    managerThreatStream = new EventSource(window.location.origin + '/api/manager/threat-stream');
    managerThreatStream.addEventListener('threat-log', function onThreatEvent() {
      loadManagerFiles().catch(function noop() {});
    });
    managerThreatStream.addEventListener('security-alert', function onAlertEvent() {
      loadManagerFiles().catch(function noop() {});
    });
    window.addEventListener('beforeunload', function closeStream() {
      if (managerThreatStream) {
        managerThreatStream.close();
        managerThreatStream = null;
      }
    }, { once: true });
  }

  function bindManagerFilesPage() {
    var form = UI.qs('#manager-file-form');
    var table = UI.qs('#manager-files-table');
    var uploader = form ? Uploads.attachFileDropzone(form) : null;

    if (form && form.dataset.bound !== 'true') {
      form.dataset.bound = 'true';
      form.addEventListener('submit', async function submitFile(event) {
        event.preventDefault();
        var button = form.querySelector('button[type="submit"]');
        var selectedFiles = uploader ? uploader.getFiles() : [];

        if (!selectedFiles.length) {
          UI.showToast('Choose at least one file before uploading.', 'warning');
          return;
        }

        var formData = new FormData();
        Uploads.appendFiles(formData, selectedFiles);
        formData.append('description', form.description.value.trim());
        formData.append('folder', form.folder.value);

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
          form.reset();
          if (uploader) {
            uploader.clear();
          }
          UI.showToast('File uploaded successfully.', 'success');
          await loadManagerFiles();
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

    if (table && table.dataset.bound !== 'true') {
      table.dataset.bound = 'true';
      table.addEventListener('click', async function handleFileAction(event) {
        var button = event.target.closest('[data-action]');
        if (!button) {
          return;
        }

        var id = button.dataset.id;
        if (button.dataset.action === 'preview-file') {
          window.open('/api/files/' + encodeURIComponent(id) + '/preview', '_blank', 'noopener');
          return;
        }

        if (button.dataset.action === 'download-file') {
          window.location.href = '/api/files/' + encodeURIComponent(id) + '/download';
          return;
        }

        if (button.dataset.action === 'replace-file') {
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
                await loadManagerFiles();
              } catch (error) {
                UI.showToast(error.message || 'Unable to replace file.', 'danger');
              }
            },
          });
          return;
        }

        if (button.dataset.action === 'delete-file') {
          try {
            await API.apiFetch('/files/' + id, {
              method: 'DELETE',
            });
            UI.showToast('File deleted.', 'success');
            await loadManagerFiles();
          } catch (error) {
            UI.showToast(error.message || 'Unable to delete file.', 'danger');
          }
        }
      });
    }
  }

  async function initManagerPage() {
    var body = document.body;
    if (!body || body.dataset.role !== 'manager') {
      return;
    }

    var page = body.dataset.page || 'dashboard';
    var title = body.dataset.title || 'Manager';
    var user = await Auth.requireAuth(['manager']);
    if (!user) {
      return;
    }

    UI.renderProtectedShell({
      role: 'manager',
      page: page,
      title: title,
      user: user,
      content: managerPageTemplate(page),
      subtitle: 'Task delivery, team visibility, and file access for the manager role.',
    });
    Uploads.bindProfileImageUploader();
    Auth.bindLogoutButtons(document);

    try {
      if (page === 'dashboard') {
        await loadManagerDashboard();
        bindManagerDashboardRefreshOnFocus();
      }

      if (page === 'tasks') {
        bindManagerTaskForm();
        await loadManagerTasks();
      }

      if (page === 'team') {
        await loadManagerTeam();
      }

      if (page === 'files') {
        bindManagerFilesPage();
        await loadManagerFiles();
        bindManagerThreatStream();
      }
    } catch (error) {
      UI.showToast(error.message || 'Unable to load the manager page.', 'danger');
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initManagerPage);
  }
}());
