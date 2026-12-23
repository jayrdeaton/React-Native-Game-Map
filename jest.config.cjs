const base = require('@infinitetoken/jest-config/react-native')({
  overrides: {
    // Every suite is plain math or the web map's source syncing against a stand-in map, so no DOM is needed.
    testEnvironment: 'node',
    // The default already excludes src/index.ts; the geo barrel is re-exports too, and the map components and hooks
    // need MapLibre and a device's UI thread, so they're checked in the apps that use them (the style hook is tested
    // here all the same).
    collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts', '!src/index.ts', '!src/geo/index.ts', '!src/__mocks__/**', '!src/MapSurface*.tsx', '!src/GlobeHalo.tsx', '!src/useMapGlide.ts', '!src/whenIdle.ts', '!src/useWheel*.ts'],
    // polylabel 2 and its tinyqueue ship ES modules only, which Jest's CommonJS runtime can't load as they are.
    transformIgnorePatterns: ['/node_modules/(?!(polylabel|tinyqueue)/)']
  }
})

// The same ts-jest as the TypeScript, compiling those two packages' JavaScript to CommonJS.
const [tsJest, options] = base.transform['^.+\\.tsx?$']
// The sea floor's file is Metro's to take in (useSeaFloor.ts).
module.exports = { ...base, moduleNameMapper: { ...base.moduleNameMapper, '\\.db$': '<rootDir>/src/__mocks__/file.ts' }, transform: { ...base.transform, '^.+/node_modules/(polylabel|tinyqueue)/.+\\.js$': [tsJest, { ...options, tsconfig: { ...options.tsconfig, allowJs: true } }] } }
