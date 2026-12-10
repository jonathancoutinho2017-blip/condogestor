import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.condogestor.app',
  appName: 'CondoGestor',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;
