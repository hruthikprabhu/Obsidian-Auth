const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const {
  SECURE_TEMP_CLEANUP_INTERVAL_MS,
  SECURE_TEMP_FILE_MAX_AGE_MS,
} = require('../constants/upload');
const { sanitizeOriginalName } = require('../utils/uploadUtils');

const secureTempDirectory = path.resolve(
  process.env.UPLOAD_TEMP_DIR || path.join(os.tmpdir(), 'obsidianauth-secure-uploads')
);

const ensureSecureTempDirectory = () => {
  if (!fs.existsSync(secureTempDirectory)) {
    fs.mkdirSync(secureTempDirectory, {
      recursive: true,
      mode: 0o700,
    });
  }

  return secureTempDirectory;
};

const buildTempUploadFilename = (originalName = 'file') => {
  const safeName = sanitizeOriginalName(originalName);
  const extension = path.extname(safeName);
  const baseName = path.basename(safeName, extension).replace(/[^a-zA-Z0-9-_]+/g, '-').slice(0, 40) || 'upload';
  return `${Date.now()}-${crypto.randomUUID()}-${baseName}${extension}`;
};

const deleteTempFile = async (filePath) => {
  if (!filePath) {
    return;
  }

  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error(`Temp file cleanup failed for ${filePath}: ${error.message}`);
    }
  }
};

const cleanupTempFiles = async (filePaths = []) => {
  await Promise.all(filePaths.filter(Boolean).map((filePath) => deleteTempFile(filePath)));
};

const collectPathsFromFiles = (files = []) =>
  files
    .map((file) => file?.path)
    .filter(Boolean);

const cleanupMulterFiles = async (req) => {
  const files = [];

  if (Array.isArray(req?.files)) {
    files.push(...req.files);
  }

  if (req?.files && typeof req.files === 'object') {
    Object.values(req.files).forEach((value) => {
      if (Array.isArray(value)) {
        files.push(...value);
      }
    });
  }

  if (req?.file) {
    files.push(req.file);
  }

  await cleanupTempFiles(collectPathsFromFiles(files));
};

const cleanupStaleTempFiles = async ({
  maxAgeMs = SECURE_TEMP_FILE_MAX_AGE_MS,
} = {}) => {
  ensureSecureTempDirectory();
  const entries = await fs.promises.readdir(secureTempDirectory, {
    withFileTypes: true,
  });
  const now = Date.now();

  await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const filePath = path.join(secureTempDirectory, entry.name);
        try {
          const stats = await fs.promises.stat(filePath);
          if (now - stats.mtimeMs >= maxAgeMs) {
            await deleteTempFile(filePath);
          }
        } catch (error) {
          if (error.code !== 'ENOENT') {
            console.error(`Stale temp cleanup failed for ${filePath}: ${error.message}`);
          }
        }
      })
  );
};

const initializeTempFileCleanupScheduler = () => {
  ensureSecureTempDirectory();
  cleanupStaleTempFiles().catch((error) => {
    console.error(`Initial temp cleanup failed: ${error.message}`);
  });

  const timer = setInterval(() => {
    cleanupStaleTempFiles().catch((error) => {
      console.error(`Scheduled temp cleanup failed: ${error.message}`);
    });
  }, SECURE_TEMP_CLEANUP_INTERVAL_MS);

  timer.unref?.();
  return timer;
};

module.exports = {
  buildTempUploadFilename,
  cleanupMulterFiles,
  cleanupStaleTempFiles,
  cleanupTempFiles,
  collectPathsFromFiles,
  deleteTempFile,
  ensureSecureTempDirectory,
  getSecureTempDirectory: ensureSecureTempDirectory,
  initializeTempFileCleanupScheduler,
};
