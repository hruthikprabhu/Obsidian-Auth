const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

const {
  DeleteObjectCommand,
  GetObjectCommand,
} = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');

const { getAwsConfig, getS3Client, buildPublicAssetUrl } = require('../config/s3');
const {
  buildInlineFileName,
  buildStorageKey,
  sanitizeOriginalName,
  stripWrappedQuotes,
} = require('../utils/uploadUtils');
const AppError = require('../utils/appError');

const uploadsDir = path.join(__dirname, '..', '..', 'uploads');

const ensureLegacyUploadsDirectory = () => {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
};

ensureLegacyUploadsDirectory();

const getLegacyFilePath = (fileRecord) => {
  const storedName = String(
    fileRecord?.storedName || fileRecord?.filename || ''
  ).trim();

  return storedName ? path.join(uploadsDir, storedName) : '';
};

const isS3BackedFile = (fileRecord) =>
  String(fileRecord?.storageProvider || '').toLowerCase() === 's3' ||
  Boolean(fileRecord?.storageKey);

const uploadBufferToS3 = async ({
  buffer,
  mimeType,
  folder,
  ownerId,
  role,
  originalName,
  size,
  scope = 'file',
  metadata = {},
}) => {
  const config = getAwsConfig();
  const client = getS3Client();
  const serverSideEncryption = String(
    process.env.AWS_S3_SERVER_SIDE_ENCRYPTION || 'AES256'
  ).trim();
  const key = buildStorageKey({
    folder,
    ownerId,
    role,
    originalName,
    scope,
  });

  const upload = new Upload({
    client,
    params: {
      Bucket: config.bucketName,
      Key: key,
      Body: buffer,
      ContentType: mimeType,
      CacheControl: scope === 'profile-image'
        ? 'public, max-age=31536000, immutable'
        : 'private, max-age=31536000, immutable',
      ServerSideEncryption: serverSideEncryption,
      ...(serverSideEncryption === 'aws:kms' && process.env.AWS_S3_KMS_KEY_ID
        ? { SSEKMSKeyId: process.env.AWS_S3_KMS_KEY_ID }
        : {}),
      Metadata: Object.entries(metadata).reduce((accumulator, [entryKey, value]) => {
        const normalizedValue = String(value || '').trim();
        if (normalizedValue) {
          accumulator[String(entryKey || '').toLowerCase()] = normalizedValue;
        }
        return accumulator;
      }, {}),
    },
  });

  const response = await upload.done();

  return {
    storageProvider: 's3',
    storageKey: key,
    storageBucket: config.bucketName,
    storageRegion: config.region,
    storageFolder: String(folder || '').trim().toLowerCase(),
    storedName: path.basename(key),
    filename: path.basename(key),
    publicUrl: buildPublicAssetUrl(key),
    etag: stripWrappedQuotes(response?.ETag),
    size: Number(size) || 0,
    mimeType: mimeType || 'application/octet-stream',
    originalName: sanitizeOriginalName(originalName),
  };
};

const deleteS3Object = async (storageKey, storageBucket) => {
  if (!storageKey) {
    return;
  }

  const config = getAwsConfig();
  const client = getS3Client();

  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: storageBucket || config.bucketName,
        Key: storageKey,
      })
    );
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 404 || error?.name === 'NoSuchKey') {
      return;
    }

    throw error;
  }
};

const deleteLegacyFile = async (fileRecord) => {
  const filePath = getLegacyFilePath(fileRecord);
  if (!filePath || !fs.existsSync(filePath)) {
    return;
  }

  await fs.promises.unlink(filePath);
};

const deleteStoredAsset = async (fileRecord) => {
  if (!fileRecord) {
    return;
  }

  if (isS3BackedFile(fileRecord)) {
    await deleteS3Object(fileRecord.storageKey, fileRecord.storageBucket);
    return;
  }

  await deleteLegacyFile(fileRecord);
};

const streamS3Object = async (fileRecord, res, options = {}) => {
  const config = getAwsConfig();
  const client = getS3Client();

  const response = await client.send(
    new GetObjectCommand({
      Bucket: fileRecord.storageBucket || config.bucketName,
      Key: fileRecord.storageKey,
    })
  );

  if (!response?.Body) {
    throw new AppError('Stored file could not be read from S3', 404);
  }

  const fileName = buildInlineFileName(
    options.fileName || fileRecord.originalName || fileRecord.fileName || fileRecord.storedName
  );
  const dispositionType = options.inline ? 'inline' : 'attachment';

  if (response.ContentType) {
    res.setHeader('Content-Type', response.ContentType);
  }
  if (response.ContentLength != null) {
    res.setHeader('Content-Length', String(response.ContentLength));
  }
  res.setHeader(
    'Content-Disposition',
    `${dispositionType}; filename="${fileName}"`
  );

  await pipeline(response.Body, res);
};

const streamLegacyObject = async (fileRecord, res, options = {}) => {
  const filePath = getLegacyFilePath(fileRecord);

  if (!filePath || !fs.existsSync(filePath)) {
    throw new AppError('Stored file not found', 404);
  }

  const fileName = buildInlineFileName(
    options.fileName || fileRecord.originalName || fileRecord.fileName || fileRecord.storedName
  );

  if (options.inline) {
    if (fileRecord.mimeType) {
      res.setHeader('Content-Type', fileRecord.mimeType);
    }
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    await pipeline(fs.createReadStream(filePath), res);
    return;
  }

  await new Promise((resolve, reject) => {
    res.download(filePath, fileName, (error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
};

const streamStoredAsset = async (fileRecord, res, options = {}) => {
  if (isS3BackedFile(fileRecord)) {
    await streamS3Object(fileRecord, res, options);
    return;
  }

  await streamLegacyObject(fileRecord, res, options);
};

module.exports = {
  deleteStoredAsset,
  getLegacyFilePath,
  isS3BackedFile,
  streamStoredAsset,
  uploadBufferToS3,
  uploadsDir,
};
