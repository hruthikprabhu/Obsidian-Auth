const toPlainObject = (value) => {
  if (!value) {
    return null;
  }

  if (typeof value.toObject === 'function') {
    return value.toObject();
  }

  return { ...value };
};

const normalizeProfileImage = (profileImage) => {
  if (!profileImage || (!profileImage.storageKey && !profileImage.originalName)) {
    return null;
  }

  return {
    storageProvider: profileImage.storageProvider || 's3',
    storageKey: profileImage.storageKey || '',
    storageBucket: profileImage.storageBucket || '',
    storageRegion: profileImage.storageRegion || '',
    publicUrl: profileImage.publicUrl || '',
    originalName: profileImage.originalName || '',
    mimeType: profileImage.mimeType || '',
    size: Number(profileImage.size) || 0,
    uploadedAt: profileImage.uploadedAt || null,
    etag: profileImage.etag || '',
  };
};

const serializeAccount = (account) => {
  const plainAccount = toPlainObject(account);
  if (!plainAccount) {
    return null;
  }

  delete plainAccount.password;
  delete plainAccount.__v;

  const profileImage = normalizeProfileImage(plainAccount.profileImage);

  return {
    ...plainAccount,
    profileImage,
    profileImageUrl: profileImage ? '/api/auth/profile-image' : '',
  };
};

module.exports = {
  normalizeProfileImage,
  serializeAccount,
};
