export const CLIENT_APP_VERSION = '88';
export const CLIENT_CACHE_NAME = `appvendas-pwa-v${CLIENT_APP_VERSION}`;

export const isVersionNewer = (
  incomingRaw?: string | null,
  currentRaw: string = CLIENT_APP_VERSION
): boolean => {
  const parseVer = (raw?: string | null): number => {
    const match = String(raw || '').replace(/^v/i, '').trim().match(/^\d+/);
    return match ? parseInt(match[0], 10) : 0;
  };
  const incomingNum = parseVer(incomingRaw);
  const currentNum = parseVer(currentRaw);
  return incomingNum > 0 && currentNum > 0 && incomingNum > currentNum;
};

