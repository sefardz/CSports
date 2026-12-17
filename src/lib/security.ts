import crypto from 'crypto';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env['SESSION_SECRET'] || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      const keyBuf = Buffer.from(keyHex, 'hex');
      if (keyBuf.length !== derivedKey.length) return resolve(false);
      resolve(crypto.timingSafeEqual(keyBuf, derivedKey));
    });
  });
}

export function generateSessionToken(): string {
  const raw = crypto.randomBytes(32).toString('hex');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(raw).digest('hex');
  return `cs_${raw}.${sig}`;
}

export function verifySignedSessionFormat(token: string): boolean {
  if (!token.startsWith('cs_')) return false;
  const body = token.slice(3);
  const parts = body.split('.');
  if (parts.length !== 2) return false;
  const [raw, sig] = parts;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(raw).digest('hex');
  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expected, 'hex');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function sanitizePlainText(input: string): string {
  return input
    .replace(/[<>]/g, '')
    .replace(/javascript:/gi, '')
    .trim();
}

export function isValidStreamUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseDeviceInfo(userAgentHeader?: string): { deviceName: string; deviceType: string } {
  const ua = userAgentHeader || 'Unknown Browser';
  const isMobile = /iphone|android|mobile|ipad/i.test(ua);
  let browser = 'Web Browser';
  if (/edg/i.test(ua)) browser = 'Microsoft Edge';
  else if (/chrome|crios/i.test(ua)) browser = 'Google Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Mozilla Firefox';
  else if (/safari/i.test(ua)) browser = 'Apple Safari';

  let os = 'Desktop';
  if (/iphone/i.test(ua)) os = 'iPhone';
  else if (/ipad/i.test(ua)) os = 'iPad';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/mac/i.test(ua)) os = 'macOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/linux/i.test(ua)) os = 'Linux';

  return {
    deviceName: `${browser} on ${os}`,
    deviceType: isMobile ? 'mobile' : 'desktop',
  };
}
