// Two entries: everything (src/index.ts) and the geo math alone (src/geo/index.ts, built to dist/geo/index.*), which
// imports no react, react-native or MapLibre, for code that can't load them. See package.json's "exports".
// MapSurface.web.tsx and useWheel.web.ts aren't built: Metro reads src/ (the "react-native" and "browser" conditions,
// and "node" for the root entry, which is all Expo's server render of a web page matches) and picks them on the web.
// Built, the root entry would hand the server render the native map, which MapLibre Native can't load there.
// The sea floor's file (assets/sea-floor.db) is left for the app's bundler to take in.
module.exports = require('@infinitetoken/tsconfig/tsup/lib')(['src/index.ts', 'src/geo/index.ts'], { external: [/\.db$/] })
