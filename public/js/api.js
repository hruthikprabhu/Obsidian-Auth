(function initializeObsidianAPI() {
  function getDefaultApiBase() {
    if (window.OBSIDIAN_API_BASE) {
      return window.OBSIDIAN_API_BASE;
    }

    if (window.location && window.location.origin) {
      return window.location.origin + '/api';
    }

    return 'http://localhost:5002/api';
  }

  var API_BASE = getDefaultApiBase();
  var csrfToken = '';
  var csrfRequest = null;
  var clientContext = null;
  var clientContextRequest = null;

  function normalizePath(path) {
    var normalized = String(path || '').trim();
    normalized = normalized.replace(/^\/+/, '');
    normalized = normalized.replace(/^api\/+/, '');
    return '/' + normalized;
  }

  function ApiError(message, status, data) {
    this.name = 'ApiError';
    this.message = message || 'Request failed';
    this.status = status || 500;
    this.data = data || null;
  }

  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  async function parseResponse(response) {
    var contentType = response.headers.get('content-type') || '';

    if (contentType.indexOf('application/json') >= 0) {
      return response.json();
    }

    if (contentType.indexOf('text/') >= 0) {
      return response.text();
    }

    return null;
  }

  function isMutatingMethod(method) {
    return ['POST', 'PUT', 'PATCH', 'DELETE'].indexOf(String(method || 'GET').toUpperCase()) >= 0;
  }

  function bytesToHex(buffer) {
    return Array.prototype.map.call(new Uint8Array(buffer), function mapByte(byte) {
      return byte.toString(16).padStart(2, '0');
    }).join('');
  }

  async function hashFingerprint(seed) {
    if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
      var digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed));
      return bytesToHex(digest);
    }

    return btoa(seed).replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 64);
  }

  function detectDeviceName() {
    var platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || 'Unknown platform';
    var isMobile = /mobile|iphone|android/i.test(navigator.userAgent || '');
    return platform + (isMobile ? ' Mobile' : ' Desktop');
  }

  async function fetchPublicIp() {
    try {
      var response = await fetch('https://api64.ipify.org?format=json', {
        cache: 'no-store',
      });

      if (!response.ok) {
        return '';
      }

      var data = await response.json();
      return data && data.ip ? String(data.ip).trim() : '';
    } catch (error) {
      return '';
    }
  }

  async function getClientContext() {
    if (clientContext) {
      return clientContext;
    }

    if (clientContextRequest) {
      return clientContextRequest;
    }

    clientContextRequest = Promise.all([
      hashFingerprint([
        navigator.userAgent || '',
        navigator.language || '',
        navigator.platform || '',
        String(new Date().getTimezoneOffset()),
        screen && typeof screen.width === 'number' ? screen.width : '',
        screen && typeof screen.height === 'number' ? screen.height : '',
        navigator.hardwareConcurrency || '',
      ].join('|')),
      fetchPublicIp(),
    ]).then(function onResolved(values) {
      clientContext = {
        fingerprint: values[0] || '',
        publicIp: values[1] || '',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
        deviceName: detectDeviceName(),
      };
      return clientContext;
    }).finally(function cleanup() {
      clientContextRequest = null;
    });

    return clientContextRequest;
  }

  async function fetchCsrfToken() {
    if (csrfToken) {
      return csrfToken;
    }

    if (csrfRequest) {
      return csrfRequest;
    }

    csrfRequest = fetch(API_BASE + '/auth/csrf-token', {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
      },
    }).then(async function handleResponse(response) {
      var data = await parseResponse(response);
      if (!response.ok || !data || !data.csrfToken) {
        throw new ApiError(
          (data && data.message) || 'Unable to establish a secure session',
          response.status,
          data
        );
      }

      csrfToken = data.csrfToken;
      return csrfToken;
    }).finally(function cleanup() {
      csrfRequest = null;
    });

    return csrfRequest;
  }

  async function apiFetch(path, options) {
    var settings = options || {};
    var method = String(settings.method || 'GET').toUpperCase();
    var url = API_BASE + normalizePath(path);
    var headers = Object.assign({}, settings.headers || {});
    var body = settings.body;
    var isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
    var requestOptions = {
      method: method,
      credentials: 'include',
      headers: headers,
    };

    if (isMutatingMethod(method) && normalizePath(path) !== '/auth/csrf-token' && !headers['X-CSRF-Token']) {
      headers['X-CSRF-Token'] = await fetchCsrfToken();
    }

    if (settings.includeClientContext === true) {
      var context = await getClientContext();
      if (context.fingerprint) {
        headers['X-Device-Fingerprint'] = context.fingerprint;
      }
      if (context.deviceName) {
        headers['X-Device-Name'] = context.deviceName;
      }
      if (context.timezone) {
        headers['X-Device-Timezone'] = context.timezone;
      }
      if (context.publicIp) {
        headers['X-Client-Public-Ip'] = context.publicIp;
      }
    }

    if (body != null) {
      if (isFormData) {
        requestOptions.body = body;
      } else {
        requestOptions.body = JSON.stringify(body);
        requestOptions.headers = Object.assign(
          { 'Content-Type': 'application/json' },
          headers
        );
      }
    }

    var response = await fetch(url, requestOptions);
    var data = await parseResponse(response);

    if (response.status === 403 && data && data.message === 'CSRF validation failed') {
      csrfToken = '';

      if (settings.retryOnCsrfFailure !== false && !settings._retriedAfterCsrf) {
        var refreshedToken = await fetchCsrfToken();
        return apiFetch(path, Object.assign({}, settings, {
          headers: Object.assign({}, settings.headers || {}, {
            'X-CSRF-Token': refreshedToken,
          }),
          _retriedAfterCsrf: true,
        }));
      }
    }

    if (!response.ok) {
      var message = data && data.message
        ? data.message
        : 'Request failed with status ' + response.status;

      if (settings.redirectOnAuthFailure !== false && (response.status === 401 || response.status === 403) && message !== 'CSRF validation failed') {
        window.location.href = '/index.html?reason=session';
      }

      throw new ApiError(message, response.status, data);
    }

    return data;
  }

  window.ObsidianAPI = {
    API_BASE: API_BASE,
    ApiError: ApiError,
    apiFetch: apiFetch,
    fetchCsrfToken: fetchCsrfToken,
    getClientContext: getClientContext,
  };
}());
