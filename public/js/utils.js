(function initializeObsidianUI() {
  const ROLE_HOME = {
    admin: '/admin/dashboard.html',
    manager: '/manager/dashboard.html',
    user: '/user/dashboard.html',
  };

  const ROLE_NAV = {
    admin: [
      { key: 'dashboard', label: 'Dashboard', href: '/admin/dashboard.html' },
      { key: 'users', label: 'Users', href: '/admin/users.html' },
      { key: 'logs', label: 'Logs', href: '/admin/logs.html' },
      { key: 'files', label: 'Files', href: '/admin/files.html' },
      { key: 'security', label: 'Security', href: '/admin/security.html' },
      { key: 'analytics', label: 'System Analytics', href: '/admin/analytics.html' },
      { key: 'threat-analytics', label: 'Threat Analytics', href: '/admin/threat-analytics.html' },
    ],
    manager: [
      { key: 'dashboard', label: 'Dashboard', href: '/manager/dashboard.html' },
      { key: 'tasks', label: 'Tasks', href: '/manager/tasks.html' },
      { key: 'team', label: 'Team', href: '/manager/team.html' },
      { key: 'files', label: 'Files', href: '/manager/files.html' },
    ],
    user: [
      { key: 'dashboard', label: 'Dashboard', href: '/user/dashboard.html' },
      { key: 'tasks', label: 'Tasks', href: '/user/tasks.html' },
      { key: 'files', label: 'Files', href: '/user/files.html' },
    ],
  };

  function qs(selector, parent) {
    return (parent || document).querySelector(selector);
  }

  function qsa(selector, parent) {
    return Array.from((parent || document).querySelectorAll(selector));
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeNumber(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function safeText(value, fallback) {
    const normalized = String(value == null ? '' : value).trim();
    return normalized || (fallback || 'Not available');
  }

  function getInitials(value) {
    var words = safeText(value, 'User')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2);

    if (!words.length) {
      return 'U';
    }

    return words.map(function mapWord(word) {
      return word.charAt(0).toUpperCase();
    }).join('');
  }

  function formatDateTime(value, fallback) {
    if (!value) {
      return fallback || 'Not available';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return fallback || 'Not available';
    }

    return new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  }

  function formatDate(value, fallback) {
    if (!value) {
      return fallback || 'Not available';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return fallback || 'Not available';
    }

    return new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
    }).format(date);
  }

  function formatCurrency(value, currency) {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 0,
    }).format(safeNumber(value));
  }

  function formatStorage(gigabytes) {
    return safeNumber(gigabytes) + ' GB';
  }

  function formatFileSize(bytes) {
    const value = safeNumber(bytes);
    if (value < 1024) {
      return value + ' B';
    }
    if (value < 1024 * 1024) {
      return (value / 1024).toFixed(1) + ' KB';
    }
    if (value < 1024 * 1024 * 1024) {
      return (value / (1024 * 1024)).toFixed(1) + ' MB';
    }
    if (value < 1024 * 1024 * 1024 * 1024) {
      return (value / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    }
    return (value / (1024 * 1024 * 1024 * 1024)).toFixed(2) + ' TB';
  }

  function getToneForStatus(status) {
    const normalized = String(status || '').toLowerCase();
    if (normalized === 'completed' || normalized === 'success' || normalized === 'healthy' || normalized === 'active') {
      return 'success';
    }
    if (normalized === 'pending' || normalized === 'warning' || normalized === 'medium' || normalized === 'otp_required') {
      return 'warning';
    }
    if (normalized === 'failed' || normalized === 'blocked' || normalized === 'high' || normalized === 'inactive') {
      return 'danger';
    }
    return 'neutral';
  }

  function badge(label, tone) {
    const safeTone = tone || getToneForStatus(label);
    return '<span class="badge badge--' + escapeHtml(safeTone) + '">' + escapeHtml(label || 'Unknown') + '</span>';
  }

  function metricCard(label, value, helper, accent) {
    return [
      '<article class="metric-card' + (accent ? ' metric-card--' + escapeHtml(accent) : '') + '">',
      '<span class="metric-card__label">' + escapeHtml(label) + '</span>',
      '<strong class="metric-card__value">' + escapeHtml(value) + '</strong>',
      '<span class="metric-card__helper">' + escapeHtml(helper || 'Live project data') + '</span>',
      '</article>',
    ].join('');
  }

  function emptyState(title, message) {
    return [
      '<div class="empty-state">',
      '<h3>' + escapeHtml(title) + '</h3>',
      '<p>' + escapeHtml(message) + '</p>',
      '</div>',
    ].join('');
  }

  function renderTable(columns, rows, emptyMessage) {
    if (!rows || !rows.length) {
      return emptyState('Nothing to show yet', emptyMessage || 'Data will appear here once records are available.');
    }

    const head = columns
      .map(function mapColumn(column) {
        return '<th>' + escapeHtml(column.label) + '</th>';
      })
      .join('');

    const body = rows
      .map(function mapRow(row) {
        const cells = columns
          .map(function mapCell(column) {
            const rawValue = typeof column.render === 'function'
              ? column.render(row)
              : row[column.key];
            return '<td>' + String(rawValue == null ? '' : rawValue) + '</td>';
          })
          .join('');
        return '<tr>' + cells + '</tr>';
      })
      .join('');

    return [
      '<div class="table-wrap">',
      '<table class="data-table">',
      '<thead><tr>' + head + '</tr></thead>',
      '<tbody>' + body + '</tbody>',
      '</table>',
      '</div>',
    ].join('');
  }

  function renderDefinitionList(items) {
    return [
      '<dl class="meta-list">',
      items.map(function mapItem(item) {
        return [
          '<div class="meta-list__row">',
          '<dt>' + escapeHtml(item.label) + '</dt>',
          '<dd>' + escapeHtml(item.value) + '</dd>',
          '</div>',
        ].join('');
      }).join(''),
      '</dl>',
    ].join('');
  }

  function progressBar(percent, label, helper) {
    var safePercent = Math.max(0, Math.min(100, safeNumber(percent)));
    return [
      '<div class="storage-meter">',
      '<div class="storage-meter__header">',
      '<strong>' + escapeHtml(label || 'Usage') + '</strong>',
      '<span>' + escapeHtml(String(safePercent) + '%') + '</span>',
      '</div>',
      '<div class="storage-meter__track"><span class="storage-meter__fill" style="width:' + safePercent + '%"></span></div>',
      helper ? '<p class="storage-meter__helper">' + escapeHtml(helper) + '</p>' : '',
      '</div>',
    ].join('');
  }

  function setPlanBadge(text, tone) {
    var value = String(text || '').trim();
    var badgeTone = tone || (value.toLowerCase() === 'enterprise' ? 'accent' : 'neutral');

    qsa('[data-account-plan-badge], [data-page-plan-badge]').forEach(function each(node) {
      if (!value) {
        node.hidden = true;
        node.textContent = '';
        node.className = 'badge';
        return;
      }

      node.hidden = false;
      node.textContent = value;
      node.className = 'badge badge--' + badgeTone;
    });
  }

  function showToast(message, tone) {
    const stack = qs('#toast-stack') || document.body.appendChild(document.createElement('div'));
    if (!stack.id) {
      stack.id = 'toast-stack';
      stack.className = 'toast-stack';
    }

    const toast = document.createElement('div');
    toast.className = 'toast toast--' + (tone || 'info');
    toast.textContent = message;
    stack.appendChild(toast);

    window.setTimeout(function removeToast() {
      toast.classList.add('toast--leaving');
      window.setTimeout(function cleanup() {
        toast.remove();
      }, 220);
    }, 3200);
  }

  function setButtonBusy(button, busy, busyLabel) {
    if (!button) {
      return;
    }

    if (!button.dataset.defaultLabel) {
      button.dataset.defaultLabel = button.textContent;
    }

    button.disabled = Boolean(busy);
    button.textContent = busy ? (busyLabel || 'Please wait...') : button.dataset.defaultLabel;
  }

  function setHtml(selector, html, parent) {
    const element = typeof selector === 'string' ? qs(selector, parent) : selector;
    if (element) {
      element.innerHTML = html;
    }
  }

  function setText(selector, value, parent) {
    const element = typeof selector === 'string' ? qs(selector, parent) : selector;
    if (element) {
      element.textContent = value;
    }
  }

  function renderProtectedShell(config) {
    const role = config.role;
    const page = config.page;
    const user = config.user || {};
    const avatarImageUrl = safeText(user.profileImageUrl, '');
    const avatarInitials = getInitials(user.name || user.email || role);
    const items = ROLE_NAV[role] || [];
    const nav = items.map(function mapNav(item) {
      const isActive = item.key === page;
      return [
        '<a class="sidebar-link' + (isActive ? ' sidebar-link--active' : '') + '" href="' + escapeHtml(item.href) + '">',
        '<span>' + escapeHtml(item.label) + '</span>',
        '</a>',
      ].join('');
    }).join('');

    const app = qs('#app');
    if (!app) {
      return null;
    }

    app.innerHTML = [
      '<div class="app-shell">',
      '<aside class="app-sidebar">',
      '<div class="brand-block">',
      '<span class="brand-block__eyebrow">ObsidianAuth</span>',
      '<h1 class="brand-block__title">' + escapeHtml(role.charAt(0).toUpperCase() + role.slice(1)) + ' Console</h1>',
      '<p class="brand-block__copy">Enterprise identity controls, protected collaboration, and reliable operational visibility.</p>',
      '</div>',
      '<nav class="sidebar-nav">' + nav + '</nav>',
      '<div class="sidebar-footer">',
      '<div class="sidebar-profile">',
      '<div class="sidebar-avatar" data-profile-avatar data-initials="' + escapeHtml(avatarInitials) + '" data-image-url="' + escapeHtml(avatarImageUrl) + '">',
      avatarImageUrl
        ? '<img src="' + escapeHtml(avatarImageUrl) + '" alt="' + escapeHtml((user.name || user.email || role) + ' profile image') + '" />'
        : '<span>' + escapeHtml(avatarInitials) + '</span>',
      '</div>',
      '<div class="sidebar-profile__identity">',
      '<span class="sidebar-footer__label">Signed in as</span>',
      '<strong class="sidebar-footer__user">' + escapeHtml(user.name || user.email || 'Demo User') + '</strong>',
      '<div class="sidebar-footer__meta">',
      '<span class="sidebar-footer__role">' + escapeHtml(role.toUpperCase()) + '</span>',
      '<span class="badge badge--accent" data-account-plan-badge hidden></span>',
      '</div>',
      '</div>',
      '</div>',
      '<div class="sidebar-profile__actions">',
      '<label class="btn btn--ghost btn--small sidebar-profile__upload">',
      '<input class="sidebar-upload-input" type="file" accept=".jpg,.jpeg,.png,.webp" data-profile-image-input />',
      'Update photo',
      '</label>',
      '<button class="btn btn--ghost btn--small" type="button" data-profile-remove' + (avatarImageUrl ? '' : ' hidden') + '>Remove</button>',
      '</div>',
      '<div class="upload-progress upload-progress--compact" data-profile-progress hidden>',
      '<div class="upload-progress__track"><span class="upload-progress__bar" data-profile-progress-bar></span></div>',
      '<div class="upload-progress__meta"><span data-profile-progress-label>0%</span><span data-profile-progress-status>Uploading profile image</span></div>',
      '</div>',
      '</div>',
      '</aside>',
      '<div class="page-shell">',
      '<header class="page-header">',
      '<div>',
      '<p class="page-header__eyebrow">' + escapeHtml(role) + ' workspace</p>',
      '<div class="page-header__title-row"><h2 class="page-header__title">' + escapeHtml(config.title) + '</h2><span class="badge badge--accent" data-page-plan-badge hidden></span></div>',
      '<p class="page-header__subtitle">' + escapeHtml(config.subtitle || 'Live operational data with clean routing and stable role-based pages.') + '</p>',
      '</div>',
      '<div class="page-header__actions">',
      '<button class="btn btn--ghost" type="button" data-action="logout">Logout</button>',
      '</div>',
      '</header>',
      '<main class="page-content" id="page-content">' + (config.content || '') + '</main>',
      '</div>',
      '</div>',
    ].join('');

    return qs('#page-content');
  }

  function optionsMarkup(items, placeholder, selectedValue) {
    const initial = placeholder
      ? '<option value="">' + escapeHtml(placeholder) + '</option>'
      : '';

    return initial + (items || []).map(function mapOption(item) {
      const value = String(item.value == null ? '' : item.value);
      const isSelected = String(selectedValue || '') === value;
      return '<option value="' + escapeHtml(value) + '"' + (isSelected ? ' selected' : '') + '>' + escapeHtml(item.label) + '</option>';
    }).join('');
  }

  function populateSelect(selector, items, placeholder, selectedValue) {
    const select = typeof selector === 'string' ? qs(selector) : selector;
    if (!select) {
      return;
    }

    select.innerHTML = optionsMarkup(items, placeholder, selectedValue);
  }

  window.ObsidianUI = {
    ROLE_HOME: ROLE_HOME,
    badge: badge,
    emptyState: emptyState,
    escapeHtml: escapeHtml,
    formatCurrency: formatCurrency,
    formatDate: formatDate,
    formatDateTime: formatDateTime,
    formatFileSize: formatFileSize,
    formatStorage: formatStorage,
    metricCard: metricCard,
    optionsMarkup: optionsMarkup,
    populateSelect: populateSelect,
    progressBar: progressBar,
    qs: qs,
    qsa: qsa,
    renderDefinitionList: renderDefinitionList,
    renderProtectedShell: renderProtectedShell,
    renderTable: renderTable,
    safeNumber: safeNumber,
    safeText: safeText,
    getInitials: getInitials,
    setPlanBadge: setPlanBadge,
    setButtonBusy: setButtonBusy,
    setHtml: setHtml,
    setText: setText,
    showToast: showToast,
  };
}());
