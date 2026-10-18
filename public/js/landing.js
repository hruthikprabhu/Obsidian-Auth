(function initializeLandingPage() {
  var API = window.ObsidianAPI;
  var UI = window.ObsidianUI;
  var billingCycle = 'monthly';

  function formatNumber(value) {
    return new Intl.NumberFormat('en-US').format(Number(value || 0));
  }

  function animateCounter(element, targetValue) {
    if (!element || element.dataset.animated === 'true') {
      return;
    }

    element.dataset.animated = 'true';
    var start = 0;
    var end = Number(targetValue || 0);
    var duration = 900;
    var startTime = null;

    function tick(timestamp) {
      if (!startTime) {
        startTime = timestamp;
      }

      var progress = Math.min((timestamp - startTime) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      var value = Math.round(start + (end - start) * eased);
      element.textContent = formatNumber(value);

      if (progress < 1) {
        window.requestAnimationFrame(tick);
      }
    }

    window.requestAnimationFrame(tick);
  }

  function revealOnScroll() {
    var elements = document.querySelectorAll('[data-reveal]');
    if (!elements.length) {
      return;
    }

    var observer = new IntersectionObserver(function handle(entries) {
      entries.forEach(function each(entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, {
      threshold: 0.18,
    });

    Array.prototype.forEach.call(elements, function each(element) {
      observer.observe(element);
    });
  }

  function renderThreatSignalChart(points) {
    var chart = document.getElementById('threat-signal-chart');
    if (!chart) {
      return;
    }

    var safePoints = Array.isArray(points) && points.length
      ? points
      : [
          { label: 'Mon', value: 0 },
          { label: 'Tue', value: 0 },
          { label: 'Wed', value: 0 },
          { label: 'Thu', value: 0 },
          { label: 'Fri', value: 0 },
          { label: 'Sat', value: 0 },
          { label: 'Sun', value: 0 },
        ];

    var maxValue = safePoints.reduce(function reduce(max, point) {
      return Math.max(max, Number(point.value || 0));
    }, 1);

    chart.innerHTML = safePoints.map(function mapPoint(point) {
      var value = Number(point.value || 0);
      var height = Math.max(10, Math.round((value / maxValue) * 100));

      return [
        '<div class="signal-bar">',
        '<span class="signal-bar__value">' + UI.escapeHtml(String(value)) + '</span>',
        '<div class="signal-bar__track"><div class="signal-bar__fill" style="height:' + height + '%"></div></div>',
        '<span class="signal-bar__label">' + UI.escapeHtml(point.label || '') + '</span>',
        '</div>',
      ].join('');
    }).join('');
  }

  function applyPlatformData(platformData) {
    var platform = platformData.platform || {};
    var status = platformData.status || {};

    Array.prototype.forEach.call(document.querySelectorAll('[data-counter]'), function each(element) {
      var key = element.getAttribute('data-counter');
      animateCounter(element, platform[key] || 0);
    });

    UI.setText('#site-status-label', 'System status: ' + (status.auth || 'Operational'));
    UI.setText('#system-health-pill', status.monitoring || 'Monitoring');
    UI.setText('#telemetry-threats', status.monitoring || 'Live');
    UI.setText('#telemetry-email', status.emailSecurity || 'Protected');
    UI.setText('#telemetry-database', status.database || 'Connected');
    UI.setText('#analytics-updated', platformData.updatedAt ? 'Updated ' + new Date(platformData.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Live');

    renderThreatSignalChart(platformData.analytics && platformData.analytics.threatSignals);
  }

  function renderPricingSection(catalog) {
    var pricingGrid = document.getElementById('landing-pricing-grid');
    var comparison = document.getElementById('landing-pricing-comparison');
    if (!pricingGrid || !comparison) {
      return;
    }

    var plans = []
      .concat(catalog && catalog.free ? catalog.free : [])
      .concat(catalog && catalog.addon ? catalog.addon : [])
      .concat(catalog && catalog.enterprise ? catalog.enterprise : []);

    pricingGrid.innerHTML = plans.map(function mapPlan(plan) {
      var isFree = plan.category === 'free';
      var price = isFree
        ? 'Included'
        : UI.formatCurrency(billingCycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice, plan.currency || 'INR');

      return [
        '<article class="pricing-card glass-card pricing-card--' + UI.escapeHtml(plan.category || 'free') + '">',
        '<span class="pricing-card__eyebrow">' + UI.escapeHtml(plan.category === 'addon' ? 'Pro storage' : plan.category) + '</span>',
        '<h3>' + UI.escapeHtml(plan.name || 'Plan') + '</h3>',
        '<p>' + UI.escapeHtml(plan.description || '') + '</p>',
        '<div class="pricing-card__price">' + UI.escapeHtml(price) + (isFree ? '' : '<span> / ' + UI.escapeHtml(billingCycle) + '</span>') + '</div>',
        '<div class="pricing-card__storage">' + UI.escapeHtml(UI.formatStorage(plan.storageGb || 0)) + '</div>',
        '<div class="pricing-card__speed">' + UI.escapeHtml(plan.uploadSpeedLabel || '') + '</div>',
        '<ul class="pricing-card__features">' + (plan.features || []).slice(0, 4).map(function mapFeature(feature) {
          return '<li>' + UI.escapeHtml(feature) + '</li>';
        }).join('') + '</ul>',
        '</article>',
      ].join('');
    }).join('');

    comparison.innerHTML = [
      '<div class="pricing-comparison__header">',
      '<h3>Storage comparison</h3>',
      '<p>Default role plans start with 5 GB for users, 10 GB for managers, and 15 GB for admins. Pro storage stacks on top of the default quota, while Enterprise upgrades the account to 200 GB with priority access.</p>',
      '</div>',
      '<div class="pricing-comparison__grid">',
      '<div><strong>Free User</strong><span>5 GB • 1 Gbps</span></div>',
      '<div><strong>Free Manager</strong><span>10 GB • 1.5 Gbps</span></div>',
      '<div><strong>Free Admin</strong><span>15 GB • 2 Gbps</span></div>',
      '<div><strong>Enterprise</strong><span>200 GB • High upload speed</span></div>',
      '</div>',
    ].join('');
  }

  async function loadPricingCatalog() {
    try {
      var result = await API.apiFetch('/subscriptions/catalog', {
        redirectOnAuthFailure: false,
      });
      renderPricingSection(result && result.catalog ? result.catalog : {});
    } catch (error) {
      renderPricingSection({});
    }
  }

  function bindPricingToggle() {
    var toggle = document.getElementById('landing-billing-toggle');
    if (!toggle || toggle.dataset.bound === 'true') {
      return;
    }

    toggle.dataset.bound = 'true';
    toggle.addEventListener('click', function handleToggleClick(event) {
      var button = event.target.closest('[data-billing-cycle]');
      if (!button) {
        return;
      }

      billingCycle = button.dataset.billingCycle === 'yearly' ? 'yearly' : 'monthly';
      Array.prototype.forEach.call(toggle.querySelectorAll('[data-billing-cycle]'), function each(item) {
        item.classList.toggle('is-active', item === button);
      });

      loadPricingCatalog();
    });
  }

  function initFooterYear() {
    Array.prototype.forEach.call(document.querySelectorAll('.js-current-year'), function each(node) {
      node.textContent = String(new Date().getFullYear());
    });
  }

  async function loadPlatformOverview() {
    try {
      var result = await API.apiFetch('/auth/platform-overview', {
        redirectOnAuthFailure: false,
      });
      applyPlatformData(result || {});
    } catch (error) {
      UI.showToast('Live platform metrics are temporarily unavailable.', 'warning');
      applyPlatformData({
        platform: {},
        status: {
          auth: 'Monitoring',
          monitoring: 'Monitoring',
          emailSecurity: 'Protected',
          database: 'Connected',
        },
        analytics: {},
      });
    }
  }

  function initLandingPage() {
    if (!document.body || document.body.dataset.page !== 'login') {
      return;
    }

    revealOnScroll();
    initFooterYear();
    loadPlatformOverview();
    bindPricingToggle();
    loadPricingCatalog();
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initLandingPage);
  }
}());
