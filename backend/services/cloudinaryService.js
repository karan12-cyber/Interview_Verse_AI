const cloudinary = require('cloudinary').v2;

const AVATAR_FOLDER = 'interviewverse/profile-avatars';

function isConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

function getClient() {
  if (!isConfigured()) {
    const error = new Error('Profile photo uploads are not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in backend/.env.');
    error.code = 'CLOUDINARY_NOT_CONFIGURED';
    throw error;
  }

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  return cloudinary;
}

function uploadAvatar(buffer) {
  return new Promise((resolve, reject) => {
    const client = getClient();
    const stream = client.uploader.upload_stream(
      {
        folder: AVATAR_FOLDER,
        resource_type: 'image',
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
        transformation: [{ width: 512, height: 512, crop: 'limit' }],
      },
      (error, result) => {
        if (error) return reject(error);
        if (!result || !result.secure_url || !result.public_id) {
          return reject(new Error('Cloudinary returned an incomplete upload result.'));
        }
        return resolve(result);
      }
    );
    stream.end(buffer);
  });
}

async function deleteAvatar(publicId) {
  if (!publicId) return;
  const result = await getClient().uploader.destroy(publicId, {
    resource_type: 'image',
    invalidate: true,
  });
  if (result.result !== 'ok' && result.result !== 'not found') {
    throw new Error('Cloudinary did not confirm profile photo deletion.');
  }
}

module.exports = { isConfigured, uploadAvatar, deleteAvatar };
