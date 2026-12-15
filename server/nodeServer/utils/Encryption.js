import crypto from 'node:crypto';

function getKey() {
    const key = process.env.encryption_key || '';
    console.log(key);
    if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error('Invalid encryption_key');
    return Buffer.from(key, 'hex');
}
export async function Encrypt(plainText) {
    if (typeof plainText !== 'string') throw new TypeError('Expected string');
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv, { authTagLength: 16 });
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    return `${iv.toString('hex')}:${encrypted.toString('hex')}:${cipher.getAuthTag().toString('hex')}`;
}
export async function Decrypt(token) {
    if (typeof token !== 'string' || token.length > 8192 || !/^[a-f0-9]{24}:(?:[a-f0-9]{2})*:[a-f0-9]{32}$/i.test(token)) throw new Error('Invalid encrypted token');
    const [iv, encrypted, tag] = token.split(':').map(value => Buffer.from(value, 'hex'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
