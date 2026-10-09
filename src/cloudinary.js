// Cloudinary unsigned upload helper.
// Uses an "unsigned" upload preset, which is safe to call directly from the
// browser — no API secret is ever exposed. Configure the preset's settings
// (allowed formats, max file size, folder) from the Cloudinary dashboard.

const CLOUD_NAME = 'dok1rwvjy';
const UPLOAD_PRESET = 'coaching-uploads';

/**
 * Uploads a file to Cloudinary and returns its public HTTPS URL.
 * @param {File} file - the file picked by the user (image or video).
 * @param {'image'|'video'} resourceType - Cloudinary resource type.
 * @param {string} [folder] - optional folder name to keep uploads organized.
 * @returns {Promise<string>} the secure_url of the uploaded asset.
 */
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

export async function uploadToCloudinary(file, resourceType = 'image', folder = '') {
  if (!file) return '';

  // Client-side abuse guard (single choke point for every upload in the app):
  // reject non-media files and oversized payloads before anything leaves the device.
  // Server-side preset limits in the Cloudinary dashboard remain the real enforcement.
  const maxBytes = resourceType === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > maxBytes) {
    throw new Error(
      `File is too large (${(file.size / 1048576).toFixed(1)} MB). Maximum allowed is ${Math.round(maxBytes / 1048576)} MB.`
    );
  }
  if (file.type) {
    if (resourceType === 'image' && !file.type.startsWith('image/')) {
      throw new Error('Only image files are allowed here.');
    }
    if (resourceType === 'video' && !file.type.startsWith('video/')) {
      throw new Error('Only video files are allowed here.');
    }
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', UPLOAD_PRESET);
  if (folder) formData.append('folder', folder);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${resourceType}/upload`, {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody?.error?.message || 'Upload failed. Please try again.');
  }

  const data = await response.json();
  return data.secure_url;
};

