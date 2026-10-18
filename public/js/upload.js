(function initializeObsidianUploads() {
  var API = window.ObsidianAPI;
  var UI = window.ObsidianUI;

  var FILE_ACCEPT = '.jpg,.jpeg,.png,.webp,.gif,.bmp,.pdf,.txt,.doc,.docx,.ppt,.pptx,.mp3,.mp4';
  var PROFILE_IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp';
  var FOLDER_OPTIONS = [
    { value: 'documents', label: 'Documents' },
    { value: 'projects', label: 'Projects' },
    { value: 'users', label: 'Users' },
    { value: 'products', label: 'Products' },
  ];

  function buildApiUrl(path) {
    var normalizedBase = String(API && API.API_BASE ? API.API_BASE : '/api').replace(/\/+$/, '');
    var normalizedPath = String(path || '').trim().replace(/^\/+/, '').replace(/^api\/+/, '');
    return normalizedBase + '/' + normalizedPath;
  }

  function parseResponseText(text) {
    if (!text) {
      return null;
    }

    try {
      return JSON.parse(text);
    } catch (error) {
      return null;
    }
  }

  function setFilesOnInput(input, files) {
    if (!input || typeof DataTransfer === 'undefined') {
      return false;
    }

    var transfer = new DataTransfer();
    Array.prototype.forEach.call(files || [], function addFile(file) {
      transfer.items.add(file);
    });
    input.files = transfer.files;
    return true;
  }

  function appendFiles(formData, files) {
    if (!files || !files.length) {
      return;
    }

    if (files.length === 1) {
      formData.append('file', files[0]);
      return;
    }

    Array.prototype.forEach.call(files, function appendFile(file) {
      formData.append('files', file);
    });
  }

  function renderFolderOptions(selectedValue) {
    return UI.optionsMarkup(FOLDER_OPTIONS, null, selectedValue || 'documents');
  }

  function renderFilePicker(options) {
    var settings = options || {};
    var title = settings.title || 'Drop files here';
    var helper = settings.helper || 'JPG, PNG, WEBP, GIF, BMP, PDF, TXT, DOC, DOCX, PPT, PPTX, MP3, and MP4 supported.';
    var accept = settings.accept || FILE_ACCEPT;
    var multiple = settings.multiple !== false;
    var inputName = settings.inputName || 'files';

    return [
      '<div class="field field--full">',
      '<span>' + UI.escapeHtml(settings.label || 'Files') + '</span>',
      '<div class="upload-dropzone" data-upload-dropzone>',
      '<input class="upload-dropzone__input" type="file" name="' + UI.escapeHtml(inputName) + '" accept="' + UI.escapeHtml(accept) + '"' + (multiple ? ' multiple' : '') + ' data-upload-input required />',
      '<div class="upload-dropzone__content">',
      '<strong>' + UI.escapeHtml(title) + '</strong>',
      '<p>' + UI.escapeHtml(helper) + '</p>',
      '<span class="upload-dropzone__button">Browse files</span>',
      '</div>',
      '</div>',
      '<div class="upload-status" data-upload-status>Select files to preview them before upload.</div>',
      '<div class="upload-preview-grid" data-upload-preview></div>',
      '<div class="upload-progress" data-upload-progress hidden>',
      '<div class="upload-progress__track"><span class="upload-progress__bar" data-upload-progress-bar></span></div>',
      '<div class="upload-progress__meta"><span data-upload-progress-label>0%</span><span data-upload-progress-status>Waiting to upload</span></div>',
      '</div>',
      '</div>',
    ].join('');
  }

  function createPreviewCard(file, objectUrl) {
    var isImage = String(file.type || '').indexOf('image/') === 0;
    var label = UI.escapeHtml(file.name || 'Unnamed file');
    var meta = UI.escapeHtml((file.type || 'file').replace('application/', '').replace('image/', '').toUpperCase() + ' | ' + UI.formatFileSize(file.size || 0));

    if (isImage && objectUrl) {
      return [
        '<article class="upload-preview-card">',
        '<img src="' + UI.escapeHtml(objectUrl) + '" alt="' + label + ' preview" />',
        '<div class="upload-preview-card__meta"><strong>' + label + '</strong><span>' + meta + '</span></div>',
        '</article>',
      ].join('');
    }

    return [
      '<article class="upload-preview-card upload-preview-card--file">',
      '<div class="upload-preview-card__icon">FILE</div>',
      '<div class="upload-preview-card__meta"><strong>' + label + '</strong><span>' + meta + '</span></div>',
      '</article>',
    ].join('');
  }

  function attachFileDropzone(form, options) {
    var settings = options || {};
    var input = UI.qs('[data-upload-input]', form);
    var dropzone = UI.qs('[data-upload-dropzone]', form);
    var previewRoot = UI.qs('[data-upload-preview]', form);
    var progressRoot = UI.qs('[data-upload-progress]', form);
    var progressBar = UI.qs('[data-upload-progress-bar]', form);
    var progressLabel = UI.qs('[data-upload-progress-label]', form);
    var progressStatus = UI.qs('[data-upload-progress-status]', form);
    var status = UI.qs('[data-upload-status]', form);
    var previewUrls = [];

    function revokePreviewUrls() {
      previewUrls.forEach(function revoke(url) {
        window.URL.revokeObjectURL(url);
      });
      previewUrls = [];
    }

    function getFiles() {
      return Array.prototype.slice.call(input && input.files ? input.files : []);
    }

    function renderPreviews() {
      var files = getFiles();

      revokePreviewUrls();

      if (!previewRoot) {
        return files;
      }

      if (!files.length) {
        previewRoot.innerHTML = '';
        if (status) {
          status.textContent = settings.emptyStatus || 'Select files to preview them before upload.';
        }
        return files;
      }

      previewRoot.innerHTML = files.map(function mapFile(file) {
        var objectUrl = String(file.type || '').indexOf('image/') === 0
          ? window.URL.createObjectURL(file)
          : '';

        if (objectUrl) {
          previewUrls.push(objectUrl);
        }

        return createPreviewCard(file, objectUrl);
      }).join('');

      if (status) {
        status.textContent = files.length === 1
          ? '1 file ready to upload.'
          : files.length + ' files ready to upload.';
      }

      return files;
    }

    function setProgress(percent, message) {
      if (!progressRoot || !progressBar || !progressLabel) {
        return;
      }

      var safePercent = Math.max(0, Math.min(100, Math.round(percent || 0)));
      progressRoot.hidden = false;
      progressBar.style.width = safePercent + '%';
      progressLabel.textContent = safePercent + '%';
      if (progressStatus && message) {
        progressStatus.textContent = message;
      }
    }

    function resetProgress(message) {
      if (!progressRoot) {
        return;
      }

      progressRoot.hidden = true;
      if (progressBar) {
        progressBar.style.width = '0%';
      }
      if (progressLabel) {
        progressLabel.textContent = '0%';
      }
      if (progressStatus) {
        progressStatus.textContent = message || 'Waiting to upload';
      }
    }

    function clear() {
      if (input) {
        input.value = '';
      }
      revokePreviewUrls();
      if (previewRoot) {
        previewRoot.innerHTML = '';
      }
      if (status) {
        status.textContent = settings.emptyStatus || 'Select files to preview them before upload.';
      }
      resetProgress();
    }

    if (input && input.dataset.bound !== 'true') {
      input.dataset.bound = 'true';
      input.addEventListener('change', renderPreviews);
    }

    if (dropzone && dropzone.dataset.bound !== 'true') {
      dropzone.dataset.bound = 'true';

      dropzone.addEventListener('click', function onClick(event) {
        if (event.target === input) {
          return;
        }

        input.click();
      });

      dropzone.addEventListener('dragover', function onDragOver(event) {
        event.preventDefault();
        dropzone.classList.add('upload-dropzone--active');
      });

      dropzone.addEventListener('dragleave', function onDragLeave() {
        dropzone.classList.remove('upload-dropzone--active');
      });

      dropzone.addEventListener('drop', function onDrop(event) {
        event.preventDefault();
        dropzone.classList.remove('upload-dropzone--active');

        var droppedFiles = event.dataTransfer && event.dataTransfer.files
          ? event.dataTransfer.files
          : null;

        if (!droppedFiles || !droppedFiles.length) {
          return;
        }

        if (!setFilesOnInput(input, droppedFiles) && status) {
          status.textContent = 'Drag and drop is not supported in this browser. Use Browse files instead.';
        }

        renderPreviews();
      });
    }

    return {
      clear: clear,
      getFiles: getFiles,
      renderPreviews: renderPreviews,
      resetProgress: resetProgress,
      setProgress: setProgress,
      setStatus: function setStatus(message) {
        if (status) {
          status.textContent = message;
        }
      },
    };
  }

  function uploadWithProgress(options) {
    var settings = options || {};
    var retryCount = typeof settings.retryCount === 'number' ? settings.retryCount : 1;
    var attempt = 0;

    return API.fetchCsrfToken().then(function withToken(token) {
      return new Promise(function execute(resolve, reject) {
        function sendRequest(csrfToken, isRetryAfterCsrf) {
          attempt += 1;

          var xhr = new XMLHttpRequest();
          xhr.open(String(settings.method || 'POST').toUpperCase(), buildApiUrl(settings.path), true);
          xhr.withCredentials = true;
          xhr.timeout = settings.timeout || 120000;
          xhr.setRequestHeader('X-CSRF-Token', csrfToken);

          xhr.upload.addEventListener('progress', function onProgress(event) {
            if (!settings.onProgress || !event.lengthComputable) {
              return;
            }

            settings.onProgress((event.loaded / event.total) * 100, settings.progressMessage || 'Uploading...');
          });

          xhr.upload.addEventListener('load', function onUploadBuffered() {
            if (settings.onProgress) {
              settings.onProgress(94, settings.scanMessage || 'Upload received. Running security checks...');
            }
          });

          xhr.addEventListener('load', function onLoad() {
            var data = parseResponseText(xhr.responseText);

            if (xhr.status >= 200 && xhr.status < 300) {
              if (settings.onProgress) {
                settings.onProgress(100, settings.completeMessage || 'Upload complete');
              }
              resolve(data);
              return;
            }

            if (
              xhr.status === 403 &&
              data &&
              data.message === 'CSRF validation failed' &&
              !isRetryAfterCsrf
            ) {
              API.fetchCsrfToken().then(function retryWithFreshToken(nextToken) {
                sendRequest(nextToken, true);
              }).catch(reject);
              return;
            }

            var error = new Error((data && data.message) || 'Upload failed');
            error.status = xhr.status;
            error.data = data;
            reject(error);
          });

          xhr.addEventListener('error', function onError() {
            if (attempt <= retryCount + 1) {
              window.setTimeout(function retryRequest() {
                sendRequest(csrfToken, isRetryAfterCsrf);
              }, 450 * attempt);
              return;
            }

            reject(new Error('Network error while uploading the file.'));
          });

          xhr.addEventListener('timeout', function onTimeout() {
            if (attempt <= retryCount + 1) {
              window.setTimeout(function retryRequest() {
                sendRequest(csrfToken, isRetryAfterCsrf);
              }, 450 * attempt);
              return;
            }

            reject(new Error('The upload timed out. Please try again.'));
          });

          xhr.send(settings.formData);
        }

        sendRequest(token, false);
      });
    });
  }

  function pickSingleFile(options) {
    var settings = options || {};
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = settings.accept || FILE_ACCEPT;
    input.multiple = false;
    input.hidden = true;
    document.body.appendChild(input);

    input.addEventListener('change', function onChange() {
      var file = input.files && input.files[0] ? input.files[0] : null;
      input.remove();
      if (typeof settings.onSelect === 'function') {
        settings.onSelect(file);
      }
    });

    input.click();
  }

  function renderAvatar(avatarRoot, user, cacheBustValue) {
    if (!avatarRoot) {
      return;
    }

    var initials = avatarRoot.dataset.initials || UI.getInitials(user && (user.name || user.email || 'User'));
    var imageUrl = user && user.profileImageUrl ? user.profileImageUrl : '';
    avatarRoot.dataset.imageUrl = imageUrl;

    if (imageUrl) {
      avatarRoot.innerHTML = '<img src="' + UI.escapeHtml(imageUrl + '?v=' + encodeURIComponent(String(cacheBustValue || Date.now()))) + '" alt="Profile image" />';
      return;
    }

    avatarRoot.innerHTML = '<span>' + UI.escapeHtml(initials) + '</span>';
  }

  function bindProfileImageUploader() {
    var avatarRoot = UI.qs('[data-profile-avatar]');
    var input = UI.qs('[data-profile-image-input]');
    var removeButton = UI.qs('[data-profile-remove]');
    var progressRoot = UI.qs('[data-profile-progress]');
    var progressBar = UI.qs('[data-profile-progress-bar]');
    var progressLabel = UI.qs('[data-profile-progress-label]');
    var progressStatus = UI.qs('[data-profile-progress-status]');

    if (!input || input.dataset.bound === 'true') {
      return;
    }

    function setProgress(percent, message) {
      if (!progressRoot) {
        return;
      }

      progressRoot.hidden = false;
      if (progressBar) {
        progressBar.style.width = Math.max(0, Math.min(100, Math.round(percent || 0))) + '%';
      }
      if (progressLabel) {
        progressLabel.textContent = Math.max(0, Math.min(100, Math.round(percent || 0))) + '%';
      }
      if (progressStatus && message) {
        progressStatus.textContent = message;
      }
    }

    function resetProgress() {
      if (!progressRoot) {
        return;
      }

      progressRoot.hidden = true;
      if (progressBar) {
        progressBar.style.width = '0%';
      }
      if (progressLabel) {
        progressLabel.textContent = '0%';
      }
      if (progressStatus) {
        progressStatus.textContent = 'Uploading profile image';
      }
    }

    input.dataset.bound = 'true';
    input.addEventListener('change', function onChange() {
      var selectedFile = input.files && input.files[0] ? input.files[0] : null;
      var previewUrl = '';
      var previousMarkup = avatarRoot ? avatarRoot.innerHTML : '';

      if (!selectedFile) {
        return;
      }

      if (avatarRoot && String(selectedFile.type || '').indexOf('image/') === 0) {
        previewUrl = window.URL.createObjectURL(selectedFile);
        avatarRoot.innerHTML = '<img src="' + UI.escapeHtml(previewUrl) + '" alt="Profile image preview" />';
      }

      var formData = new FormData();
      formData.append('profileImage', selectedFile);

      uploadWithProgress({
        path: '/auth/profile-image',
        method: 'POST',
        formData: formData,
        onProgress: function onProgress(percent, message) {
          setProgress(percent, message || 'Uploading profile image...');
        },
      }).then(function onSuccess(result) {
        var user = result && result.user ? result.user : null;
        renderAvatar(avatarRoot, user, Date.now());
        if (removeButton) {
          removeButton.hidden = !(user && user.profileImageUrl);
        }
        UI.showToast('Profile image updated successfully.', 'success');
      }).catch(function onError(error) {
        if (avatarRoot) {
          avatarRoot.innerHTML = previousMarkup;
        }
        UI.showToast(error.message || 'Unable to update profile image.', 'danger');
      }).finally(function onComplete() {
        input.value = '';
        resetProgress();
        if (previewUrl) {
          window.URL.revokeObjectURL(previewUrl);
        }
      });
    });

    if (removeButton && removeButton.dataset.bound !== 'true') {
      removeButton.dataset.bound = 'true';
      removeButton.addEventListener('click', function onRemoveClick() {
        API.apiFetch('/auth/profile-image', {
          method: 'DELETE',
        }).then(function onSuccess(result) {
          renderAvatar(avatarRoot, result && result.user ? result.user : null, Date.now());
          removeButton.hidden = true;
          UI.showToast('Profile image removed successfully.', 'success');
        }).catch(function onError(error) {
          UI.showToast(error.message || 'Unable to remove profile image.', 'danger');
        });
      });
    }
  }

  window.ObsidianUploads = {
    FILE_ACCEPT: FILE_ACCEPT,
    PROFILE_IMAGE_ACCEPT: PROFILE_IMAGE_ACCEPT,
    appendFiles: appendFiles,
    attachFileDropzone: attachFileDropzone,
    bindProfileImageUploader: bindProfileImageUploader,
    pickSingleFile: pickSingleFile,
    renderFilePicker: renderFilePicker,
    renderFolderOptions: renderFolderOptions,
    uploadWithProgress: uploadWithProgress,
  };
}());
