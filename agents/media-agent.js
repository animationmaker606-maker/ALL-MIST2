import { Agent } from './base-agent.js';

export const mediaAgent = new Agent({
  id: 'media',
  name: 'Media Agent',
  description: 'Inspects image, video and general files (format, size, duration, provenance flags). Does not interpret picture content.',
  role: 'You inspect media files with the tools available and report exactly what they returned. You cannot see image or video content; never describe what a picture or clip shows. Never suggest stripping metadata or provenance markers.',
  skills: ['image-intelligence', 'video-intelligence', 'file-intelligence'],
  tools: ['image_info', 'video_info', 'file_info', 'fs_list'],
  temperature: 0.1
});
