import { v2 as cloudinary } from 'cloudinary';
import https from 'https';

cloudinary.config({
  cloud_name: process.env.cloudinary_name,
  api_key: process.env.cloudinary_key,
  api_secret: process.env.cloudinary_sec,
  http_agent: new https.Agent({ keepAlive: true, maxSockets: 5 })
});

export { cloudinary };
