import { bindings, defineConfig, exports } from 'cf/config';
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'tank-war',
    compatibilityDate: '2026-12-08',
    entrypoint,
    workersDev: true,
    domains: ['tankwar.bond', 'www.tankwar.bond'],
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/ws/*'],
    },
    exports: {
      TankRoomDO: exports.durableObject({
        storage: 'sqlite',
      }),
    },
    env: {
      TANK_ROOMS: bindings.durableObject({
        worker: 'tank-war',
        exportName: 'TankRoomDO',
      }),
      ASSETS: bindings.assets(),
      DB: bindings.d1({
        name: 'tank-war-db',
      }),
      PUBLIC_ORIGIN: bindings.text('https://tankwar.bond'),
    },
    observability: {
      enabled: true,
      logs: {
        enabled: true,
        invocationLogs: true,
        headSamplingRate: 1,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.1,
      },
    },
  },
});
