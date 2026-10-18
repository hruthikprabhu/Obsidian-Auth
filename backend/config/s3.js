const { S3Client } = require('@aws-sdk/client-s3');

const {
  encodeObjectKey,
} = require('../utils/uploadUtils');
const AppError = require('../utils/appError');

let s3Client = null;

const getAwsConfig = () => ({
  accessKeyId: String(process.env.AWS_ACCESS_KEY_ID || '').trim(),
  secretAccessKey: String(process.env.AWS_SECRET_ACCESS_KEY || '').trim(),
  region: String(process.env.AWS_REGION || '').trim(),
  bucketName: String(process.env.AWS_BUCKET_NAME || '').trim(),
  cloudFrontUrl: String(process.env.AWS_CLOUDFRONT_URL || '').trim(),
  publicBaseUrl: String(process.env.AWS_PUBLIC_BASE_URL || '').trim(),
});

const getMissingAwsConfig = () => {
  const config = getAwsConfig();
  return Object.entries({
    AWS_ACCESS_KEY_ID: config.accessKeyId,
    AWS_SECRET_ACCESS_KEY: config.secretAccessKey,
    AWS_REGION: config.region,
    AWS_BUCKET_NAME: config.bucketName,
  })
    .filter(([, value]) => !value)
    .map(([key]) => key);
};

const isS3Configured = () => getMissingAwsConfig().length === 0;

const assertS3Configured = () => {
  const missingKeys = getMissingAwsConfig();
  if (missingKeys.length) {
    throw new AppError(
      `AWS S3 is not configured. Missing environment variables: ${missingKeys.join(', ')}`,
      500,
      { missingKeys }
    );
  }
};

const getS3Client = () => {
  if (s3Client) {
    return s3Client;
  }

  assertS3Configured();
  const config = getAwsConfig();

  s3Client = new S3Client({
    region: config.region,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return s3Client;
};

const buildPublicAssetUrl = (key) => {
  const config = getAwsConfig();
  const encodedKey = encodeObjectKey(key);
  const preferredBaseUrl = config.cloudFrontUrl || config.publicBaseUrl;

  if (preferredBaseUrl) {
    return `${preferredBaseUrl.replace(/\/+$/, '')}/${encodedKey}`;
  }

  if (!config.bucketName || !config.region) {
    return '';
  }

  return `https://${config.bucketName}.s3.${config.region}.amazonaws.com/${encodedKey}`;
};

module.exports = {
  assertS3Configured,
  buildPublicAssetUrl,
  getAwsConfig,
  getMissingAwsConfig,
  getS3Client,
  isS3Configured,
};
