(function initializeUserPages() {
  var API = window.ObsidianAPI;
  var UI = window.ObsidianUI;
  var Auth = window.ObsidianAuth;
  var Uploads = window.ObsidianUploads;
  var currentUserId = '';
  var userDashboardFocusBound = false;
  var userThreatStream = null;

  function goToPaymentPage(planCode, billingCycle) {
    var params = new URLSearchParams({
      planCode: planCode,
      billingCycle: billingCycle,
    });
    window.location.href = '/payment?' + params.toString();
  }

  function userPageTemplate(page) {
    if (page === 'dashboard') {
      return [
        '<section class="metrics-grid" id="user-dashboard-metrics"></section>',
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Subscription & storage</h3><p>Current quota, billing details, and upgrade controls.</p></div>',
        '<div id="user-subscription-panel"></div>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Trusted devices</h3><p>Devices trusted for direct password login.</p></div>',
        '<div id="user-trusted-devices"></div>',
        '</article>',
        '</section>',
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Assigned tasks</h3><p>Your most recent work items from your manager.</p></div>',
        '<div id="user-dashboard-tasks"></div>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Recent account activity</h3><p>Recent login activity for the signed-in user.</p></div>',
        '<div id="user-dashboard-activity"></div>',
        '</article>',
        '</section>',
        '<section class="panel-grid panel-grid--split">',
        '<article class="panel">',
        '<div class="panel__header"><h3>Last login details</h3><p>Most recent successful login and tracked IP.</p></div>',
        '<div id="user-last-login"></div>',
        '</article>',
        '<article class="panel">',
        '<div class="panel__header"><h3>Current IP</h3><p>Server-side IP tracking for this account.</p></div>',
        '<div id="user-ip-card"></div>',
        '</article>',
        '</section>',
      ].join('');
    }

    if (page === 'tasks') {
      return [
        '<section class="panel">',
        '<div class="panel__header"><h3>My tasks</h3><p>Mark tasks complete once the work is done.</p></div>',
        '<div id="user-tasks-table"></div>',
        '</section>',
      ].join('');
    }

    return [
      '<section class="panel-grid panel-grid--split">',
      '<article class="panel">',
      '<div class="panel__header"><h3>Upload file</h3><p>Upload a file to your own account space.</p></div>',
      '<form class="form-grid" id="user-file-form">',
      Uploads.renderFilePicker({
        label: 'Files',
        title: 'Drop files here or click to browse',
        helper: 'Upload one or many files with secure validation and inline previews.',
      }),
      '<label class="field"><span>S3 folder</span><select name="folder">' + Uploads.renderFolderOptions('documents') + '</select></label>',
      '<label class="field field--full"><span>Description</span><textarea name="description" rows="3" placeholder="Optional file note"></textarea></label>',
      '<div class="field field--full"><button class="btn" type="submit">Upload file</button></div>',
      '</form>',
      '</article>',
      '<article class="panel">',
      '<div class="panel__header"><h3>File counts</h3><p>Your uploads and shared files available through permissions.</p></div>',
      '<div class="metrics-grid" id="user-file-metrics"></div>',
      '</article>',
      '</section>',
      '<section class="panel">',
      '<div class="panel__header"><h3>Accessible files</h3><p>Files you can reach based on your role and sharing rules.</p></div>',
      '<div id="user-files-table"></div>',
      '</section>',
      '<section class="panel-grid panel-grid--split">',
      '<article class="panel">',
      '<div class="panel__header"><h3>Upload security history</h3><p>Every scanned upload attempt from this account, including blocked reasons.</p></div>',
      '<div id="user-threat-summary"></div>',
      '</article>',
      '<article class="panel">',
      '<div class="panel__header"><h3>Blocked file reasons</h3><p>Recent upload results from the secure scanning pipeline.</p></div>',
      '<div id="user-threat-history"></div>',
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
      '<strong>' + UI.escapeHtml(subscription.currentPlanName || 'Free User Plan') + '</strong>',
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
      '<form class="form-grid form-grid--compact subscription-upgrade-form" id="user-upgrade-form">',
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
        label: 'Status',
        render: function renderStatus(log) {
          return UI.badge(log.status || log.loginStatus || 'unknown');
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
          return UI.escapeHtml(log.deviceInfo || log.device || 'Unknown');
        },
      },
      {
        label: 'Time',
        render: function renderTime(log) {
          return UI.escapeHtml(UI.formatDateTime(log.loginAt || log.timestamp));
        },
      },
    ], logs, 'Activity will appear after login events are recorded.');
  }

  function renderTaskTable(tasks) {
    return UI.renderTable([
      {
        label: 'Task',
        render: function renderTask(task) {
          return '<strong>' + UI.escapeHtml(task.title || 'Untitled task') + '</strong><div class="cell-meta">' + UI.escapeHtml(task.description || 'No description') + '</div>';
        },
      },
      {
        label: 'Manager',
        render: function renderManager(task) {
          var manager = task.assignedBy || {};
          return UI.escapeHtml(manager.name || manager.email || 'Unknown');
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
      {
        label: 'Actions',
        render: function renderActions(task) {
          if ((task.status || 'pending') === 'completed') {
            return '<button class="btn btn--ghost btn--small" data-action="reopen-task" data-id="' + UI.escapeHtml(task._id) + '">Reopen</button>';
          }

          return '<button class="btn btn--secondary btn--small" data-action="complete-task" data-id="' + UI.escapeHtml(task._id) + '">Mark complete</button>';
        },
      },
    ], tasks, 'Your assigned tasks will appear here.');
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
          var actions = [
            '<div class="table-action-stack">',
          ];

          if (file.isPreviewable) {
            actions.push('<button class="btn btn--secondary btn--small" data-action="preview-file" data-id="' + UI.escapeHtml(file._id) + '">Preview</button>');
          }

          actions.push(
            '<button class="btn btn--ghost btn--small" data-action="download-file" data-id="' + UI.escapeHtml(file._id) + '">Download</button>',
          );

          if (String(file.uploadedById || '') === String(currentUserId || '')) {
            actions.push('<button class="btn btn--secondary btn--small" data-action="replace-file" data-id="' + UI.escapeHtml(file._id) + '">Replace</button>');
            actions.push('<button class="btn btn--danger btn--small" data-action="delete-file" data-id="' + UI.escapeHtml(file._id) + '">Delete</button>');
          }

          actions.push('</div>');
          return actions.join('');
        },
      },
    ], files, 'Upload a file or wait for shared files to appear.');
  }

  function renderThreatSummary(analytics) {
    var summary = analytics && analytics.summary ? analytics.summary : {};
    return [
      '<div class="metrics-grid metrics-grid--compact">',
      UI.metricCard('Safe uploads', UI.safeNumber(summary.safeUploads || 0), 'Uploads cleared for S3', 'success'),
      UI.metricCard('Blocked', UI.safeNumber(summary.totalThreatsBlocked || 0), 'Uploads blocked before storage', 'danger'),
      UI.metricCard('Malware', UI.safeNumber(summary.malwareDetections || 0), 'Malicious or duplicate payloads', 'warning'),
      UI.metricCard('Attempts', UI.safeNumber(summary.uploadAttempts || 0), 'All scanned upload attempts', 'primary'),
      '</div>',
    ].join('');
  }

  function renderThreatHistoryTable(threats) {
    return UI.renderTable([
      {
        label: 'File',
        render: function renderFile(threat) {
          return '<strong>' + UI.escapeHtml(threat.originalName || threat.fileName || 'Upload event') + '</strong><div class="cell-meta">' + UI.escapeHtml(threat.detectionReason || 'No reason recorded') + '</div>';
        },
      },
      {
        label: 'Status',
        render: function renderStatus(threat) {
          return UI.badge(threat.uploadBlocked ? 'blocked' : 'safe', threat.uploadBlocked ? 'danger' : 'success');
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
    ], threats, 'Upload scan history will appear here after you send files.');
  }

  async function loadUserDashboard() {
    var responses = await Promise.all([
      API.apiFetch('/user/profile'),
      API.apiFetch('/user/tasks'),
      API.apiFetch('/user/activity?limit=10'),
      API.apiFetch('/user/last-login'),
      API.apiFetch('/files/counts'),
      API.apiFetch('/user/my-ip'),
      API.apiFetch('/subscriptions/me'),
      API.apiFetch('/subscriptions/history'),
      API.apiFetch('/subscriptions/catalog', { redirectOnAuthFailure: false }),
      API.apiFetch('/auth/trusted-devices'),
    ]);

    var profile = responses[0] && responses[0].user ? responses[0].user : {};
    var tasks = responses[1] && responses[1].tasks ? responses[1].tasks : [];
    var activity = responses[2] && responses[2].activities ? responses[2].activities : [];
    var lastLogin = responses[3] || {};
    var counts = responses[4] && responses[4].counts ? responses[4].counts : {};
    var ipData = responses[5] || {};
    var subscription = responses[6] && responses[6].subscription ? responses[6].subscription : {};
    var history = responses[7] && responses[7].history ? responses[7].history : {};
    var catalog = responses[8] && responses[8].catalog ? responses[8].catalog : {};
    var trustedDevices = responses[9] && responses[9].devices ? responses[9].devices : [];
    var completedTasks = tasks.filter(function filterCompleted(task) {
      return task.status === 'completed';
    }).length;

    UI.setPlanBadge(subscription.enterpriseBadge || '');

    UI.setHtml('#user-dashboard-metrics', [
      UI.metricCard('Assigned tasks', UI.safeNumber(tasks.length), 'Tasks currently assigned to this user', 'primary'),
      UI.metricCard('Completed tasks', UI.safeNumber(completedTasks), 'Tasks marked complete', 'accent'),
      UI.metricCard('Pending tasks', UI.safeNumber(tasks.length - completedTasks), 'Tasks still in progress', 'warning'),
      UI.metricCard('My uploads', UI.safeNumber(counts.myFiles || 0), 'Files uploaded from this account'),
      UI.metricCard('Shared files', UI.safeNumber(counts.otherUsersFiles || 0), 'Files visible through sharing rules', 'secondary'),
      UI.metricCard('Role', profile.role || 'user', 'Role detected from the backend'),
    ].join(''));

    UI.setHtml('#user-dashboard-tasks', renderTaskTable(tasks.slice(0, 6)));
    UI.setHtml('#user-dashboard-activity', renderActivityTable(activity));
    UI.setHtml('#user-subscription-panel', renderSubscriptionPanel(subscription, history, catalog));
    UI.setHtml('#user-trusted-devices', renderTrustedDevicesTable(trustedDevices));
    UI.setHtml('#user-last-login', UI.renderDefinitionList([
      { label: 'Last login', value: UI.formatDateTime(lastLogin.lastLogin) },
      { label: 'IP address', value: lastLogin.ipAddress || 'Unavailable' },
      { label: 'Device', value: lastLogin.device || 'Unknown' },
    ]));
    UI.setHtml('#user-ip-card', UI.renderDefinitionList([
      { label: 'Current IP', value: ipData.ipAddress || 'Unavailable' },
      { label: 'Location', value: ipData.location || 'Unknown' },
      { label: 'Checked at', value: UI.formatDateTime(ipData.timestamp) },
    ]));
    bindDashboardSecurityActions();
  }

  function bindDashboardSecurityActions() {
    var trustedDevicesRoot = UI.qs('#user-trusted-devices');
    var upgradeForm = UI.qs('#user-upgrade-form');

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
          await loadUserDashboard();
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

  function bindDashboardRefreshOnFocus() {
    if (userDashboardFocusBound) {
      return;
    }

    userDashboardFocusBound = true;
    window.addEventListener('focus', function refreshDashboardOnFocus() {
      loadUserDashboard().catch(function noop() {});
    });
  }

  async function loadUserTasks() {
    var response = await API.apiFetch('/user/tasks');
    var tasks = response && response.tasks ? response.tasks : [];
    UI.setHtml('#user-tasks-table', renderTaskTable(tasks));
  }

  function bindUserTaskActions() {
    var root = UI.qs('#user-tasks-table');
    if (!root || root.dataset.bound === 'true') {
      return;
    }

    root.dataset.bound = 'true';
    root.addEventListener('click', async function handleTaskAction(event) {
      var button = event.target.closest('[data-action]');
      if (!button) {
        return;
      }

      var id = button.dataset.id;
      try {
        if (button.dataset.action === 'complete-task') {
          await API.apiFetch('/user/tasks/' + id + '/complete', {
            method: 'PATCH',
          });
          UI.showToast('Task marked complete.', 'success');
        }

        if (button.dataset.action === 'reopen-task') {
          await API.apiFetch('/user/tasks/' + id + '/reopen', {
            method: 'PATCH',
          });
          UI.showToast('Task reopened.', 'success');
        }

        await loadUserTasks();
      } catch (error) {
        UI.showToast(error.message || 'Unable to update task.', 'danger');
      }
    });
  }

  async function loadUserFiles() {
    var responses = await Promise.all([
      API.apiFetch('/files/counts'),
      API.apiFetch('/files'),
      API.apiFetch('/user/threat-analytics'),
    ]);

    var counts = responses[0] && responses[0].counts ? responses[0].counts : {};
    var files = responses[1] && responses[1].files ? responses[1].files : [];
    var threatAnalytics = responses[2] && responses[2].analytics ? responses[2].analytics : {};

    UI.setHtml('#user-file-metrics', [
      UI.metricCard('My uploads', UI.safeNumber(counts.myFiles || 0), 'Files uploaded by this user', 'primary'),
      UI.metricCard('Shared files', UI.safeNumber(counts.otherUsersFiles || 0), 'Files visible through sharing rules', 'secondary'),
      UI.metricCard('Accessible files', UI.safeNumber(files.length), 'All files currently visible here', 'accent'),
      UI.metricCard('Blocked files', files.filter(function filterBlocked(file) { return file.isBlocked; }).length, 'Files not available for download', 'danger'),
    ].join(''));

    UI.setHtml('#user-files-table', renderFileTable(files));
    UI.setHtml('#user-threat-summary', renderThreatSummary(threatAnalytics));
    UI.setHtml('#user-threat-history', renderThreatHistoryTable((threatAnalytics.recentThreats || []).slice(0, 8)));
  }

  function bindUserThreatStream() {
    if (userThreatStream || typeof EventSource === 'undefined') {
      return;
    }

    userThreatStream = new EventSource(window.location.origin + '/api/user/threat-stream');
    userThreatStream.addEventListener('threat-log', function onThreatEvent() {
      loadUserFiles().catch(function noop() {});
    });
    userThreatStream.addEventListener('security-alert', function onAlertEvent() {
      loadUserFiles().catch(function noop() {});
    });
    window.addEventListener('beforeunload', function closeStream() {
      if (userThreatStream) {
        userThreatStream.close();
        userThreatStream = null;
      }
    }, { once: true });
  }

  function bindUserFilesPage() {
    var form = UI.qs('#user-file-form');
    var table = UI.qs('#user-files-table');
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
          await loadUserFiles();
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
                await loadUserFiles();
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
            await loadUserFiles();
          } catch (error) {
            UI.showToast(error.message || 'Unable to delete file.', 'danger');
          }
        }
      });
    }
  }

  async function initUserPage() {
    var body = document.body;
    if (!body || body.dataset.role !== 'user') {
      return;
    }

    var page = body.dataset.page || 'dashboard';
    var title = body.dataset.title || 'User';
    var user = await Auth.requireAuth(['user']);
    if (!user) {
      return;
    }

    currentUserId = user._id || user.id || '';

    UI.renderProtectedShell({
      role: 'user',
      page: page,
      title: title,
      user: user,
      content: userPageTemplate(page),
      subtitle: 'A stable user experience for tasks, files, activity, and secure routing.',
    });
    Uploads.bindProfileImageUploader();
    Auth.bindLogoutButtons(document);

    try {
      if (page === 'dashboard') {
        await loadUserDashboard();
        bindDashboardRefreshOnFocus();
      }

      if (page === 'tasks') {
        bindUserTaskActions();
        await loadUserTasks();
      }

      if (page === 'files') {
        bindUserFilesPage();
        await loadUserFiles();
        bindUserThreatStream();
      }
    } catch (error) {
      UI.showToast(error.message || 'Unable to load the user page.', 'danger');
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initUserPage);
  }
}());
