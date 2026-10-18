(function initializeObsidianAuth() {
  var API = window.ObsidianAPI;
  var UI = window.ObsidianUI;
  var cachedUser = null;
  var currentUserPromise = null;
  var planCatalogPromise = null;

  function redirectToRoleHome(user) {
    var target = UI.ROLE_HOME[user && user.role] || '/index.html';
    window.location.href = target;
  }

  function cacheAuthenticatedUser(user) {
    cachedUser = user || null;
    return cachedUser;
  }

  async function getCurrentUser(options) {
    var settings = options || {};

    if (cachedUser && !settings.forceRefresh) {
      return cachedUser;
    }

    if (currentUserPromise && !settings.forceRefresh) {
      return currentUserPromise;
    }

    currentUserPromise = API.apiFetch('/auth/me', {
      redirectOnAuthFailure: false,
    }).then(function onSuccess(result) {
      cachedUser = result && result.user ? result.user : null;
      return cachedUser;
    }).catch(function onError() {
      cachedUser = null;
      return null;
    }).finally(function cleanup() {
      currentUserPromise = null;
    });

    return currentUserPromise;
  }

  async function requireAuth(allowedRoles) {
    var user = await getCurrentUser({ forceRefresh: true });

    if (!user) {
      window.location.href = '/index.html?reason=login';
      return null;
    }

    if (allowedRoles && allowedRoles.length && allowedRoles.indexOf(user.role) === -1) {
      redirectToRoleHome(user);
      return null;
    }

    return user;
  }

  async function logout() {
    try {
      await API.apiFetch('/auth/logout', {
        method: 'POST',
        redirectOnAuthFailure: false,
      });
    } catch (error) {
      // Continue logout flow even if the session already expired.
    }

    cachedUser = null;
    window.location.href = '/index.html?loggedOut=1';
  }

  function bindLogoutButtons(root) {
    UI.qsa('[data-action="logout"]', root || document).forEach(function bindButton(button) {
      if (button.dataset.logoutBound === 'true') {
        return;
      }

      button.dataset.logoutBound = 'true';
      button.addEventListener('click', function handleLogout() {
        logout();
      });
    });
  }

  function getQueryParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function handlePublicQueryMessages() {
    if (getQueryParam('registered') === '1') {
      UI.showToast('Registration complete. You can sign in now.', 'success');
    }

    if (getQueryParam('reset') === '1') {
      UI.showToast('Password updated successfully. Sign in with your new password.', 'success');
    }

    if (getQueryParam('loggedOut') === '1') {
      UI.showToast('You have been logged out securely.', 'info');
    }

    if (getQueryParam('reason') === 'session') {
      UI.showToast('Your session expired. Please sign in again.', 'warning');
    }

    if (getQueryParam('reason') === 'login') {
      UI.showToast('Please sign in to continue.', 'warning');
    }
  }

  function getOtpPanel() {
    return UI.qs('#otp-panel');
  }

  function resetOtpStep() {
    var loginForm = UI.qs('#login-form');
    var otpPanel = getOtpPanel();
    if (loginForm) {
      loginForm.hidden = false;
    }
    if (otpPanel) {
      otpPanel.hidden = true;
    }
  }

  function showOtpStep(result) {
    var loginForm = UI.qs('#login-form');
    var otpPanel = getOtpPanel();
    if (!otpPanel) {
      UI.showToast('OTP verification is required, but the verification panel is unavailable.', 'danger');
      return;
    }

    if (loginForm) {
      loginForm.hidden = true;
    }

    otpPanel.hidden = false;
    UI.setText('#otp-device-summary', [
      result && result.device ? result.device.browser : '',
      result && result.device ? result.device.os : '',
      result && result.device ? result.device.deviceName : '',
    ].filter(Boolean).join(' on ') || 'Unknown device');
    UI.setText('#otp-ip-address', result && result.device ? result.device.ipAddress : 'Unknown');
    UI.setText(
      '#otp-expiry-note',
      result && result.otpExpiresAt
        ? 'Code expires at ' + UI.formatDateTime(result.otpExpiresAt)
        : 'Code expires in 5 minutes.'
    );
  }

  async function finalizeAuthenticatedLogin(result) {
    var user = cacheAuthenticatedUser(result && result.user ? result.user : null);
    var shouldAskToRemember = result && result.requiresRememberDevicePrompt === true;

    if (shouldAskToRemember && window.confirm('Remember this device for 30 days?')) {
      try {
        await API.apiFetch('/auth/trusted-devices/remember-current', {
          method: 'POST',
          redirectOnAuthFailure: false,
          includeClientContext: true,
        });
      } catch (error) {
        UI.showToast(error.message || 'Device trust could not be saved, but your login is active.', 'warning');
      }
    }

    if (!user) {
      user = await getCurrentUser({ forceRefresh: true });
    }

    UI.showToast(result && result.trustedDevice ? 'Login successful.' : 'Device verified. Login successful.', 'success');
    redirectToRoleHome(user);
  }

  async function getPlanCatalog() {
    if (planCatalogPromise) {
      return planCatalogPromise;
    }

    planCatalogPromise = API.apiFetch('/subscriptions/catalog', {
      redirectOnAuthFailure: false,
    }).then(function onCatalog(result) {
      return result && result.catalog ? result.catalog : { free: [], addon: [], enterprise: [] };
    }).catch(function onError() {
      return { free: [], addon: [], enterprise: [] };
    });

    return planCatalogPromise;
  }

  function renderRegisterPlans(catalog) {
    var container = UI.qs('#register-plan-grid');
    var summary = UI.qs('#register-plan-summary');
    var billingCycleInput = UI.qs('[name="billingCycle"]', UI.qs('#register-form'));
    var planCodeInput = UI.qs('[name="planCode"]', UI.qs('#register-form'));
    var toggle = UI.qs('#register-billing-toggle');

    if (!container || !planCodeInput || !billingCycleInput) {
      return;
    }

    var activeCycle = billingCycleInput.value === 'yearly' ? 'yearly' : 'monthly';
    var cards = [];
    var freePlan = catalog.free && catalog.free.length ? catalog.free[0] : null;
    var addOns = catalog.addon || [];
    var enterprisePlan = catalog.enterprise && catalog.enterprise.length ? catalog.enterprise[0] : null;

    if (!planCodeInput.value) {
      planCodeInput.value = freePlan ? freePlan.code : 'free-user';
    }

    function pushCard(plan, groupLabel) {
      if (!plan) {
        return;
      }

      var isFree = plan.category === 'free';
      var price = isFree ? 'Included' : UI.formatCurrency(activeCycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice, plan.currency || 'INR');
      var selected = planCodeInput.value === plan.code;

      cards.push([
        '<button class="plan-card' + (selected ? ' plan-card--selected' : '') + '" type="button" data-plan-select="' + UI.escapeHtml(plan.code) + '" data-plan-category="' + UI.escapeHtml(plan.category) + '">',
        '<span class="plan-card__eyebrow">' + UI.escapeHtml(groupLabel) + '</span>',
        '<h3>' + UI.escapeHtml(plan.name) + '</h3>',
        '<p>' + UI.escapeHtml(plan.description || '') + '</p>',
        '<div class="plan-card__price">' + UI.escapeHtml(price) + (isFree ? '' : '<span> / ' + UI.escapeHtml(activeCycle) + '</span>') + '</div>',
        '<div class="plan-card__storage">' + UI.escapeHtml(UI.formatStorage(plan.storageGb)) + ' storage</div>',
        '<div class="plan-card__speed">' + UI.escapeHtml(plan.uploadSpeedLabel || '') + '</div>',
        '</button>',
      ].join(''));
    }

    pushCard(freePlan, 'Free');
    addOns.forEach(function eachPlan(plan) {
      pushCard(plan, 'Pro Storage');
    });
    pushCard(enterprisePlan, 'Enterprise');

    container.innerHTML = cards.join('');

    if (summary) {
      var selectedPlan = []
        .concat(catalog.free || [], catalog.addon || [], catalog.enterprise || [])
        .find(function findPlan(plan) {
          return plan.code === planCodeInput.value;
        }) || freePlan;

      if (selectedPlan) {
        summary.textContent = selectedPlan.category === 'free'
          ? selectedPlan.name + ' includes ' + UI.formatStorage(selectedPlan.storageGb) + ' of storage at no cost.'
          : selectedPlan.name + ' will be activated with ' + activeCycle + ' billing at ' + UI.formatCurrency(activeCycle === 'yearly' ? selectedPlan.yearlyPrice : selectedPlan.monthlyPrice, selectedPlan.currency || 'INR') + '.';
      }
    }

    if (toggle) {
      UI.qsa('[data-billing-cycle]', toggle).forEach(function eachButton(item) {
        item.classList.toggle('is-active', item.dataset.billingCycle === activeCycle);
      });
    }

    if (toggle && toggle.dataset.bound !== 'true') {
      toggle.dataset.bound = 'true';
      toggle.addEventListener('click', function handleCycleClick(event) {
        var button = event.target.closest('[data-billing-cycle]');
        if (!button) {
          return;
        }

        billingCycleInput.value = button.dataset.billingCycle;
        UI.qsa('[data-billing-cycle]', toggle).forEach(function eachButton(item) {
          item.classList.toggle('is-active', item === button);
        });
        renderRegisterPlans(catalog);
      });
    }

    if (container.dataset.bound !== 'true') {
      container.dataset.bound = 'true';
      container.addEventListener('click', function handlePlanClick(event) {
        var button = event.target.closest('[data-plan-select]');
        if (!button) {
          return;
        }

        planCodeInput.value = button.dataset.planSelect;
        if (button.dataset.planCategory === 'free') {
          billingCycleInput.value = 'free';
        } else if (billingCycleInput.value === 'free') {
          billingCycleInput.value = 'monthly';
        }

        if (toggle) {
          UI.qsa('[data-billing-cycle]', toggle).forEach(function eachToggle(toggleButton) {
            toggleButton.classList.toggle('is-active', toggleButton.dataset.billingCycle === billingCycleInput.value);
          });
        }

        renderRegisterPlans(catalog);
      });
    }
  }

  function hideResetPreview() {
    var panel = UI.qs('#reset-preview-panel');
    var message = UI.qs('#reset-preview-message');
    var link = UI.qs('#reset-preview-link');

    if (panel) {
      panel.hidden = true;
    }
    if (message) {
      message.textContent = '';
    }
    if (link) {
      link.href = '/reset-password.html';
    }
  }

  function showResetPreview(result) {
    var panel = UI.qs('#reset-preview-panel');
    var message = UI.qs('#reset-preview-message');
    var link = UI.qs('#reset-preview-link');

    if (!panel || !result || !result.previewUrl) {
      return;
    }

    panel.hidden = false;

    if (message) {
      message.textContent = result.message || 'Local secure reset preview is ready.';
    }

    if (link) {
      link.href = result.previewUrl;
    }
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();

    var form = event.currentTarget;
    var submitButton = form.querySelector('button[type="submit"]');
    var identifier = UI.qs('[name="identifier"]', form).value.trim();
    var password = UI.qs('[name="password"]', form).value;
    var loginType = UI.qs('[name="loginType"]', form).value;

    if (!identifier || !password) {
      UI.showToast('Enter your email or username and password.', 'warning');
      return;
    }

    UI.setButtonBusy(submitButton, true, 'Signing in...');

    try {
      await API.fetchCsrfToken();
      var result = await API.apiFetch('/auth/login', {
        method: 'POST',
        body: {
          identifier: identifier,
          password: password,
          loginType: loginType,
        },
        redirectOnAuthFailure: false,
        includeClientContext: true,
      });

      if (result && result.requiresOtp) {
        showOtpStep(result);
        UI.showToast(result.message || 'OTP verification required.', 'warning');
        return;
      }

      await finalizeAuthenticatedLogin(result);
    } catch (error) {
      UI.showToast(error.message || 'Unable to sign in.', 'danger');
    } finally {
      UI.setButtonBusy(submitButton, false);
    }
  }

  async function handleOtpSubmit(event) {
    event.preventDefault();

    var form = event.currentTarget;
    var submitButton = form.querySelector('button[type="submit"]');
    var otp = UI.qs('[name="otp"]', form).value.trim();

    if (!/^\d{6}$/.test(otp)) {
      UI.showToast('Enter the 6-digit OTP from your email.', 'warning');
      return;
    }

    UI.setButtonBusy(submitButton, true, 'Verifying...');

    try {
      await API.fetchCsrfToken();
      var result = await API.apiFetch('/auth/login/verify-otp', {
        method: 'POST',
        body: {
          otp: otp,
        },
        redirectOnAuthFailure: false,
        includeClientContext: true,
      });

      await finalizeAuthenticatedLogin(result);
    } catch (error) {
      UI.showToast(error.message || 'Unable to verify OTP.', 'danger');
    } finally {
      UI.setButtonBusy(submitButton, false);
    }
  }

  async function handleOtpResend(event) {
    event.preventDefault();

    var button = event.currentTarget;
    UI.setButtonBusy(button, true, 'Sending...');

    try {
      var result = await API.apiFetch('/auth/login/resend-otp', {
        method: 'POST',
        redirectOnAuthFailure: false,
        includeClientContext: true,
      });
      UI.setText('#otp-expiry-note', result && result.otpExpiresAt ? 'New code expires at ' + UI.formatDateTime(result.otpExpiresAt) : 'A fresh code has been sent.');
      UI.showToast(result.message || 'A new OTP has been sent.', 'success');
    } catch (error) {
      UI.showToast(error.message || 'Unable to resend OTP.', 'danger');
    } finally {
      UI.setButtonBusy(button, false);
    }
  }

  function bindOtpActions() {
    var otpForm = UI.qs('#otp-form');
    var resendButton = UI.qs('#otp-resend-button');
    var backButton = UI.qs('#otp-back-button');

    if (otpForm && otpForm.dataset.bound !== 'true') {
      otpForm.dataset.bound = 'true';
      otpForm.addEventListener('submit', handleOtpSubmit);
    }

    if (resendButton && resendButton.dataset.bound !== 'true') {
      resendButton.dataset.bound = 'true';
      resendButton.addEventListener('click', handleOtpResend);
    }

    if (backButton && backButton.dataset.bound !== 'true') {
      backButton.dataset.bound = 'true';
      backButton.addEventListener('click', function handleBackClick() {
        resetOtpStep();
      });
    }
  }

  async function handleRegisterSubmit(event) {
    event.preventDefault();

    var form = event.currentTarget;
    var submitButton = form.querySelector('button[type="submit"]');
    var name = UI.qs('[name="name"]', form).value.trim();
    var email = UI.qs('[name="email"]', form).value.trim();
    var password = UI.qs('[name="password"]', form).value;
    var confirmPassword = UI.qs('[name="confirmPassword"]', form).value;

    if (password !== confirmPassword) {
      UI.showToast('Passwords do not match.', 'warning');
      return;
    }

    UI.setButtonBusy(submitButton, true, 'Creating account...');

    try {
      await API.fetchCsrfToken();
      await API.apiFetch('/auth/register', {
        method: 'POST',
        body: {
          name: name,
          email: email,
          password: password,
          planCode: UI.qs('[name="planCode"]', form) ? UI.qs('[name="planCode"]', form).value : 'free-user',
          billingCycle: UI.qs('[name="billingCycle"]', form) ? UI.qs('[name="billingCycle"]', form).value : 'free',
        },
        redirectOnAuthFailure: false,
      });

      window.location.href = '/index.html?registered=1';
    } catch (error) {
      UI.showToast(error.message || 'Unable to register.', 'danger');
    } finally {
      UI.setButtonBusy(submitButton, false);
    }
  }

  async function handleForgotSubmit(event) {
    event.preventDefault();

    var form = event.currentTarget;
    var submitButton = form.querySelector('button[type="submit"]');
    var email = UI.qs('[name="email"]', form).value.trim();
    var result;

    hideResetPreview();

    UI.setButtonBusy(submitButton, true, 'Sending link...');

    try {
      await API.fetchCsrfToken();
      result = await API.apiFetch('/auth/password/forgot', {
        method: 'POST',
        body: { email: email },
        redirectOnAuthFailure: false,
      });

      if (result && result.deliveryMode === 'preview' && result.previewUrl) {
        showResetPreview(result);
        UI.showToast('Local reset preview is ready.', 'warning');
      } else {
        UI.showToast('If the account exists, a reset link has been sent.', 'success');
      }

      form.reset();
    } catch (error) {
      UI.showToast(error.message || 'Unable to start password reset.', 'danger');
    } finally {
      UI.setButtonBusy(submitButton, false);
    }
  }

  async function prepareResetPage() {
    var verification = UI.qs('#reset-verification');
    var form = UI.qs('#reset-form');
    var token = getQueryParam('token');

    if (!token) {
      if (verification) {
        verification.textContent = 'Reset token missing. Request a new password reset link.';
      }
      if (form) {
        form.classList.add('is-disabled');
      }
      return null;
    }

    try {
      var result = await API.apiFetch('/auth/password/reset/verify?token=' + encodeURIComponent(token), {
        redirectOnAuthFailure: false,
      });

      if (!result || result.valid !== true) {
        throw new Error('This reset link is invalid or has expired.');
      }

      if (verification) {
        verification.textContent = 'Token verified. Enter your new password below.';
      }

      return token;
    } catch (error) {
      if (verification) {
        verification.textContent = error.message || 'This reset link is invalid or has expired.';
      }
      if (form) {
        form.classList.add('is-disabled');
      }
      return null;
    }
  }

  async function handleResetSubmit(event) {
    event.preventDefault();

    var form = event.currentTarget;
    if (form.classList.contains('is-disabled')) {
      return;
    }

    var token = getQueryParam('token');
    var submitButton = form.querySelector('button[type="submit"]');
    var password = UI.qs('[name="password"]', form).value;
    var confirmPassword = UI.qs('[name="confirmPassword"]', form).value;

    if (password !== confirmPassword) {
      UI.showToast('Passwords do not match.', 'warning');
      return;
    }

    UI.setButtonBusy(submitButton, true, 'Updating password...');

    try {
      await API.fetchCsrfToken();
      await API.apiFetch('/auth/password/reset', {
        method: 'POST',
        body: {
          token: token,
          password: password,
          confirmPassword: confirmPassword,
        },
        redirectOnAuthFailure: false,
      });

      window.location.href = '/index.html?reset=1';
    } catch (error) {
      UI.showToast(error.message || 'Unable to reset password.', 'danger');
    } finally {
      UI.setButtonBusy(submitButton, false);
    }
  }

  async function initPublicPage() {
    var page = document.body.dataset.page;
    var authenticatedUser = null;

    if (page !== 'reset-password') {
      authenticatedUser = await getCurrentUser({ forceRefresh: true });
      // Keep the marketing landing page as the default entry point even for
      // active sessions. Dedicated auth-only pages still redirect away.
      if (authenticatedUser && page !== 'login') {
        redirectToRoleHome(authenticatedUser);
        return;
      }
    }

    try {
      await API.fetchCsrfToken();
    } catch (error) {
      UI.showToast(error.message || 'Unable to initialize secure session state.', 'danger');
    }

    handlePublicQueryMessages();

    var loginForm = UI.qs('#login-form');
    var registerForm = UI.qs('#register-form');
    var forgotForm = UI.qs('#forgot-form');
    var resetForm = UI.qs('#reset-form');

    if (loginForm) {
      loginForm.addEventListener('submit', handleLoginSubmit);
    }
    bindOtpActions();
    if (registerForm) {
      registerForm.addEventListener('submit', handleRegisterSubmit);
      renderRegisterPlans(await getPlanCatalog());
    }
    if (forgotForm) {
      forgotForm.addEventListener('submit', handleForgotSubmit);
    }
    if (resetForm) {
      resetForm.addEventListener('submit', handleResetSubmit);
      prepareResetPage();
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function onReady() {
      bindLogoutButtons(document);

      var page = document.body.dataset.page;
      if (page === 'login' || page === 'register' || page === 'forgot-password' || page === 'reset-password') {
        initPublicPage();
      }
    });
  }

  window.ObsidianAuth = {
    bindLogoutButtons: bindLogoutButtons,
    getCurrentUser: getCurrentUser,
    logout: logout,
    requireAuth: requireAuth,
  };
}());
