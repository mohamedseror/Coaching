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
export async function uploadToCloudinary(file, resourceType = 'image', folder = '') {
  if (!file) return '';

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
  return {
  publicId: data.public_id,
  resourceType: data.resource_type
};
}
