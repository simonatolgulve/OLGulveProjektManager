#!/usr/bin/env node

/**
 * Development setup script for Next.js 15.4.6
 * Creates required build artifacts for development mode to prevent errors
 */

const fs = require('fs');
const path = require('path');

const nextDir = path.join(__dirname, '..', '.next');

// Ensure .next directory exists
if (!fs.existsSync(nextDir)) {
  fs.mkdirSync(nextDir, { recursive: true });
}

// Create a minimal prerender-manifest.json if it doesn't exist
const prerenderManifestPath = path.join(nextDir, 'prerender-manifest.json');
if (!fs.existsSync(prerenderManifestPath)) {
  const minimalManifest = {
    version: 4,
    routes: {},
    dynamicRoutes: {},
    notFoundRoutes: [],
    preview: {
      previewModeId: 'd8a8e146dcdfbdb0742698b65e5a50e3',
      previewModeSigningKey: 'd3f3c141784d31ff99233167c5c83d3291ad5671be37540597ac09e8f13381f5',
      previewModeEncryptionKey: 'f80fa3c452ee7cdf085022965e9b88ca261aa0238029d044575254297ef1bf9d'
    }
  };
  
  fs.writeFileSync(prerenderManifestPath, JSON.stringify(minimalManifest, null, 2));
  console.log('✅ Created prerender-manifest.json for development mode');
}

// Create other required manifests if needed
const buildManifestPath = path.join(nextDir, 'build-manifest.json');
if (!fs.existsSync(buildManifestPath)) {
  const minimalBuildManifest = {
    polyfillFiles: ['static/chunks/polyfills.js'],
    devFiles: [],
    ampDevFiles: [],
    lowPriorityFiles: ['static/development/_buildManifest.js', 'static/development/_ssgManifest.js'],
    rootMainFiles: [],
    rootMainFilesTree: {},
    pages: { '/_app': [] },
    ampFirstPages: []
  };
  
  fs.writeFileSync(buildManifestPath, JSON.stringify(minimalBuildManifest, null, 2));
  console.log('✅ Created build-manifest.json for development mode');
}

const appBuildManifestPath = path.join(nextDir, 'app-build-manifest.json');
if (!fs.existsSync(appBuildManifestPath)) {
  const minimalAppBuildManifest = { pages: {} };
  
  fs.writeFileSync(appBuildManifestPath, JSON.stringify(minimalAppBuildManifest, null, 2));
  console.log('✅ Created app-build-manifest.json for development mode');
}

console.log('✅ Development setup complete');