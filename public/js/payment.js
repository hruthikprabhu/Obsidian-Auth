(function initializePaymentPage() {
  var API = window.ObsidianAPI;
  var UI = window.ObsidianUI;
  var Auth = window.ObsidianAuth;
  var paymentState = {
    activePaymentId: '',
    pollHandle: null,
    redirectHandle: null,
    checkout: null,
    user: null,
  };

  function getQueryParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function stopPolling() {
    if (paymentState.pollHandle) {
      window.clearInterval(paymentState.pollHandle);
      paymentState.pollHandle = null;
    }
  }

  function getRoleHome(role) {
    return UI.ROLE_HOME[role] || '/index.html';
  }

  function setStatusBanner(title, message, tone) {
    UI.setHtml('#payment-status-banner', [
      '<div class="payment-status__banner payment-status__banner--' + UI.escapeHtml(tone || 'warning') + '">',
      '<strong>' + UI.escapeHtml(title || 'Payment status') + '</strong>',
      '<p>' + UI.escapeHtml(message || 'Waiting for payment details.') + '</p>',
      '</div>',
    ].join(''));
  }

  function clearRedirect() {
    if (paymentState.redirectHandle) {
      window.clearTimeout(paymentState.redirectHandle);
      paymentState.redirectHandle = null;
    }
  }

  function scheduleRedirectToDashboard() {
    clearRedirect();
    paymentState.redirectHandle = window.setTimeout(function redirectHome() {
      window.location.href = getRoleHome(paymentState.user && paymentState.user.role);
    }, 1800);
  }

  function renderCurrentSubscription(subscription) {
    UI.setHtml('#payment-current-subscription', [
      UI.renderDefinitionList([
        { label: 'Current plan', value: subscription.currentPlanName || 'Free plan' },
        { label: 'Role', value: paymentState.user && paymentState.user.role ? paymentState.user.role : 'user' },
        { label: 'Storage limit', value: UI.formatStorage(subscription.storageLimitGb || 0) },
        { label: 'Remaining storage', value: UI.formatFileSize(subscription.remainingBytes || 0) },
        { label: 'Upload speed', value: subscription.uploadSpeedLabel || 'Role based' },
        { label: 'Expiry date', value: UI.formatDate(subscription.expiresAt, 'No expiry') },
      ]),
    ].join(''));
  }

  function renderRecentPayments(payments) {
    if (!payments || !payments.length) {
      UI.setHtml('#payment-recent-activity', UI.emptyState('No payment activity yet', 'Submit a UTR or transaction ID here after completing your payment.'));
      return;
    }

    UI.setHtml('#payment-recent-activity', [
      '<div class="payment-recent-list">',
      payments.map(function mapPayment(payment) {
        return [
          '<article class="payment-recent-item">',
          '<div class="payment-recent-item__top">',
          '<div><strong>' + UI.escapeHtml(payment.planName || 'Plan') + '</strong><div class="cell-meta">' + UI.escapeHtml(payment.transactionReference || 'Reference unavailable') + '</div></div>',
          UI.badge(payment.status || 'pending'),
          '</div>',
          '<div class="cell-meta">' + UI.escapeHtml(UI.formatCurrency(payment.amount || 0, payment.currency || 'INR')) + ' | ' + UI.escapeHtml(UI.formatDateTime(payment.submittedAt || payment.paidAt || payment.createdAt)) + '</div>',
          payment.verificationNotes ? '<div class="cell-meta">' + UI.escapeHtml(payment.verificationNotes) + '</div>' : '',
          payment.rejectionReason ? '<div class="cell-meta">' + UI.escapeHtml(payment.rejectionReason) + '</div>' : '',
          '</article>',
        ].join('');
      }).join(''),
      '</div>',
    ].join(''));
  }

  function renderCheckoutSummary(checkout) {
    var currentSubscription = checkout.currentSubscription || {};
    var selectedPlan = checkout.selectedPlan || {};
    var upgradeDetails = checkout.upgradeDetails || {};
    var payment = checkout.payment || {};

    UI.setHtml('#payment-checkout-summary', [
      '<span class="payment-card__eyebrow">Role-aware payment checkout</span>',
      '<h1 class="payment-hero__title">Complete your ' + UI.escapeHtml(selectedPlan.name || 'plan upgrade') + '</h1>',
      '<p class="payment-hero__copy">Pay using QR or a UPI app, then submit your transaction reference so an admin can verify and activate the subscription.</p>',
      '<div class="payment-summary-grid">',
      UI.renderDefinitionList([
        { label: 'Plan selected', value: selectedPlan.name || 'Not selected' },
        { label: 'Storage amount', value: UI.formatStorage(selectedPlan.storageGb || 0) },
        { label: 'Billing type', value: selectedPlan.billingCycle || 'monthly' },
        { label: 'Final price', value: UI.formatCurrency(selectedPlan.finalPrice || 0, selectedPlan.currency || 'INR') },
      ]),
      UI.renderDefinitionList([
        { label: 'Current user role', value: paymentState.user && paymentState.user.role ? paymentState.user.role : 'user' },
        { label: 'Current subscription', value: currentSubscription.currentPlanName || 'Free plan' },
        { label: 'Projected storage', value: UI.formatStorage(upgradeDetails.projectedStorageGb || 0) },
        { label: 'Projected upload speed', value: upgradeDetails.projectedUploadSpeed || currentSubscription.uploadSpeedLabel || 'Role based' },
        { label: 'Activation date', value: UI.formatDate(upgradeDetails.activationDate, 'On approval') },
        { label: 'Projected expiry', value: UI.formatDate(upgradeDetails.projectedExpiryDate, 'No expiry') },
      ]),
      '</div>',
      payment.isConfigured
        ? ''
        : '<div class="payment-warning">PAYMENT_UPI_ID is not configured yet. Set your UPI ID in backend/.env so the app can open mobile UPI deep links automatically.</div>',
    ].join(''));

    renderCurrentSubscription(currentSubscription);
    renderRecentPayments(payment.recentPayments || []);

    UI.setHtml('#payment-upi-details', [
      UI.renderDefinitionList([
        { label: 'Payee name', value: payment.payeeName || 'ObsidianAuth' },
        { label: 'UPI ID', value: payment.upiId || 'Not configured' },
        { label: 'Amount to pay', value: UI.formatCurrency(selectedPlan.finalPrice || 0, selectedPlan.currency || 'INR') },
        { label: 'Support email', value: payment.supportEmail || 'Not configured' },
      ]),
    ].join(''));

    renderQrCode(payment);
    bindUpiAction(payment);
  }

  function renderQrCode(payment) {
    var image = UI.qs('#payment-qr-image');
    var source = payment.qrImageUrl || payment.qrCodeDataUrl || '';
    if (!image) {
      return;
    }

    image.dataset.fallback = payment.qrCodeDataUrl || '';
    image.src = source || '';
    image.onerror = function handleQrError() {
      if (image.dataset.fallback && image.src !== image.dataset.fallback) {
        image.src = image.dataset.fallback;
        return;
      }

      image.removeAttribute('src');
      UI.showToast('QR image could not be loaded. Use the UPI app button instead.', 'warning');
    };
  }

  function bindUpiAction(payment) {
    var upiButton = UI.qs('#payment-upi-button');
    var copyButton = UI.qs('#payment-copy-upi');

    if (upiButton) {
      if (payment.upiLink) {
        upiButton.href = payment.upiLink;
        upiButton.removeAttribute('aria-disabled');
      } else {
        upiButton.href = '#';
        upiButton.setAttribute('aria-disabled', 'true');
      }
    }

    if (copyButton && copyButton.dataset.bound !== 'true') {
      copyButton.dataset.bound = 'true';
      copyButton.addEventListener('click', async function copyUpiId() {
        if (!paymentState.checkout || !paymentState.checkout.payment || !paymentState.checkout.payment.upiId) {
          UI.showToast('UPI ID is not configured yet.', 'warning');
          return;
        }

        try {
          await navigator.clipboard.writeText(paymentState.checkout.payment.upiId);
          UI.showToast('UPI ID copied.', 'success');
        } catch (error) {
          UI.showToast('Unable to copy the UPI ID on this browser.', 'danger');
        }
      });
    }
  }

  async function loadCheckout() {
    var planCode = getQueryParam('planCode');
    var billingCycle = getQueryParam('billingCycle') || 'monthly';
    if (!planCode) {
      throw new Error('Select a plan from your dashboard before opening the payment page.');
    }

    paymentState.checkout = (await API.apiFetch('/subscriptions/checkout?planCode=' + encodeURIComponent(planCode) + '&billingCycle=' + encodeURIComponent(billingCycle))).checkout;
    renderCheckoutSummary(paymentState.checkout);

    if (paymentState.checkout.payment && paymentState.checkout.payment.latestPendingPayment) {
      updatePendingStatus(paymentState.checkout.payment.latestPendingPayment);
    } else if (!paymentState.activePaymentId) {
      setStatusBanner(
        'Awaiting payment',
        'Pay the exact amount shown here, then submit your UTR or transaction ID for admin verification.',
        'warning'
      );
    }
  }

  function updatePendingStatus(payment) {
    if (!payment) {
      return;
    }

    paymentState.activePaymentId = payment._id;

    if (payment.status === 'completed') {
      setStatusBanner(
        'Payment approved',
        'Your subscription has been activated. Redirecting you back to the dashboard now.',
        'success'
      );
      renderRecentPayments([payment].concat(
        paymentState.checkout && paymentState.checkout.payment && paymentState.checkout.payment.recentPayments
          ? paymentState.checkout.payment.recentPayments.filter(function filterExisting(item) {
              return String(item._id) !== String(payment._id);
            })
          : []
      ));
      stopPolling();
      scheduleRedirectToDashboard();
      return;
    }

    if (payment.status === 'rejected') {
      setStatusBanner(
        'Payment rejected',
        payment.rejectionReason || payment.verificationNotes || 'This payment proof could not be verified. Please contact the admin or submit a fresh payment.',
        'danger'
      );
      stopPolling();
      clearRedirect();
      return;
    }

    setStatusBanner(
      'Pending admin verification',
      'Your payment proof is saved. An admin must approve it before the subscription and storage update.',
      'warning'
    );
    startPolling(payment._id);
  }

  async function refreshPaymentStatus() {
    var payment;
    if (!paymentState.activePaymentId) {
      return;
    }

    try {
      payment = (await API.apiFetch('/subscriptions/payments/' + encodeURIComponent(paymentState.activePaymentId), {
        redirectOnAuthFailure: false,
      })).payment;
      updatePendingStatus(payment);

      if (payment.status !== 'pending') {
        await loadCheckout();
      }
    } catch (error) {
      stopPolling();
      UI.showToast(error.message || 'Unable to refresh the payment status.', 'danger');
    }
  }

  function startPolling(paymentId) {
    if (paymentState.activePaymentId === paymentId && paymentState.pollHandle) {
      return;
    }

    stopPolling();
    paymentState.activePaymentId = paymentId;
    paymentState.pollHandle = window.setInterval(refreshPaymentStatus, 10000);
  }

  function bindPaymentForm() {
    var form = UI.qs('#payment-proof-form');
    if (!form || form.dataset.bound === 'true') {
      return;
    }

    form.dataset.bound = 'true';
    form.addEventListener('submit', async function submitPaymentProof(event) {
      var button = form.querySelector('button[type="submit"]');
      var planCode = getQueryParam('planCode');
      var billingCycle = getQueryParam('billingCycle') || 'monthly';
      var result;

      event.preventDefault();

      if (!form.transactionReference.value.trim()) {
        UI.showToast('Enter the UTR or transaction ID before submitting.', 'warning');
        return;
      }

      UI.setButtonBusy(button, true, 'Submitting...');
      clearRedirect();

      try {
        result = await API.apiFetch('/subscriptions/payments', {
          method: 'POST',
          includeClientContext: true,
          body: {
            planCode: planCode,
            billingCycle: billingCycle,
            paymentMethod: form.paymentMethod.value,
            transactionReference: form.transactionReference.value.trim(),
          },
        });
        form.reset();
        UI.showToast('Payment proof submitted successfully.', 'success');
        updatePendingStatus(result.payment);
        await loadCheckout();
      } catch (error) {
        UI.showToast(error.message || 'Unable to submit this payment proof.', 'danger');
      } finally {
        UI.setButtonBusy(button, false);
      }
    });
  }

  async function initPaymentPage() {
    var body = document.body;
    var user;
    var backLink = UI.qs('#payment-back-link');

    if (!body || body.dataset.page !== 'payment') {
      return;
    }

    Auth.bindLogoutButtons(document);
    user = await Auth.requireAuth(['admin', 'manager', 'user']);
    if (!user) {
      return;
    }

    paymentState.user = user;
    if (backLink) {
      backLink.href = getRoleHome(user.role);
    }

    try {
      await loadCheckout();
      bindPaymentForm();
    } catch (error) {
      setStatusBanner('Payment page unavailable', error.message || 'Unable to load payment details for this plan.', 'danger');
      UI.setHtml('#payment-checkout-summary', UI.emptyState('Select a plan first', 'Open your dashboard, choose a plan, and then return to the payment page.'));
      UI.setHtml('#payment-current-subscription', '');
      UI.setHtml('#payment-recent-activity', '');
      UI.showToast(error.message || 'Unable to load the payment page.', 'danger');
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initPaymentPage);
    window.addEventListener('beforeunload', function cleanupPaymentTimers() {
      stopPolling();
      clearRedirect();
    });
  }
}());
