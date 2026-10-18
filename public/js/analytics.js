(function initializeSystemAnalyticsPage() {
  var API = window.ObsidianAPI;
  var UI = window.ObsidianUI;
  var charts = {};
  var dashboardTimer = null;
  var performanceTimer = null;
  var visibilityBound = false;

  var CHART_COLORS = {
    admin: '#72e9ff',
    manager: '#53a9ff',
    user: '#7b6dff',
    guest: '#ff72ce',
    completed: '#39e8b8',
    in_progress: '#53a9ff',
    pending: '#ffc96c',
    overdue: '#ff6f87',
    success: '#39e8b8',
    failed: '#ff6f87',
    alerts: '#ff72ce',
  };

  function emptyStack(count) {
    return new Array(count).fill('<div class="analytics-skeleton"></div>').join('');
  }

  function setLiveStatus(message) {
    var node = UI.qs('#system-analytics-live-status');
    if (node) {
      node.textContent = message;
    }
  }

  function chartTextColor() {
    return '#d7e7fb';
  }

  function gridColor() {
    return 'rgba(148, 163, 184, 0.1)';
  }

  function configureChartDefaults() {
    if (!window.Chart) {
      return;
    }

    window.Chart.defaults.color = chartTextColor();
    window.Chart.defaults.borderColor = gridColor();
    window.Chart.defaults.font.family = '"Trebuchet MS", "Segoe UI Variable", "Segoe UI", sans-serif';
    window.Chart.defaults.plugins.legend.labels.usePointStyle = true;
    window.Chart.defaults.animation.duration = 720;
  }

  function createOrUpdateChart(key, canvasId, config) {
    var canvas = document.getElementById(canvasId);
    if (!canvas || !window.Chart) {
      return;
    }

    if (charts[key]) {
      charts[key].destroy();
    }

    charts[key] = new window.Chart(canvas.getContext('2d'), config);
  }

  function formatDelta(value) {
    var numeric = Number(value || 0);
    if (!numeric) {
      return '0%';
    }

    return (numeric > 0 ? '+' : '') + numeric.toFixed(1) + '%';
  }

  function performanceIcon(kind) {
    if (kind === 'cpu') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="10" height="10" rx="2"></rect><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.5 5.5l2.5 2.5M16 16l2.5 2.5M18.5 5.5L16 8M8 16l-2.5 2.5"></path></svg>';
    }

    if (kind === 'memory') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="7" width="16" height="10" rx="2"></rect><path d="M8 7V5M12 7V5M16 7V5M8 19v-2M12 19v-2M16 19v-2M8 12h.01M12 12h4"></path></svg>';
    }

    if (kind === 'disk') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"></path><path d="M4 9h16M9 15h6"></path></svg>';
    }

    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 18h14"></path><path d="M7 14l3-3 3 2 4-5"></path><path d="M17 8h.01"></path></svg>';
  }

  function deviceIcon(kind) {
    if (kind === 'mobile') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="3" width="8" height="18" rx="2"></rect><path d="M11 18h2"></path></svg>';
    }

    if (kind === 'tablet') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="18" rx="2"></rect><path d="M11.5 17h1"></path></svg>';
    }

    if (kind === 'desktop') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"></rect><path d="M8 20h8M12 16v4"></path></svg>';
    }

    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M3 12h18"></path><circle cx="12" cy="12" r="9"></circle></svg>';
  }

  function renderLayout() {
    UI.setHtml('#system-analytics-root', [
      '<div class="system-analytics-shell">',
      '<section class="system-analytics-hero">',
      '<div class="system-analytics-hero__header">',
      '<div class="system-analytics-hero__copy">',
      '<span class="eyebrow">System Analytics</span>',
      '<h3>Live operational intelligence for identity, access, storage, and threat posture</h3>',
      '<p>The analytics console aggregates real ObsidianAuth data from authentication, task delivery, trusted devices, secure uploads, and subscription-backed storage so admins can monitor the platform in real time.</p>',
      '</div>',
      '<div class="system-analytics-hero__status"><span id="system-analytics-live-status">Initializing live analytics...</span></div>',
      '</div>',
      '<div class="system-analytics-stat-chips" id="system-analytics-hero-stats">',
      '<div class="analytics-chip analytics-skeleton"></div>',
      '<div class="analytics-chip analytics-skeleton"></div>',
      '<div class="analytics-chip analytics-skeleton"></div>',
      '<div class="analytics-chip analytics-skeleton"></div>',
      '</div>',
      '</section>',
      '<section class="system-analytics-grid system-analytics-grid--feature">',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>User role distribution</h4><p>Admin, manager, user, and guest composition across the platform.</p></div><span class="analytics-panel__meta" id="analytics-total-users-chip">Loading...</span></div>',
      '<canvas class="analytics-chart-canvas" id="analytics-user-distribution-chart"></canvas>',
      '<div class="analytics-legend" id="analytics-user-distribution-legend">' + emptyStack(4) + '</div>',
      '</article>',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>Login activity</h4><p>Successful sign-ins recorded over the last seven days.</p></div><span class="analytics-panel__meta">7 day trend</span></div>',
      '<canvas class="analytics-chart-canvas" id="analytics-login-activity-chart"></canvas>',
      '<div class="analytics-panel__footer" id="analytics-login-activity-footer"></div>',
      '</article>',
      '</section>',
      '<section class="system-analytics-grid system-analytics-grid--feature">',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>System activity overview</h4><p>Live health rings for security posture, database response, server stability, and storage usage.</p></div><span class="analytics-panel__meta">Health telemetry</span></div>',
      '<div class="analytics-ring-grid" id="analytics-system-overview-grid">' + emptyStack(4) + '</div>',
      '</article>',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>Task status distribution</h4><p>Completed, in progress, pending, and overdue work across the system.</p></div><span class="analytics-panel__meta" id="analytics-total-tasks-chip">Loading...</span></div>',
      '<canvas class="analytics-chart-canvas" id="analytics-task-status-chart"></canvas>',
      '<div class="analytics-legend" id="analytics-task-status-legend">' + emptyStack(4) + '</div>',
      '</article>',
      '</section>',
      '<section class="system-analytics-grid system-analytics-grid--triple">',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>File uploads</h4><p>Monthly upload volume for the last six months.</p></div><span class="analytics-panel__meta">6 month trend</span></div>',
      '<canvas class="analytics-chart-canvas" id="analytics-file-uploads-chart"></canvas>',
      '<div class="analytics-panel__footer" id="analytics-file-uploads-footer"></div>',
      '</article>',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>Login attempts</h4><p>Successful versus unsuccessful authentication attempts.</p></div><span class="analytics-panel__meta">All time</span></div>',
      '<canvas class="analytics-chart-canvas" id="analytics-login-attempts-chart"></canvas>',
      '<div class="analytics-panel__footer" id="analytics-login-attempts-footer"></div>',
      '</article>',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>User growth</h4><p>Monthly account registrations across admins, managers, and users.</p></div><span class="analytics-panel__meta">6 month trend</span></div>',
      '<canvas class="analytics-chart-canvas" id="analytics-user-growth-chart"></canvas>',
      '<div class="analytics-panel__footer" id="analytics-user-growth-footer"></div>',
      '</article>',
      '</section>',
      '<section class="system-analytics-grid system-analytics-grid--feature">',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>Login activity by device</h4><p>Device distribution from trusted devices with a login fallback when needed.</p></div><span class="analytics-panel__meta" id="analytics-device-source-chip">Loading...</span></div>',
      '<div class="analytics-device-list" id="analytics-device-activity-list">' + emptyStack(4) + '</div>',
      '</article>',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>Security alerts</h4><p>Failed logins, suspicious activity, OTP events, and unauthorized access attempts over the last seven days.</p></div><span class="analytics-panel__meta">7 day trend</span></div>',
      '<canvas class="analytics-chart-canvas" id="analytics-security-alerts-chart"></canvas>',
      '<div class="analytics-panel__footer" id="analytics-security-alerts-footer"></div>',
      '</article>',
      '</section>',
      '<section class="system-analytics-grid system-analytics-grid--single">',
      '<article class="analytics-panel">',
      '<div class="analytics-panel__header"><div><h4>System performance</h4><p>Real-time operating metrics derived from live system telemetry.</p></div><span class="analytics-panel__meta">Auto refresh</span></div>',
      '<div class="analytics-performance-grid" id="analytics-performance-grid">' + emptyStack(4) + '</div>',
      '</article>',
      '</section>',
      '</div>',
    ].join(''));
  }

  function renderHeroStats(analytics) {
    var growth = analytics && analytics.userGrowth ? analytics.userGrowth : {};
    var uploads = analytics && analytics.fileUploads ? analytics.fileUploads : {};
    var loginActivity = analytics && analytics.loginActivity ? analytics.loginActivity : {};
    var securityAlerts = analytics && analytics.securityAlerts ? analytics.securityAlerts : {};
    var userDistribution = analytics && analytics.userDistribution ? analytics.userDistribution : {};

    UI.setHtml('#system-analytics-hero-stats', [
      [
        '<article class="analytics-chip">',
        '<span class="analytics-chip__label">Total accounts</span>',
        '<strong class="analytics-chip__value">' + UI.escapeHtml(String(UI.safeNumber(userDistribution.totalUsers || 0))) + '</strong>',
        '<span class="analytics-chip__helper">' + UI.escapeHtml(formatDelta(growth.growthPercent || 0) + ' registration change this month') + '</span>',
        '</article>',
      ].join(''),
      [
        '<article class="analytics-chip">',
        '<span class="analytics-chip__label">Weekly logins</span>',
        '<strong class="analytics-chip__value">' + UI.escapeHtml(String(UI.safeNumber(loginActivity.totalLogins || 0))) + '</strong>',
        '<span class="analytics-chip__helper">' + UI.escapeHtml((loginActivity.peakDate || 'No peak yet') + ' peaked at ' + UI.safeNumber(loginActivity.peakLogins || 0)) + '</span>',
        '</article>',
      ].join(''),
      [
        '<article class="analytics-chip">',
        '<span class="analytics-chip__label">Stored files</span>',
        '<strong class="analytics-chip__value">' + UI.escapeHtml(String(UI.safeNumber(uploads.totalUploadedFiles || 0))) + '</strong>',
        '<span class="analytics-chip__helper">' + UI.escapeHtml(formatDelta(uploads.growthPercent || 0) + ' upload change versus last month') + '</span>',
        '</article>',
      ].join(''),
      [
        '<article class="analytics-chip">',
        '<span class="analytics-chip__label">7 day alerts</span>',
        '<strong class="analytics-chip__value">' + UI.escapeHtml(String(UI.safeNumber(securityAlerts.totalAlerts || 0))) + '</strong>',
        '<span class="analytics-chip__helper">' + UI.escapeHtml((securityAlerts.peakDate || 'No spikes yet') + ' carried the highest alert load') + '</span>',
        '</article>',
      ].join(''),
    ].join(''));
  }

  function renderLegend(rootSelector, items, colorResolver, countLabel) {
    var root = UI.qs(rootSelector);
    if (!root) {
      return;
    }

    if (!items || !items.length) {
      root.innerHTML = '<div class="analytics-empty"><h5>No data yet</h5><p>Live analytics will appear here after records are created.</p></div>';
      return;
    }

    root.innerHTML = items.map(function mapItem(item) {
      var color = colorResolver(item);
      var count = item.count || item.value || 0;
      return [
        '<div class="analytics-legend__item">',
        '<div class="analytics-legend__left">',
        '<span class="analytics-legend__swatch" style="color:' + UI.escapeHtml(color) + ';background:' + UI.escapeHtml(color) + '"></span>',
        '<div><div class="analytics-legend__title">' + UI.escapeHtml(item.label || item.key || 'Series') + '</div><div class="analytics-legend__value">' + UI.escapeHtml(String(count)) + ' ' + UI.escapeHtml(countLabel || 'records') + '</div></div>',
        '</div>',
        '<strong>' + UI.escapeHtml(String(Number(item.percentage || 0).toFixed(1))) + '%</strong>',
        '</div>',
      ].join('');
    }).join('');
  }

  function ringColor(item) {
    if (item.status === 'critical') {
      return '#ff6f87';
    }
    if (item.status === 'warning') {
      return '#ffc96c';
    }
    if (item.title === 'Database health') {
      return '#72e9ff';
    }
    if (item.title === 'Server status') {
      return '#7b6dff';
    }
    return '#39e8b8';
  }

  function renderSystemOverview(data) {
    var items = data && data.items ? data.items : [];
    var root = UI.qs('#analytics-system-overview-grid');
    if (!root) {
      return;
    }

    if (!items.length) {
      root.innerHTML = '<div class="analytics-empty"><h5>No health metrics available</h5><p>System status will appear here once live services respond.</p></div>';
      return;
    }

    root.innerHTML = items.map(function mapItem(item) {
      var color = ringColor(item);
      return [
        '<article class="analytics-ring-card">',
        '<div class="analytics-ring" style="--ring-color:' + UI.escapeHtml(color) + ';--progress-value:' + UI.escapeHtml(String(UI.safeNumber(item.score || 0))) + '%;">',
        '<div class="analytics-ring__inner"><strong>' + UI.escapeHtml(String(UI.safeNumber(item.score || 0))) + '%</strong><span>' + UI.escapeHtml(item.status || 'live') + '</span></div>',
        '</div>',
        '<div class="analytics-ring-card__copy">',
        '<h5>' + UI.escapeHtml(item.title || 'System metric') + '</h5>',
        '<p>' + UI.escapeHtml(item.helper || 'Live telemetry is available for this metric.') + '</p>',
        '<div class="analytics-ring-card__meta">' + UI.escapeHtml((item.uptimeHours ? 'Uptime ' + item.uptimeHours + 'h' : '') || (item.responseTimeMs != null ? 'Response ' + item.responseTimeMs + ' ms' : '') || (item.usagePercent != null ? 'Usage ' + item.usagePercent + '%' : '') || '') + '</div>',
        '</div>',
        '</article>',
      ].join('');
    }).join('');
  }

  function renderUserDistribution(data) {
    var roles = data && data.roles ? data.roles : [];
    UI.setText('#analytics-total-users-chip', UI.safeNumber(data && data.totalUsers ? data.totalUsers : 0) + ' total users');

    createOrUpdateChart('userDistribution', 'analytics-user-distribution-chart', {
      type: 'doughnut',
      data: {
        labels: roles.map(function mapRole(role) { return role.label; }),
        datasets: [{
          data: roles.map(function mapRole(role) { return UI.safeNumber(role.count || 0); }),
          backgroundColor: roles.map(function mapRole(role) { return CHART_COLORS[role.key] || '#72e9ff'; }),
          borderColor: 'rgba(255,255,255,0.06)',
          borderWidth: 1,
          hoverOffset: 10,
        }],
      },
      options: {
        cutout: '66%',
        plugins: {
          legend: { display: false },
        },
        responsive: true,
      },
    });

    renderLegend('#analytics-user-distribution-legend', roles, function resolveColor(role) {
      return CHART_COLORS[role.key] || '#72e9ff';
    }, 'accounts');
  }

  function renderLoginActivity(data) {
    var series = data && data.series ? data.series : [];

    createOrUpdateChart('loginActivity', 'analytics-login-activity-chart', {
      type: 'line',
      data: {
        labels: series.map(function mapPoint(point) { return point.label; }),
        datasets: [{
          label: 'Successful logins',
          data: series.map(function mapPoint(point) { return UI.safeNumber(point.count || 0); }),
          borderColor: '#72e9ff',
          backgroundColor: 'rgba(114, 233, 255, 0.16)',
          pointBackgroundColor: '#72e9ff',
          pointRadius: 4,
          fill: true,
          tension: 0.34,
        }],
      },
      options: {
        responsive: true,
        scales: {
          x: {
            grid: { color: gridColor() },
            ticks: { color: '#9db0c8' },
          },
          y: {
            beginAtZero: true,
            grid: { color: gridColor() },
            ticks: { color: '#9db0c8', precision: 0 },
          },
        },
      },
    });

    UI.setHtml('#analytics-login-activity-footer', [
      '<div><span class="analytics-range-note">Total logins</span><strong>' + UI.escapeHtml(String(UI.safeNumber(data && data.totalLogins ? data.totalLogins : 0))) + '</strong></div>',
      '<div><span class="analytics-range-note">Peak activity</span><strong>' + UI.escapeHtml((data && data.peakDate ? data.peakDate : 'No peak')) + ' · ' + UI.escapeHtml(String(UI.safeNumber(data && data.peakLogins ? data.peakLogins : 0))) + '</strong></div>',
      '<div><span class="analytics-range-note">Daily average</span><strong>' + UI.escapeHtml(String(Number(data && data.averageLoginsPerDay ? data.averageLoginsPerDay : 0).toFixed(1))) + '</strong></div>',
    ].join(''));
  }

  function renderTaskStatus(data) {
    var segments = data && data.segments ? data.segments : [];
    UI.setText('#analytics-total-tasks-chip', UI.safeNumber(data && data.totalTasks ? data.totalTasks : 0) + ' tasks tracked');

    createOrUpdateChart('taskStatus', 'analytics-task-status-chart', {
      type: 'doughnut',
      data: {
        labels: segments.map(function mapSegment(segment) { return segment.label; }),
        datasets: [{
          data: segments.map(function mapSegment(segment) { return UI.safeNumber(segment.count || 0); }),
          backgroundColor: segments.map(function mapSegment(segment) { return CHART_COLORS[segment.key] || '#72e9ff'; }),
          borderColor: 'rgba(255,255,255,0.06)',
          borderWidth: 1,
          hoverOffset: 10,
        }],
      },
      options: {
        cutout: '64%',
        plugins: {
          legend: { display: false },
        },
        responsive: true,
      },
    });

    renderLegend('#analytics-task-status-legend', segments, function resolveColor(segment) {
      return CHART_COLORS[segment.key] || '#72e9ff';
    }, 'tasks');
  }

  function renderFileUploads(data) {
    var series = data && data.series ? data.series : [];

    createOrUpdateChart('fileUploads', 'analytics-file-uploads-chart', {
      type: 'bar',
      data: {
        labels: series.map(function mapPoint(point) { return point.label; }),
        datasets: [{
          label: 'Uploaded files',
          data: series.map(function mapPoint(point) { return UI.safeNumber(point.count || 0); }),
          backgroundColor: 'rgba(83, 169, 255, 0.72)',
          borderColor: '#53a9ff',
          borderRadius: 14,
          borderSkipped: false,
        }],
      },
      options: {
        responsive: true,
        plugins: {
          legend: { display: false },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#9db0c8' },
          },
          y: {
            beginAtZero: true,
            grid: { color: gridColor() },
            ticks: { color: '#9db0c8', precision: 0 },
          },
        },
      },
    });

    UI.setHtml('#analytics-file-uploads-footer', [
      '<div><span class="analytics-range-note">Total files</span><strong>' + UI.escapeHtml(String(UI.safeNumber(data && data.totalUploadedFiles ? data.totalUploadedFiles : 0))) + '</strong></div>',
      '<div><span class="analytics-range-note">Uploads in range</span><strong>' + UI.escapeHtml(String(UI.safeNumber(data && data.uploadsInRange ? data.uploadsInRange : 0))) + '</strong></div>',
      '<div><span class="analytics-range-note">Monthly change</span><strong>' + UI.escapeHtml(formatDelta(data && data.growthPercent ? data.growthPercent : 0)) + '</strong></div>',
    ].join(''));
  }

  function renderLoginAttempts(data) {
    createOrUpdateChart('loginAttempts', 'analytics-login-attempts-chart', {
      type: 'pie',
      data: {
        labels: ['Successful', 'Failed'],
        datasets: [{
          data: [
            UI.safeNumber(data && data.successfulLogins ? data.successfulLogins : 0),
            UI.safeNumber(data && data.failedLogins ? data.failedLogins : 0),
          ],
          backgroundColor: ['#39e8b8', '#ff6f87'],
          borderColor: 'rgba(255,255,255,0.06)',
          borderWidth: 1,
        }],
      },
      options: {
        responsive: true,
      },
    });

    UI.setHtml('#analytics-login-attempts-footer', [
      '<div><span class="analytics-range-note">Total attempts</span><strong>' + UI.escapeHtml(String(UI.safeNumber(data && data.totalAttempts ? data.totalAttempts : 0))) + '</strong></div>',
      '<div><span class="analytics-range-note">Success rate</span><strong>' + UI.escapeHtml(String(Number(data && data.successRate ? data.successRate : 0).toFixed(1))) + '%</strong></div>',
      '<div><span class="analytics-range-note">Blocked / OTP</span><strong>' + UI.escapeHtml(String(UI.safeNumber(data && data.blockedCount ? data.blockedCount : 0) + UI.safeNumber(data && data.otpChallenges ? data.otpChallenges : 0))) + '</strong></div>',
    ].join(''));
  }

  function renderUserGrowth(data) {
    var series = data && data.series ? data.series : [];

    createOrUpdateChart('userGrowth', 'analytics-user-growth-chart', {
      type: 'line',
      data: {
        labels: series.map(function mapPoint(point) { return point.label; }),
        datasets: [{
          label: 'New registrations',
          data: series.map(function mapPoint(point) { return UI.safeNumber(point.count || 0); }),
          borderColor: '#7b6dff',
          backgroundColor: 'rgba(123, 109, 255, 0.16)',
          pointBackgroundColor: '#7b6dff',
          pointRadius: 4,
          fill: true,
          tension: 0.32,
        }],
      },
      options: {
        responsive: true,
        scales: {
          x: {
            grid: { color: gridColor() },
            ticks: { color: '#9db0c8' },
          },
          y: {
            beginAtZero: true,
            grid: { color: gridColor() },
            ticks: { color: '#9db0c8', precision: 0 },
          },
        },
      },
    });

    UI.setHtml('#analytics-user-growth-footer', [
      '<div><span class="analytics-range-note">Total accounts</span><strong>' + UI.escapeHtml(String(UI.safeNumber(data && data.totalUsers ? data.totalUsers : 0))) + '</strong></div>',
      '<div><span class="analytics-range-note">Monthly change</span><strong>' + UI.escapeHtml(formatDelta(data && data.growthPercent ? data.growthPercent : 0)) + '</strong></div>',
      '<div><span class="analytics-range-note">Latest month</span><strong>' + UI.escapeHtml(series.length ? series[series.length - 1].label : 'No data') + '</strong></div>',
    ].join(''));
  }

  function renderDeviceActivity(data) {
    var items = data && data.devices ? data.devices : [];
    var root = UI.qs('#analytics-device-activity-list');
    if (!root) {
      return;
    }

    UI.setText('#analytics-device-source-chip', data && data.source === 'login-activity-fallback' ? 'Login fallback' : 'Trusted devices');

    if (!items.length) {
      root.innerHTML = '<div class="analytics-empty"><h5>No device activity yet</h5><p>Trusted devices or recent login activity will populate this panel.</p></div>';
      return;
    }

    root.innerHTML = items.map(function mapItem(item) {
      return [
        '<div class="analytics-device-row">',
        '<div class="analytics-device-row__label">',
        '<span class="analytics-device-row__icon">' + deviceIcon(item.key) + '</span>',
        '<div><strong>' + UI.escapeHtml(item.label || item.key) + '</strong><span>' + UI.escapeHtml(String(UI.safeNumber(item.count || 0))) + ' devices</span></div>',
        '</div>',
        '<div class="analytics-device-row__meter"><span style="width:' + UI.escapeHtml(String(Number(item.percentage || 0).toFixed(1))) + '%"></span></div>',
        '<div class="analytics-device-row__value">' + UI.escapeHtml(String(Number(item.percentage || 0).toFixed(1))) + '%</div>',
        '</div>',
      ].join('');
    }).join('');
  }

  function renderSecurityAlerts(data) {
    var series = data && data.series ? data.series : [];

    createOrUpdateChart('securityAlerts', 'analytics-security-alerts-chart', {
      type: 'line',
      data: {
        labels: series.map(function mapPoint(point) { return point.label; }),
        datasets: [
          {
            label: 'Failed logins',
            data: series.map(function mapPoint(point) { return UI.safeNumber(point.failedLogins || 0); }),
            borderColor: '#ff6f87',
            backgroundColor: 'rgba(255, 111, 135, 0.12)',
            tension: 0.3,
          },
          {
            label: 'Suspicious activity',
            data: series.map(function mapPoint(point) { return UI.safeNumber(point.suspiciousActivity || 0); }),
            borderColor: '#ff72ce',
            backgroundColor: 'rgba(255, 114, 206, 0.12)',
            tension: 0.3,
          },
          {
            label: 'OTP failures',
            data: series.map(function mapPoint(point) { return UI.safeNumber(point.otpFailures || 0); }),
            borderColor: '#ffc96c',
            backgroundColor: 'rgba(255, 201, 108, 0.12)',
            tension: 0.3,
          },
          {
            label: 'Unauthorized access',
            data: series.map(function mapPoint(point) { return UI.safeNumber(point.unauthorizedAccess || 0); }),
            borderColor: '#53a9ff',
            backgroundColor: 'rgba(83, 169, 255, 0.12)',
            tension: 0.3,
          },
        ],
      },
      options: {
        responsive: true,
        scales: {
          x: {
            grid: { color: gridColor() },
            ticks: { color: '#9db0c8' },
          },
          y: {
            beginAtZero: true,
            grid: { color: gridColor() },
            ticks: { color: '#9db0c8', precision: 0 },
          },
        },
      },
    });

    UI.setHtml('#analytics-security-alerts-footer', [
      '<div><span class="analytics-range-note">Total alerts</span><strong>' + UI.escapeHtml(String(UI.safeNumber(data && data.totalAlerts ? data.totalAlerts : 0))) + '</strong></div>',
      '<div><span class="analytics-range-note">Peak day</span><strong>' + UI.escapeHtml((data && data.peakDate ? data.peakDate : 'No spikes')) + '</strong></div>',
      '<div><span class="analytics-range-note">Peak volume</span><strong>' + UI.escapeHtml(String(UI.safeNumber(data && data.peakAlerts ? data.peakAlerts : 0))) + '</strong></div>',
    ].join(''));
  }

  function renderPerformance(data) {
    var root = UI.qs('#analytics-performance-grid');
    if (!root) {
      return;
    }

    var items = [
      { key: 'cpu', data: data && data.cpuUsage ? data.cpuUsage : {} },
      { key: 'memory', data: data && data.memoryUsage ? data.memoryUsage : {} },
      { key: 'disk', data: data && data.diskUsage ? data.diskUsage : {} },
      { key: 'network', data: data && data.networkActivity ? data.networkActivity : {} },
    ];

    root.innerHTML = items.map(function mapItem(item) {
      var percent = UI.safeNumber(item.data.percent || 0);
      return [
        '<article class="analytics-performance-card">',
        '<div class="analytics-performance-card__header">',
        '<div class="analytics-device-row__label">',
        '<span class="analytics-performance-card__icon">' + performanceIcon(item.key) + '</span>',
        '<div class="analytics-performance-card__copy"><strong>' + UI.escapeHtml(item.data.label || 'Metric') + '</strong><span>' + UI.escapeHtml(item.key === 'network' ? 'Live traffic score' : 'Operational load') + '</span></div>',
        '</div>',
        '<div class="analytics-performance-card__value">' + UI.escapeHtml(String(percent)) + '%</div>',
        '</div>',
        '<div class="analytics-performance-card__body">',
        '<div class="analytics-performance-card__track"><span style="width:' + UI.escapeHtml(String(percent)) + '%"></span></div>',
        '<p class="analytics-performance-card__helper">' + UI.escapeHtml(item.data.helper || 'Live metric unavailable.') + '</p>',
        '</div>',
        '</article>',
      ].join('');
    }).join('');
  }

  function renderDashboard(analytics) {
    renderHeroStats(analytics);
    renderUserDistribution(analytics.userDistribution || {});
    renderLoginActivity(analytics.loginActivity || {});
    renderSystemOverview(analytics.systemOverview || {});
    renderTaskStatus(analytics.taskStatus || {});
    renderFileUploads(analytics.fileUploads || {});
    renderLoginAttempts(analytics.loginAttempts || {});
    renderUserGrowth(analytics.userGrowth || {});
    renderDeviceActivity(analytics.deviceActivity || {});
    renderSecurityAlerts(analytics.securityAlerts || {});
    renderPerformance(analytics.systemPerformance || {});
  }

  async function refreshDashboard(options) {
    var settings = options || {};
    var response = await API.apiFetch('/admin/analytics/dashboard', {
      redirectOnAuthFailure: settings.redirectOnAuthFailure !== false,
    });
    var analytics = response && response.analytics ? response.analytics : {};
    renderDashboard(analytics);
    setLiveStatus('Live analytics updated ' + UI.formatDateTime(analytics.generatedAt || new Date().toISOString()));
    return analytics;
  }

  async function refreshPerformance() {
    try {
      var response = await API.apiFetch('/admin/analytics/system-performance');
      renderPerformance(response && response.systemPerformance ? response.systemPerformance : {});
    } catch (error) {
      setLiveStatus('Live analytics active, performance refresh retrying...');
    }
  }

  function clearTimers() {
    window.clearInterval(dashboardTimer);
    window.clearInterval(performanceTimer);
    dashboardTimer = null;
    performanceTimer = null;
  }

  function bindVisibilityRefresh() {
    if (visibilityBound) {
      return;
    }

    visibilityBound = true;
    document.addEventListener('visibilitychange', function handleVisibilityChange() {
      if (document.visibilityState !== 'visible') {
        return;
      }

      refreshDashboard({ redirectOnAuthFailure: false }).catch(function noop() {});
      refreshPerformance().catch(function noop() {});
    });
  }

  async function mount() {
    renderLayout();
    configureChartDefaults();
    bindVisibilityRefresh();
    clearTimers();

    var analytics = await refreshDashboard({
      redirectOnAuthFailure: false,
    });

    renderPerformance(analytics.systemPerformance || {});
    dashboardTimer = window.setInterval(function pollDashboard() {
      refreshDashboard({ redirectOnAuthFailure: false }).catch(function noop() {});
    }, 45_000);
    performanceTimer = window.setInterval(function pollPerformance() {
      refreshPerformance().catch(function noop() {});
    }, 10_000);
  }

  window.ObsidianSystemAnalytics = {
    mount: mount,
  };
}());
